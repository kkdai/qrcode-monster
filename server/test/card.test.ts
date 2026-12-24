import { randomBytes } from 'node:crypto'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { Firestore } from '@google-cloud/firestore'
import { afterEach, describe, expect, it } from 'vitest'
import {
  CARD_ATTACK_DAILY_CAP,
  CARD_ATTACK_LOSE_COINS,
  CARD_DEFENSE_DAILY_COIN_CAP,
  CARD_DEFENSE_HOLD_COINS,
  CARD_PAIR_DAILY_REWARDS,
  PVP_LEVEL,
  STARTERS,
  isCardId,
  statsOf,
  type BackupResponse,
  type BattleView,
  type CardResponse,
  type MyCardResponse,
  type RestoreResponse,
} from '../../shared/src/index.ts'
import { FirestoreStore } from '../src/store/firestore.ts'
import type { Store } from '../src/store/types.ts'
import { testServer, type Client } from './helpers.ts'

async function finishCardForfeit(client: Client, cardId: string) {
  client.send({ type: 'battle.start', source: { type: 'card', cardId } })
  const view: BattleView = (await client.next('battle.state')).view
  expect(view.kind).toBe('pvp')
  expect(view.clone).toBe(true)
  expect(view.timeLeft).toBeNull()
  expect(view.you.party[0]!.level).toBe(PVP_LEVEL)
  expect(view.foe.active.level).toBe(PVP_LEVEL)
  // PvP rules: no potions/capsules/run allowed.
  expect(view.actions.every((a) => a.type === 'move' || a.type === 'switch' || a.type === 'forfeit')).toBe(true)
  client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'forfeit' } })
  return client.next('battle.end')
}

let server: Awaited<ReturnType<typeof testServer>> | undefined
afterEach(async () => {
  await server?.stop()
  server = undefined
})

describe('trainer cards and clone challenges', () => {
  it('issues 144-bit cardIds independent of playerId, invalidates old id on rotate, supports pause and bidirectional block with uniform errors', async () => {
    server = await testServer()
    const alice = await server.createPlayer('Alice', 'fire')
    const bob = await server.createPlayer('Bob', 'water')

    const made = await server.call('POST', '/api/card', alice.token)
    expect(made.status).toBe(200)
    const { card: card1 } = made.body as MyCardResponse
    expect(isCardId(card1.cardId)).toBe(true)
    expect(card1.cardId).not.toContain(alice.id)
    expect(card1.isSelf).toBe(true)
    expect(await server.store.getCardOwner(card1.cardId)).toBe(alice.id)

    // Bob can view Alice's card and sees only public fields (no playerId/coins/token).
    const viewed = await server.call('GET', `/api/cards/${card1.cardId}`, bob.token)
    expect(viewed.status).toBe(200)
    const pub = (viewed.body as CardResponse).card
    expect(pub).toMatchObject({ cardId: card1.cardId, name: 'Alice', dexCount: 1, heroTitle: false, isSelf: false })
    expect(pub).not.toHaveProperty('id')
    expect(pub).not.toHaveProperty('coins')

    // Rotate Alice's card -> old cardId immediately stops working with card_unavailable.
    const rotated = await server.call('POST', '/api/card/rotate', alice.token)
    expect(rotated.status).toBe(200)
    const card2 = (rotated.body as MyCardResponse).card.cardId
    expect(card2).not.toBe(card1.cardId)
    expect(await server.store.getCardOwner(card1.cardId)).toBeNull()
    expect(await server.store.getCardOwner(card2)).toBe(alice.id)

    const stale = await server.call('GET', `/api/cards/${card1.cardId}`, bob.token)
    const missing = await server.call('GET', `/api/cards/${'Z'.repeat(24)}`, bob.token)
    const malformed = await server.call('GET', '/api/cards/not-valid', bob.token)
    expect([stale.status, missing.status, malformed.status]).toEqual([400, 400, 400])
    expect([stale.body.error, missing.body.error, malformed.body.error]).toEqual([
      'card_unavailable',
      'card_unavailable',
      'card_unavailable',
    ])

    // Pause hides card with the exact same unified error.
    expect((await server.call('POST', '/api/card/pause', alice.token, { paused: true })).status).toBe(200)
    const paused = await server.call('GET', `/api/cards/${card2}`, bob.token)
    expect(paused).toMatchObject({ status: 400, body: { error: 'card_unavailable' } })
    const wsBob = await server.connect(bob.token)
    await wsBob.next('ready')
    wsBob.send({ type: 'battle.start', source: { type: 'card', cardId: card2 } })
    expect((await wsBob.next('error')).code).toBe('card_unavailable')

    // Unpause makes it visible again.
    await server.call('POST', '/api/card/pause', alice.token, { paused: false })
    expect((await server.call('GET', `/api/cards/${card2}`, bob.token)).status).toBe(200)

    // Self-challenge is refused.
    const wsAlice = await server.connect(alice.token)
    await wsAlice.next('ready')
    wsAlice.send({ type: 'battle.start', source: { type: 'card', cardId: card2 } })
    expect((await wsAlice.next('error')).code).toBe('self_challenge')

    // Bob issues his own card, then blocks Alice -> bidirectional invisibility and challenge denial.
    const bobCardId = ((await server.call('POST', '/api/card', bob.token)).body as MyCardResponse).card.cardId
    expect((await server.call('POST', `/api/cards/${card2}/block`, bob.token)).status).toBe(200)

    expect(await server.call('GET', `/api/cards/${card2}`, bob.token)).toMatchObject({ status: 400, body: { error: 'card_unavailable' } })
    expect(await server.call('GET', `/api/cards/${bobCardId}`, alice.token)).toMatchObject({ status: 400, body: { error: 'card_unavailable' } })

    wsBob.send({ type: 'battle.start', source: { type: 'card', cardId: card2 } })
    expect((await wsBob.next('error')).code).toBe('card_unavailable')
    wsAlice.send({ type: 'battle.start', source: { type: 'card', cardId: bobCardId } })
    expect((await wsAlice.next('error')).code).toBe('card_unavailable')
  })

  it('leaves defender save untouched except defense log and coins even while defender is in battle or swaps party', async () => {
    server = await testServer()
    const defender = await server.createPlayer('Def', 'fire')
    const attacker = await server.createPlayer('Atk', 'water')

    // Give defender a damaged starter and a second monster in storage so we can verify zero interference.
    await server.edit(defender.id, (save) => {
      const m = save.monsters[save.party[0]!]!
      m.hp = 7
      save.monsters['m2'] = { id: 'm2', genome: STARTERS.wood, level: 8, exp: 0, hp: statsOf(STARTERS.wood, 8).hp, caughtAt: 1 }
    })
    const cardId = ((await server.call('POST', '/api/card', defender.token)).body as MyCardResponse).card.cardId
    const defenderBefore = structuredClone((await server.store.get(defender.id))!)

    // Defender starts a live grass battle at the same time attacker challenges defender's clone!
    const wsDef = await server.connect(defender.token)
    await wsDef.next('ready')
    wsDef.send({ type: 'battle.start', source: { type: 'grass' } })
    const defBattle = (await wsDef.next('battle.state')).view

    const wsAtk = await server.connect(attacker.token)
    await wsAtk.next('ready')
    const ended = await finishCardForfeit(wsAtk, cardId)
    expect(ended.result).toBe('lose')
    expect(ended.rewards.coins).toBe(CARD_ATTACK_LOSE_COINS)

    // Defender's live battle is still unaffected; run away cleanly.
    wsDef.send({ type: 'battle.action', battleId: defBattle.battleId, turn: defBattle.turn, action: { type: 'run' } })
    expect((await wsDef.next('battle.end')).result).toBe('run')

    const defenderAfter = (await server.store.get(defender.id))!
    expect(defenderAfter.coins).toBe(defenderBefore.coins + CARD_DEFENSE_HOLD_COINS)
    expect(defenderAfter.card.defense).toMatchObject({
      challenges: 1,
      holds: 1,
      coins: CARD_DEFENSE_HOLD_COINS,
      unseenChallenges: 1,
      unseenHolds: 1,
      unseenCoins: CARD_DEFENSE_HOLD_COINS,
    })
    // Everything else in defender's save (monsters HP, party, items, pvp, quests, etc.) is untouched!
    expect(defenderAfter.monsters).toEqual(defenderBefore.monsters)
    expect(defenderAfter.party).toEqual(defenderBefore.party)
    expect(defenderAfter.items).toEqual(defenderBefore.items)
    expect(defenderAfter.pvp).toEqual(defenderBefore.pvp)

    // Ack unseen defense notice clears unseen counters while keeping daily totals.
    const acked = await server.call('POST', '/api/card/defense/ack', defender.token)
    expect(acked.body.player.card.defense).toMatchObject({
      challenges: 1,
      holds: 1,
      coins: CARD_DEFENSE_HOLD_COINS,
      unseenChallenges: 0,
      unseenHolds: 0,
      unseenCoins: 0,
    })
  })

  it('handles parallel challenges, per-pair 3-battle cap, daily caps, store.update retry, and disconnect voiding', async () => {
    let clock = Date.UTC(2026, 4, 10, 4, 0, 0)
    let retryOnce = true
    const wrap = (inner: Store): Store => ({
      create: (p) => inner.create(p),
      get: (id) => inner.get(id),
      addStats: (day, delta) => inner.addStats(day, delta),
      getStats: (day) => inner.getStats(day),
      putCard: (c, p) => inner.putCard(c, p),
      getCardOwner: (c) => inner.getCardOwner(c),
      deleteCard: (c) => inner.deleteCard(c),
      addReport: (r) => inner.addReport(r),
      update(id, change) {
        return inner.update(id, (draft) => {
          if (retryOnce) {
            retryOnce = false
            change(structuredClone(draft))
          }
          return change(draft)
        })
      },
    })

    server = await testServer({ pveDisconnectMs: 120, now: () => clock, cardChallengePerHour: 100 }, wrap)
    const def = await server.createPlayer('Host', 'fire')
    const atk1 = await server.createPlayer('One', 'water')
    const atk2 = await server.createPlayer('Two', 'wood')
    const cardId = ((await server.call('POST', '/api/card', def.token)).body as MyCardResponse).card.cardId

    // Parallel challenges from atk1 and atk2 finishing concurrently: both counted, no lost updates.
    const ws1 = await server.connect(atk1.token)
    const ws2 = await server.connect(atk2.token)
    await ws1.next('ready')
    await ws2.next('ready')
    retryOnce = true
    await Promise.all([finishCardForfeit(ws1, cardId), finishCardForfeit(ws2, cardId)])
    const afterParallel = (await server.store.get(def.id))!
    expect(afterParallel.card.defense.challenges).toBe(2)
    expect(afterParallel.card.defense.holds).toBe(2)
    expect(afterParallel.card.defense.coins).toBe(CARD_DEFENSE_HOLD_COINS * 2)

    // Same pair (atk1 vs def) only pays rewards on the first 3 battles/day; 4th pays 0 to both sides.
    for (let i = 1; i < CARD_PAIR_DAILY_REWARDS; i++) {
      const end = await finishCardForfeit(ws1, cardId)
      expect(end.rewards.coins).toBe(CARD_ATTACK_LOSE_COINS)
    }
    const coinsBefore4th = (await server.store.get(def.id))!.coins
    const fourth = await finishCardForfeit(ws1, cardId)
    expect(fourth.rewards.coins).toBe(0)
    const defAfter4th = (await server.store.get(def.id))!
    expect(defAfter4th.card.defense.challenges).toBe(5)
    expect(defAfter4th.coins).toBe(coinsBefore4th)

    // Defender daily coin cap (150) stops extra coins even from fresh attackers.
    const atk3 = await server.createPlayer('Three', 'fire')
    const ws3 = await server.connect(atk3.token)
    await ws3.next('ready')
    await finishCardForfeit(ws3, cardId)
    await finishCardForfeit(ws3, cardId)
    expect((await server.store.get(def.id))!.card.defense.coins).toBe(CARD_DEFENSE_DAILY_COIN_CAP)

    // Attacker daily cap (10 rewarded battles) stops extra rewards even against new defenders.
    await server.edit(atk1.id, (save) => {
      save.card.attack.rewards = CARD_ATTACK_DAILY_CAP
    })
    const def2 = await server.createPlayer('Host2', 'water')
    const card2 = ((await server.call('POST', '/api/card', def2.token)).body as MyCardResponse).card.cardId
    expect((await finishCardForfeit(ws1, card2)).rewards.coins).toBe(0)

    // Disconnecting without finishing voids the clone battle (no counts or coins recorded).
    const beforeDrop = (await server.store.get(def2.id))!.card.defense.challenges
    ws2.send({ type: 'battle.start', source: { type: 'card', cardId: card2 } })
    await ws2.next('battle.state')
    ws2.close()
    await new Promise((done) => setTimeout(done, 250))
    expect((await server.store.get(def2.id))!.card.defense.challenges).toBe(beforeDrop)

    // Next Taipei day resets both daily caps cleanly.
    clock += 86_400_000
    const nextDayEnd = await finishCardForfeit(ws1, card2)
    expect(nextDayEnd.rewards.coins).toBe(CARD_ATTACK_LOSE_COINS)
  })

  it('masks filtered names, records fixed-reason reports, rate-limits endpoints, survives backup restore, and works on FirestoreStore', async () => {
    server = await testServer({ cardLookupPerMinute: 4, cardReportPerHour: 4 })
    const badNamed = await server.createPlayer('幹你娘啦', 'fire')
    const viewer = await server.createPlayer('Mina', 'water')

    const cardId = ((await server.call('POST', '/api/card', badNamed.token)).body as MyCardResponse).card.cardId
    const res = await server.call('GET', `/api/cards/${cardId}`, viewer.token)
    expect(res.status).toBe(200)
    // Name filtered on public card without altering owner's saved name.
    expect((res.body as CardResponse).card.name).toBeNull()
    expect((res.body as CardResponse).card.fallbackCode).toMatch(/^[A-Z0-9]{4}$/)
    expect((await server.store.get(badNamed.id))!.name).toBe('幹你娘啦')

    // Report accepts only fixed reasons and rejects free-text extra fields.
    expect((await server.call('POST', `/api/cards/${cardId}/report`, viewer.token, { reason: 'inappropriate_name', note: 'free text' })).body.error).toBe('bad_request')
    expect((await server.call('POST', `/api/cards/${cardId}/report`, viewer.token, { reason: 'other' })).body.error).toBe('bad_request')
    expect((await server.call('POST', `/api/cards/${cardId}/report`, viewer.token, { reason: 'inappropriate_name' })).status).toBe(200)
    expect((await server.call('POST', `/api/cards/${cardId}/report`, viewer.token, { reason: 'spam' })).status).toBe(200)
    // 3rd report hits report rate limiter.
    expect(await server.call('POST', `/api/cards/${cardId}/report`, viewer.token, { reason: 'spam' })).toMatchObject({ status: 429, body: { error: 'rate_limited' } })
    const reportFiles = await readdir(join(server.dataDir, 'reports'))
    expect(reportFiles).toHaveLength(2)

    // Lookup rate limiter kicks in after 4 calls.
    await server.call('GET', `/api/cards/${cardId}`, viewer.token)
    await server.call('GET', `/api/cards/${cardId}`, viewer.token)
    await server.call('GET', `/api/cards/${cardId}`, viewer.token)
    expect(await server.call('GET', `/api/cards/${cardId}`, viewer.token)).toMatchObject({ status: 429, body: { error: 'rate_limited' } })

    // Backup & restore preserves cardId and ownership on the restored token.
    const { card: backupCard } = (await server.call('POST', '/api/backup', badNamed.token)).body as BackupResponse
    const secret = randomBytes(32).toString('base64url')
    const restored = (await server.call('POST', '/api/restore', undefined, { card: backupCard, secret })).body as RestoreResponse
    expect(restored.player.card.id).toBe(cardId)
    expect(await server.store.getCardOwner(cardId)).toBe(badNamed.id)
    const afterRestore = (await server.call('POST', '/api/card', restored.token)).body as MyCardResponse
    expect(afterRestore.card.cardId).toBe(cardId)

    // FirestoreStore implements putCard, getCardOwner, deleteCard, and addReport.
    const collections = new Map<string, Map<string, unknown>>()
    const fakeDb = {
      collection: (name: string) => {
        if (!collections.has(name)) collections.set(name, new Map())
        const bucket = collections.get(name)!
        return {
          doc: (id: string) => ({
            set: async (data: unknown) => void bucket.set(id, data),
            create: async (data: unknown) => void bucket.set(id, data),
            get: async () => ({ data: () => bucket.get(id) }),
            delete: async () => void bucket.delete(id),
          }),
        }
      },
    }
    const firestore = new FirestoreStore(fakeDb as unknown as Firestore)
    await firestore.putCard(cardId, badNamed.id)
    expect(await firestore.getCardOwner(cardId)).toBe(badNamed.id)
    await firestore.deleteCard(cardId)
    expect(await firestore.getCardOwner(cardId)).toBeNull()
    await firestore.addReport({
      id: 'rep-12345678',
      cardId,
      targetPlayerId: badNamed.id,
      reporterId: viewer.id,
      reason: 'spam',
      createdAt: 1,
    })
    expect(collections.get('reports')?.get('rep-12345678')).toMatchObject({ reason: 'spam', targetPlayerId: badNamed.id })
  })
})
