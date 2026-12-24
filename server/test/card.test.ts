import { randomBytes } from 'node:crypto'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { Firestore } from '@google-cloud/firestore'
import { afterEach, describe, expect, it } from 'vitest'
import {
  CARD_ATTACK_DAILY_CAP,
  CARD_ATTACK_LOSE_COINS,
  CARD_ATTACK_WIN_COINS,
  CARD_DEFENSE_DAILY_COIN_CAP,
  CARD_DEFENSE_HOLD_COINS,
  CARD_DEFENSE_PARTICIPATE_COINS,
  CARD_PAIR_DAILY_REWARDS,
  PVP_LEVEL,
  STARTERS,
  cardFallbackCode,
  dayOf,
  isCardId,
  knownMoves,
  movesOf,
  statsOf,
  type BackupResponse,
  type BattleView,
  type CardResponse,
  type MyCardResponse,
  type RestoreResponse,
} from '../../shared/src/index.ts'
import { formatReportsTable, loadReportRows } from '../../scripts/reports.ts'
import { settleCardAttack, settleCardDefense } from '../src/cards.ts'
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

async function finishCardBattleByFighting(client: Client, cardId: string) {
  client.send({ type: 'battle.start', source: { type: 'card', cardId } })
  let view: BattleView = (await client.next('battle.state')).view
  for (let step = 0; step < 80; step++) {
    const move = view.actions.find((a) => a.type === 'move' && a.move !== 'tackle') ?? view.actions.find((a) => a.type === 'move')
    const sw = view.actions.find((a) => a.type === 'switch')
    const action = move ?? sw
    if (!action) throw new Error('no legal battle action available')
    client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action })
    const turned = await client.next('battle.turn')
    view = turned.view
    if (view.phase === 'over') return client.next('battle.end')
  }
  throw new Error('battle did not finish within 80 steps')
}

let server: Awaited<ReturnType<typeof testServer>> | undefined
afterEach(async () => {
  await server?.stop()
  server = undefined
})

describe('trainer cards and clone challenges', () => {
  it('issues 144-bit cardIds independent of playerId, invalidates old id on rotate, supports pause, bidirectional block, and unblock-all', async () => {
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
    const blockedRes = await server.call('POST', `/api/cards/${card2}/block`, bob.token)
    expect(blockedRes.status).toBe(200)
    expect(blockedRes.body.player.card.blockedCount).toBe(1)
    expect(JSON.stringify(blockedRes.body)).not.toContain(alice.id)

    expect(await server.call('GET', `/api/cards/${card2}`, bob.token)).toMatchObject({ status: 400, body: { error: 'card_unavailable' } })
    expect(await server.call('GET', `/api/cards/${bobCardId}`, alice.token)).toMatchObject({ status: 400, body: { error: 'card_unavailable' } })

    wsBob.send({ type: 'battle.start', source: { type: 'card', cardId: card2 } })
    expect((await wsBob.next('error')).code).toBe('card_unavailable')
    wsAlice.send({ type: 'battle.start', source: { type: 'card', cardId: bobCardId } })
    expect((await wsAlice.next('error')).code).toBe('card_unavailable')

    // Bob unblocks all -> restores mutual visibility and challengeability without exposing blocked list.
    const unblocked = await server.call('POST', '/api/card/unblock-all', bob.token)
    expect(unblocked.status).toBe(200)
    expect(unblocked.body.player.card.blockedCount).toBe(0)
    expect(await server.call('GET', `/api/cards/${card2}`, bob.token)).toMatchObject({ status: 200 })
    expect(await server.call('GET', `/api/cards/${bobCardId}`, alice.token)).toMatchObject({ status: 200 })
  })

  it('gives 0 attacker reward & 0 quest progress on forfeit/disconnect, rewards honest fight, and counts draw as hold', async () => {
    server = await testServer({ pveDisconnectMs: 120, cardChallengePerHour: 100 })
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
    const attackerBefore = structuredClone((await server.store.get(attacker.id))!)

    // Defender starts a live grass battle at the same time attacker forfeits against defender's clone.
    const wsDef = await server.connect(defender.token)
    await wsDef.next('ready')
    wsDef.send({ type: 'battle.start', source: { type: 'grass' } })
    const defBattle = (await wsDef.next('battle.state')).view

    const wsAtk = await server.connect(attacker.token)
    await wsAtk.next('ready')
    const forfeited = await finishCardForfeit(wsAtk, cardId)
    expect(forfeited.result).toBe('lose')
    expect(forfeited.rewards.coins).toBe(0)
    expect(forfeited.rewards.quests).toBeNull()
    expect((await server.store.get(attacker.id))!.coins).toBe(attackerBefore.coins)
    expect((await server.store.get(attacker.id))!.card.attack.rewards).toBe(0)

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
    expect(defenderAfter.monsters).toEqual(defenderBefore.monsters)
    expect(defenderAfter.party).toEqual(defenderBefore.party)
    expect(defenderAfter.items).toEqual(defenderBefore.items)
    expect(defenderAfter.pvp).toEqual(defenderBefore.pvp)

    // Honest battle to completion: water beats fire -> attacker gets win reward, defender gets participation coins (not hold).
    const fought = await finishCardBattleByFighting(wsAtk, cardId)
    expect(['win', 'lose', 'draw']).toContain(fought.result)
    const expectedAtkCoins = fought.result === 'win' ? CARD_ATTACK_WIN_COINS : CARD_ATTACK_LOSE_COINS
    const expectedDefDelta = fought.result === 'win' ? CARD_DEFENSE_PARTICIPATE_COINS : CARD_DEFENSE_HOLD_COINS
    expect(fought.rewards.coins).toBe(expectedAtkCoins)
    expect((await server.store.get(defender.id))!.card.defense.coins).toBe(CARD_DEFENSE_HOLD_COINS + expectedDefDelta)

    // Disconnecting without finishing settles as abandon: 0 attacker reward/quests, defender gets hold.
    const atk2 = await server.createPlayer('Dropper', 'wood')
    const atk2CoinsBefore = (await server.store.get(atk2.id))!.coins
    const defBeforeDrop = (await server.store.get(defender.id))!.card.defense
    const wsDrop = await server.connect(atk2.token)
    await wsDrop.next('ready')
    wsDrop.send({ type: 'battle.start', source: { type: 'card', cardId } })
    await wsDrop.next('battle.state')
    wsDrop.close()
    await new Promise((done) => setTimeout(done, 250))

    expect((await server.store.get(atk2.id))!.coins).toBe(atk2CoinsBefore)
    const defAfterDrop = (await server.store.get(defender.id))!.card.defense
    expect(defAfterDrop.challenges).toBe(defBeforeDrop.challenges + 1)
    expect(defAfterDrop.holds).toBe(defBeforeDrop.holds + 1)
    expect(defAfterDrop.coins).toBe(defBeforeDrop.coins + CARD_DEFENSE_HOLD_COINS)

    // Draw counts as held for defender and pays non-win participation to attacker (when not abandoned).
    const drawDef = structuredClone((await server.store.get(defender.id))!)
    const drawAtk = structuredClone((await server.store.get(atk2.id))!)
    const now = Date.UTC(2026, 4, 12, 4, 0, 0)
    const drawAtkRes = settleCardAttack(drawAtk, drawDef.id, 'draw', 0, now)
    settleCardDefense(drawDef, drawAtk.id, true, now)
    expect(drawAtkRes.coins).toBe(CARD_ATTACK_LOSE_COINS)
    expect(drawDef.card.defense).toMatchObject({ day: dayOf(now), challenges: 1, holds: 1, coins: CARD_DEFENSE_HOLD_COINS })
  })

  it('persists unseen* across Taipei midnight, subtracts displayed counts on ack, and enforces pair/daily caps under concurrency', async () => {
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
      listReports: () => inner.listReports(),
      getEvent: (id) => inner.getEvent(id),
      putEvent: (e) => inner.putEvent(e),
      listEvents: () => inner.listEvents(),
      addEventStats: (id, d) => inner.addEventStats(id, d),
      getEventStats: (id) => inner.getEventStats(id),
      getRoute: (id) => inner.getRoute(id),
      putRoute: (r) => inner.putRoute(r),
      listRoutes: () => inner.listRoutes(),
      addRouteStats: (id, d) => inner.addRouteStats(id, d),
      getRouteStats: (id) => inner.getRouteStats(id),
      getRaid: (w) => inner.getRaid(w),
      applyRaidBatch: (w, m, e, n) => inner.applyRaidBatch(w, m, e, n),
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

    // Same pair (atk1 vs def) only pays defender rewards on the first 3 battles/day; 4th pays 0 to defender.
    for (let i = 1; i < CARD_PAIR_DAILY_REWARDS; i++) {
      await finishCardForfeit(ws1, cardId)
    }
    const coinsBefore4th = (await server.store.get(def.id))!.coins
    await finishCardForfeit(ws1, cardId)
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

    // Cross-day unseen* persistence + ack subtraction race:
    // Record unseen totals from Day 1, advance to Day 2, receive 1 more challenge, then ack ONLY Day 1's displayed counts.
    const day1Unseen = {
      challenges: (await server.store.get(def.id))!.card.defense.unseenChallenges,
      holds: (await server.store.get(def.id))!.card.defense.unseenHolds,
      coins: (await server.store.get(def.id))!.card.defense.unseenCoins,
    }
    clock += 86_400_000

    // Before any Day 2 challenge, /api/me still carries Day 1 unseen counters.
    const nextDayMe = await server.call('GET', '/api/me', def.token)
    expect(nextDayMe.body.player.card.defense.unseenChallenges).toBe(day1Unseen.challenges)

    // A new Day 2 challenge resets daily counters to 1 while keeping Day 1 unseen* plus the new one.
    await finishCardForfeit(ws2, cardId)
    const day2BeforeAck = (await server.store.get(def.id))!.card.defense
    expect(day2BeforeAck.day).toBe(dayOf(clock))
    expect(day2BeforeAck.challenges).toBe(1)
    expect(day2BeforeAck.holds).toBe(1)
    expect(day2BeforeAck.coins).toBe(CARD_DEFENSE_HOLD_COINS)
    expect(day2BeforeAck.unseenChallenges).toBe(day1Unseen.challenges + 1)
    expect(day2BeforeAck.unseenHolds).toBe(day1Unseen.holds + 1)
    expect(day2BeforeAck.unseenCoins).toBe(day1Unseen.coins + CARD_DEFENSE_HOLD_COINS)

    // Invalid ack body rejected.
    expect((await server.call('POST', '/api/card/defense/ack', def.token, { challenges: -1, holds: 0, coins: 0 })).status).toBe(400)

    // Acking only Day 1's displayed counts preserves Day 2's concurrent challenge!
    const ack1 = await server.call('POST', '/api/card/defense/ack', def.token, day1Unseen)
    expect(ack1.status).toBe(200)
    expect(ack1.body.player.card.defense).toMatchObject({
      challenges: 1,
      holds: 1,
      coins: CARD_DEFENSE_HOLD_COINS,
      unseenChallenges: 1,
      unseenHolds: 1,
      unseenCoins: CARD_DEFENSE_HOLD_COINS,
    })

    // Acking the remaining Day 2 count brings unseen to 0.
    const ack2 = await server.call('POST', '/api/card/defense/ack', def.token, {
      challenges: 1,
      holds: 1,
      coins: CARD_DEFENSE_HOLD_COINS,
    })
    expect(ack2.body.player.card.defense).toMatchObject({ unseenChallenges: 0, unseenHolds: 0, unseenCoins: 0 })

    // Attacker daily cap (10 rewarded battles) stops extra rewards even on honest fights.
    await server.edit(atk1.id, (save) => {
      save.card.attack.day = dayOf(clock)
      save.card.attack.rewards = CARD_ATTACK_DAILY_CAP
    })
    const def2 = await server.createPlayer('Host2', 'fire')
    const card2 = ((await server.call('POST', '/api/card', def2.token)).body as MyCardResponse).card.cardId
    expect((await finishCardBattleByFighting(ws1, card2)).rewards.coins).toBe(0)
  })

  it('rejects stale cardId even when deleteCard fails during rotateCard', async () => {
    let failDelete = false
    const wrap = (inner: Store): Store => ({
      create: (p) => inner.create(p),
      get: (id) => inner.get(id),
      update: (id, change) => inner.update(id, change),
      addStats: (day, delta) => inner.addStats(day, delta),
      getStats: (day) => inner.getStats(day),
      putCard: (c, p) => inner.putCard(c, p),
      getCardOwner: (c) => inner.getCardOwner(c),
      addReport: (r) => inner.addReport(r),
      listReports: () => inner.listReports(),
      getEvent: (id) => inner.getEvent(id),
      putEvent: (e) => inner.putEvent(e),
      listEvents: () => inner.listEvents(),
      addEventStats: (id, d) => inner.addEventStats(id, d),
      getEventStats: (id) => inner.getEventStats(id),
      getRoute: (id) => inner.getRoute(id),
      putRoute: (r) => inner.putRoute(r),
      listRoutes: () => inner.listRoutes(),
      addRouteStats: (id, d) => inner.addRouteStats(id, d),
      getRouteStats: (id) => inner.getRouteStats(id),
      getRaid: (w) => inner.getRaid(w),
      applyRaidBatch: (w, m, e, n) => inner.applyRaidBatch(w, m, e, n),
      deleteCard(c) {
        if (failDelete) return Promise.reject(new Error('simulated deleteCard failure'))
        return inner.deleteCard(c)
      },
    })

    server = await testServer({}, wrap)
    const alice = await server.createPlayer('Alice', 'fire')
    const bob = await server.createPlayer('Bob', 'water')

    const card1 = ((await server.call('POST', '/api/card', alice.token)).body as MyCardResponse).card.cardId
    failDelete = true
    const rotated = await server.call('POST', '/api/card/rotate', alice.token)
    expect(rotated.status).toBe(200)
    const card2 = (rotated.body as MyCardResponse).card.cardId
    expect(card2).not.toBe(card1)

    // The orphaned cards/{card1} mapping still exists in the store...
    expect(await server.store.getCardOwner(card1)).toBe(alice.id)
    // ...yet lookup and clone battle both reject card1 because owner.card.id !== card1!
    expect(await server.call('GET', `/api/cards/${card1}`, bob.token)).toMatchObject({ status: 400, body: { error: 'card_unavailable' } })
    const wsBob = await server.connect(bob.token)
    await wsBob.next('ready')
    wsBob.send({ type: 'battle.start', source: { type: 'card', cardId: card1 } })
    expect((await wsBob.next('error')).code).toBe('card_unavailable')

    // Meanwhile the rotated card2 works normally.
    expect(await server.call('GET', `/api/cards/${card2}`, bob.token)).toMatchObject({ status: 200 })
  })

  it('masks filtered names in card and battle view, runs read-only reports script without reporter IDs, survives backup restore, and works on FirestoreStore', async () => {
    let clock = Date.UTC(2026, 4, 15, 6, 30, 0)
    server = await testServer({ cardLookupPerMinute: 6, cardReportPerHour: 5, now: () => clock })
    const badNamed = await server.createPlayer('幹你娘啦', 'fire')
    const viewer = await server.createPlayer('Mina', 'water')

    const cardId = ((await server.call('POST', '/api/card', badNamed.token)).body as MyCardResponse).card.cardId
    const res = await server.call('GET', `/api/cards/${cardId}`, viewer.token)
    expect(res.status).toBe(200)
    // Name filtered on public card without altering owner's saved name.
    expect((res.body as CardResponse).card.name).toBeNull()
    expect((res.body as CardResponse).card.fallbackCode).toBe(cardFallbackCode(cardId))
    expect((await server.store.get(badNamed.id))!.name).toBe('幹你娘啦')

    // BattleView includes fallbackCode for masked owners so the client localizes it in the viewer's language.
    const wsViewer = await server.connect(viewer.token)
    await wsViewer.next('ready')
    wsViewer.send({ type: 'battle.start', source: { type: 'card', cardId } })
    const maskedView: BattleView = (await wsViewer.next('battle.state')).view
    expect(maskedView.foe.fallbackCode).toBe(cardFallbackCode(cardId))
    wsViewer.send({ type: 'battle.action', battleId: maskedView.battleId, turn: maskedView.turn, action: { type: 'forfeit' } })
    await wsViewer.next('battle.end')

    // Normal-named defender has no fallbackCode.
    const minaCardId = ((await server.call('POST', '/api/card', viewer.token)).body as MyCardResponse).card.cardId
    const wsBad = await server.connect(badNamed.token)
    await wsBad.next('ready')
    wsBad.send({ type: 'battle.start', source: { type: 'card', cardId: minaCardId } })
    const normalView: BattleView = (await wsBad.next('battle.state')).view
    expect(normalView.foe.fallbackCode).toBeUndefined()
    expect(normalView.foe.name).toBe('Mina')
    wsBad.send({ type: 'battle.action', battleId: normalView.battleId, turn: normalView.turn, action: { type: 'forfeit' } })
    await wsBad.next('battle.end')

    // Report accepts only fixed reasons and rejects free-text extra fields.
    expect((await server.call('POST', `/api/cards/${cardId}/report`, viewer.token, { reason: 'inappropriate_name', note: 'free text' })).body.error).toBe('bad_request')
    expect((await server.call('POST', `/api/cards/${cardId}/report`, viewer.token, { reason: 'other' })).body.error).toBe('bad_request')
    expect((await server.call('POST', `/api/cards/${cardId}/report`, viewer.token, { reason: 'inappropriate_name' })).status).toBe(200)
    clock += 60_000
    expect((await server.call('POST', `/api/cards/${cardId}/report`, viewer.token, { reason: 'spam' })).status).toBe(200)
    clock += 60_000
    expect((await server.call('POST', `/api/cards/${minaCardId}/report`, badNamed.token, { reason: 'harassment' })).status).toBe(200)
    const reportFiles = await readdir(join(server.dataDir, 'reports'))
    expect(reportFiles).toHaveLength(3)

    // Read-only reports script lists time, reason, target's current public name (masked if filtered), and count; NEVER prints reporter!
    const reportRows = await loadReportRows(server.store)
    expect(reportRows).toHaveLength(3)
    expect(reportRows[0]).toMatchObject({ reason: 'harassment', target: 'Mina', count: 1 })
    expect(reportRows[1]).toMatchObject({ reason: 'spam', target: `訓練家 ${cardFallbackCode(cardId)}`, count: 2 })
    expect(reportRows[2]).toMatchObject({ reason: 'inappropriate_name', target: `訓練家 ${cardFallbackCode(cardId)}`, count: 2 })
    const table = formatReportsTable(reportRows)
    expect(table).toContain('Mina')
    expect(table).toContain(`訓練家 ${cardFallbackCode(cardId)}`)
    expect(table).toContain('inappropriate_name')
    expect(table).not.toContain(viewer.id)
    expect(table).not.toContain(badNamed.id)
    expect(table).not.toContain('幹你娘啦')
    expect(formatReportsTable([])).toBe('No reports.')

    // Report rate limiter kicks in after 3 calls on viewer.
    expect((await server.call('POST', `/api/cards/${cardId}/report`, viewer.token, { reason: 'spam' })).status).toBe(200)
    expect(await server.call('POST', `/api/cards/${cardId}/report`, viewer.token, { reason: 'spam' })).toMatchObject({ status: 429, body: { error: 'rate_limited' } })

    // Backup & restore preserves cardId and ownership on the restored token.
    const { card: backupCard } = (await server.call('POST', '/api/backup', badNamed.token)).body as BackupResponse
    const secret = randomBytes(32).toString('base64url')
    const restored = (await server.call('POST', '/api/restore', undefined, { card: backupCard, secret })).body as RestoreResponse
    expect(restored.player.card.id).toBe(cardId)
    expect(await server.store.getCardOwner(cardId)).toBe(badNamed.id)
    const afterRestore = (await server.call('POST', '/api/card', restored.token)).body as MyCardResponse
    expect(afterRestore.card.cardId).toBe(cardId)

    // FirestoreStore implements putCard, getCardOwner, deleteCard, addReport, and listReports.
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
          get: async () => ({
            docs: [...bucket.values()].map((value) => ({ data: () => value })),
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
    const listed = await firestore.listReports()
    expect(listed).toHaveLength(1)
    expect(listed[0]).toMatchObject({ reason: 'spam', targetPlayerId: badNamed.id })
  })

  it('disables equipped gear and 5th move loadout in both card clone and friend clone battles (kind pvp)', async () => {
    server = await testServer()
    const host = await server.createPlayer('Host', 'fire')
    const challenger = await server.createPlayer('Chl', 'water')

    const waterKnown = knownMoves(STARTERS.water, 35)
    const fifthWater = waterKnown[4]!
    const customLoadout = [...waterKnown.slice(0, 3), fifthWater]
    const fireKnown = knownMoves(STARTERS.fire, 35)
    // Equip Power Bank (+1 starting energy in PvE) and a 5th-move loadout on a Lv.35 monster.
    await server.edit(challenger.id, (save) => {
      const m = save.monsters[save.party[0]!]!
      m.level = 35
      m.hp = statsOf(m.genome, 35).hp
      m.gear = 'powerBank'
      m.moves = customLoadout
    })
    await server.edit(host.id, (save) => {
      const m = save.monsters[save.party[0]!]!
      m.level = 35
      m.hp = statsOf(m.genome, 35).hp
      m.gear = 'powerBank'
      m.moves = [...fireKnown.slice(0, 3), fireKnown[4]!]
    })

    const hostCard = ((await server.call('POST', '/api/card', host.token)).body as MyCardResponse).card.cardId
    const chlCard = ((await server.call('POST', '/api/card', challenger.token)).body as MyCardResponse).card.cardId
    await server.call('POST', `/api/cards/${hostCard}/friend`, challenger.token)
    await server.call('POST', `/api/cards/${chlCard}/friend`, host.token)
    const friendHandle = ((await server.call('GET', '/api/friends?tab=friend', challenger.token)).body as { friends: Array<{ handle: string }> }).friends[0]!.handle

    const ws = await server.connect(challenger.token)
    await ws.next('ready')

    const expectedPvpMoves = movesOf(STARTERS.water, PVP_LEVEL)
    for (const source of [
      { type: 'card' as const, cardId: hostCard },
      { type: 'friend' as const, handle: friendHandle },
    ]) {
      ws.send({ type: 'battle.start', source })
      const view: BattleView = (await ws.next('battle.state')).view
      expect(view.kind).toBe('pvp')
      expect(view.clone).toBe(true)
      const active = view.you.party[view.you.active]!
      expect(active.gear).toBeNull()
      // Power Bank would grant 3 starting energy if active; PvP stays at default 2.
      expect(active.energy).toBe(2)
      expect(active.moves).toEqual(expectedPvpMoves)
      expect(active.moves).not.toContain(fifthWater)
      ws.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'forfeit' } })
      await ws.next('battle.end')
    }
  })
})
