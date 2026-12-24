import { afterEach, describe, expect, it } from 'vitest'
import {
  PVP_LEVEL,
  SEASON_BASE_RATING,
  SEASON_MS,
  SEASON_PAIR_DAILY_CAP,
  STARTERS,
  createRng,
  knownMoves,
  randomGenome,
  seasonIdOf,
  softResetRating,
  speciesOf,
  statsOf,
  upgradeSave,
  type BattleView,
  type CardResponse,
  type FriendsResponse,
  type MyCardResponse,
  type SeasonClaimResponse,
  type SeasonResponse,
} from '../../shared/src/index.ts'
import { SeasonSettler, applySeasonSettlement, planSeasonSettlement, settleSeasonSide } from '../src/season.ts'
import { testServer } from './helpers.ts'

function genomeWithRarity(target: 'common' | 'rare' | 'epic' | 'legendary'): string {
  const rng = createRng(4242)
  for (;;) {
    const g = randomGenome(rng)
    if (speciesOf(g).rarity === target) return g
  }
}

let server: Awaited<ReturnType<typeof testServer>> | undefined
afterEach(async () => {
  await server?.stop()
  server = undefined
})

describe('ranked battle season', () => {
  it('enforces common/rare rule with exact offending monster IDs, keeps gear & 5th move off, tracks daily 3-match pair cap on both sides, handles double-disconnect and one-sided write failure retry, and exposes frames on cards & friends', async () => {
    // Anchor inside Season 1 (Wednesday 2026-12-23 12:00 Asia/Taipei).
    let clock = Date.UTC(2026, 11, 23, 4, 0, 0)
    server = await testServer({ now: () => clock, pvpDisconnectMs: 80 })

    const alice = await server.createPlayer('Alice', 'water')
    const bob = await server.createPlayer('Bob', 'fire')
    const bystander = await server.createPlayer('Idle', 'wood')

    const epicGenome = genomeWithRarity('epic')
    const epicId = 'epic-mon-1'
    const waterKnown = knownMoves(STARTERS.water, 35)
    const fifthMove = waterKnown[4]!

    // Give Alice an Epic monster in her party AND gear + 5th move on her starter.
    await server.edit(alice.id, (save) => {
      const lead = save.monsters[save.party[0]!]!
      lead.level = 35
      lead.gear = 'powerBank'
      lead.moves = [...waterKnown.slice(0, 3), fifthMove]
      save.monsters[epicId] = {
        id: epicId,
        genome: epicGenome,
        level: 25,
        exp: 0,
        hp: statsOf(epicGenome, 25).hp,
        caughtAt: clock,
      }
      save.party.push(epicId)
    })

    const wsA = await server.connect(alice.token)
    const wsB = await server.connect(bob.token)
    await wsA.next('ready')
    await wsB.next('ready')

    // 1. Season queue rejects Alice's Epic monster with exact offending monster ID.
    wsA.send({ type: 'pvp.season' })
    const rejectMsg = await wsA.next('error')
    expect(rejectMsg.code).toBe('season_party_invalid')
    expect(rejectMsg.monsters).toEqual([epicId])

    // 2. Casual quick match is NOT restricted by the season rule (Alice can still queue with Epic).
    wsA.send({ type: 'pvp.quick' })
    const casualWait = await wsA.next('pvp.waiting')
    expect(casualWait.mode).toBe('quick')
    wsA.send({ type: 'pvp.cancel' })
    await wsA.next('pvp.cancelled')

    // Remove the Epic monster from Alice's party -> now eligible for Season 1!
    await server.edit(alice.id, (save) => {
      save.party = [save.party[0]!]
    })

    // 3. Play 3 counted season matches (forfeit counts as loss for Bob, win for Alice).
    //    Also verify Lv.25, gear === null, energy === 2 (Power Bank inactive), and 5th move excluded!
    let prevAliceRating = SEASON_BASE_RATING
    for (let game = 0; game < SEASON_PAIR_DAILY_CAP; game++) {
      wsA.send({ type: 'pvp.season' })
      const wA = await wsA.next('pvp.waiting')
      expect(wA.mode).toBe('season')
      wsB.send({ type: 'pvp.season' })
      const [sA, sB] = await Promise.all([wsA.next('battle.state'), wsB.next('battle.state')])
      const viewA: BattleView = sA.view
      expect(viewA.kind).toBe('pvp')
      expect(viewA.season).toBe(true)
      const activeA = viewA.you.party[viewA.you.active]!
      expect(activeA.level).toBe(PVP_LEVEL)
      expect(activeA.gear).toBeNull()
      expect(activeA.energy).toBe(2)
      expect(activeA.moves).not.toContain(fifthMove)

      wsB.send({ type: 'battle.action', battleId: sB.view.battleId, turn: sB.view.turn, action: { type: 'forfeit' } })
      const [endA, endB] = await Promise.all([wsA.next('battle.end'), wsB.next('battle.end')])
      expect(endA.rewards.season).toBeDefined()
      expect(endA.rewards.season!.counted).toBe(true)
      expect(endA.rewards.season!.delta).toBeGreaterThan(0)
      expect(endB.rewards.season!.delta).toBe(-endA.rewards.season!.delta)
      expect(endA.rewards.season!.rating).toBeGreaterThan(prevAliceRating)
      prevAliceRating = endA.rewards.season!.rating
    }

    // 4. Rotating cards or re-queuing CANNOT bypass the 3-match daily pair cap (tracked by playerId on BOTH sides).
    await server.call('POST', '/api/card', alice.token)
    await server.call('POST', '/api/card/rotate', alice.token)
    wsA.send({ type: 'pvp.season' })
    await wsA.next('pvp.waiting')
    wsB.send({ type: 'pvp.season' })
    const [s4A, s4B] = await Promise.all([wsA.next('battle.state'), wsB.next('battle.state')])
    wsB.send({ type: 'battle.action', battleId: s4B.view.battleId, turn: s4B.view.turn, action: { type: 'forfeit' } })
    const [end4A, end4B] = await Promise.all([wsA.next('battle.end'), wsB.next('battle.end')])
    expect(end4A.rewards.season!.counted).toBe(false)
    expect(end4A.rewards.season!.reason).toBe('pair_cap')
    expect(end4A.rewards.season!.delta).toBe(0)
    expect(end4B.rewards.season!.delta).toBe(0)
    expect(end4A.rewards.season!.rating).toBe(prevAliceRating)
    expect(s4A.view.season).toBe(true)

    // 5. Advance to next Taipei day -> pair cap resets! Test BOTH-DISCONNECTED match -> uncounted (0 delta)!
    clock += 86_400_000
    wsA.send({ type: 'pvp.season' })
    await wsA.next('pvp.waiting')
    wsB.send({ type: 'pvp.season' })
    await Promise.all([wsA.next('battle.state'), wsB.next('battle.state')])
    const ratingBeforeDcA = (await server.store.get(alice.id))!.season.rating
    const ratingBeforeDcB = (await server.store.get(bob.id))!.season.rating
    wsA.close()
    wsB.close()
    // Wait for pvpDisconnectMs (80ms) + settlement.
    await new Promise((r) => setTimeout(r, 220))
    expect((await server.store.get(alice.id))!.season.rating).toBe(ratingBeforeDcA)
    expect((await server.store.get(bob.id))!.season.rating).toBe(ratingBeforeDcB)

    // 6. Test one-sided write failure during ranked settlement -> retry brings BOTH sides into consistency without double-counting!
    const wsA2 = await server.connect(alice.token)
    const wsB2 = await server.connect(bob.token)
    await wsA2.next('ready')
    await wsB2.next('ready')
    // Drain any missed battle.end from the double-disconnect match above.
    const origUpdate = server.store.update.bind(server.store)
    let failOnceFor: string | null = null
    server.store.update = (id, change) => {
      if (failOnceFor === id) {
        failOnceFor = null
        return Promise.reject(new Error('transient save failure on Bob'))
      }
      return origUpdate(id, change)
    }

    const beforeFailA = (await server.store.get(alice.id))!.season.rating
    const beforeFailB = (await server.store.get(bob.id))!.season.rating
    wsA2.send({ type: 'pvp.season' })
    await wsA2.next('pvp.waiting')
    wsB2.send({ type: 'pvp.season' })
    const [, sFailB] = await Promise.all([wsA2.next('battle.state'), wsB2.next('battle.state')])
    failOnceFor = bob.id
    wsB2.send({ type: 'battle.action', battleId: sFailB.view.battleId, turn: sFailB.view.turn, action: { type: 'forfeit' } })
    const endFailA = await wsA2.next('battle.end')
    const errFailB = await wsB2.next('error')
    expect(errFailB.code).toBe('server_error')
    const deltaA = endFailA.rewards.season!.delta
    expect(deltaA).toBeGreaterThan(0)
    // Alice already updated; Bob failed once -> calling GET /api/season triggers pending retry!
    const bobAfterRetry = (await server.call('GET', '/api/season', bob.token)).body as SeasonResponse
    const aliceAfterRetry = (await server.store.get(alice.id))!.season
    expect(aliceAfterRetry.rating).toBe(beforeFailA + deltaA) // NOT double-applied!
    expect(bobAfterRetry.season.rating).toBe(Math.max(800, beforeFailB - deltaA)) // Caught up cleanly!

    // Also verify direct applySeasonSettlement idempotency on duplicate battleId.
    const snapA = (await server.store.get(alice.id))!
    const snapB = (await server.store.get(bob.id))!
    const plan = planSeasonSettlement({
      battleId: 'dedup-battle-1',
      now: clock,
      players: [snapA, snapB],
      outcomes: ['win', 'lose'],
      bothDisconnected: false,
    })
    const draftA = structuredClone(snapA)
    const r1 = applySeasonSettlement(draftA, 0, plan, clock)
    const r2 = applySeasonSettlement(draftA, 0, plan, clock)
    expect(r1.rating).toBe(r2.rating)
    expect(draftA.season.wins).toBe(snapA.season.wins + 1)

    // 7. Clone battle does NOT affect season rating.
    const bobCard = ((await server.call('POST', '/api/card', bob.token)).body as MyCardResponse).card
    const ratingBeforeClone = (await server.store.get(alice.id))!.season.rating
    wsA2.send({ type: 'battle.start', source: { type: 'card', cardId: bobCard.cardId } })
    const cloneView = (await wsA2.next('battle.state')).view
    wsA2.send({ type: 'battle.action', battleId: cloneView.battleId, turn: cloneView.turn, action: { type: 'forfeit' } })
    const cloneEnd = await wsA2.next('battle.end')
    expect(cloneEnd.rewards.season).toBeUndefined()
    expect((await server.store.get(alice.id))!.season.rating).toBe(ratingBeforeClone)

    // 8. Boost Alice to Gold tier (1260) and make Alice & Bob mutual friends, then roll forward 4 weeks to Season 2!
    const s1Id = seasonIdOf(clock)
    await server.edit(alice.id, (save) => {
      save.season.rating = 1260
    })
    const aliceCard = ((await server.call('POST', '/api/card', alice.token)).body as MyCardResponse).card
    await server.call('POST', `/api/cards/${bobCard.cardId}/friend`, alice.token)
    await server.call('POST', `/api/cards/${aliceCard.cardId}/friend`, bob.token)

    clock += SEASON_MS
    const s2Id = seasonIdOf(clock)
    expect(s2Id).not.toBe(s1Id)

    // Non-participant bystander gets NO claimable reward!
    const idleSeason = (await server.call('GET', '/api/season', bystander.token)).body as SeasonResponse
    expect(idleSeason.season.claimable).toBeNull()
    const idleClaim = (await server.call('POST', '/api/season/claim', bystander.token)).body as SeasonClaimResponse
    expect(idleClaim.claimed).toBe(false)

    // Alice claims Season 1 Gold reward ONCE -> unlocks 'gold' title & card frame, soft-resets rating for Season 2!
    const claim1 = (await server.call('POST', '/api/season/claim', alice.token)).body as SeasonClaimResponse
    const claim2 = (await server.call('POST', '/api/season/claim', alice.token)).body as SeasonClaimResponse
    expect(claim1.claimed).toBe(true)
    expect(claim1.reward).toMatchObject({ seasonId: s1Id, tier: 'gold', frame: 'gold', rating: 1260 })
    expect(claim1.player.season.frame).toBe('gold')
    expect(claim1.player.season.title).toBe('gold')
    expect(claim1.player.season.rating).toBe(softResetRating(1260))
    expect(claim2.claimed).toBe(false)

    // Bob views Alice's public card AND friends page -> sees Alice's earned 'gold' frame and title!
    const viewedCard = ((await server.call('GET', `/api/cards/${aliceCard.cardId}`, bob.token)).body as CardResponse).card
    expect(viewedCard.frame).toBe('gold')
    expect(viewedCard.seasonTitle).toBe('gold')

    const bobFriends = (await server.call('GET', '/api/friends?tab=friend', bob.token)).body as FriendsResponse
    const aliceFriend = bobFriends.friends.find((f) => f.name === 'Alice')
    expect(aliceFriend).toBeDefined()
    expect(aliceFriend!.frame).toBe('gold')
    expect(aliceFriend!.seasonTitle).toBe('gold')

    // 9. Old save without `season` upgrades cleanly.
    const rawOld = structuredClone((await server.store.get(bystander.id))!) as unknown as Record<string, unknown>
    delete rawOld.season
    expect(upgradeSave(rawOld).season).toMatchObject({
      seasonId: '',
      rating: SEASON_BASE_RATING,
      frame: 'default',
      title: null,
      pendingReward: null,
    })
  })
})

describe('ranked settlement recovery', () => {
  const clock = Date.UTC(2026, 11, 23, 4, 0, 0)

  async function pair() {
    server = await testServer({ now: () => clock })
    const alice = await server.createPlayer('Alice', 'water')
    const bob = await server.createPlayer('Bob', 'fire')
    const plan = planSeasonSettlement({
      battleId: 'battle-1',
      now: clock,
      players: [(await server.store.get(alice.id))!, (await server.store.get(bob.id))!],
      outcomes: ['win', 'lose'],
      bothDisconnected: false,
    })
    return { server, alice, bob, plan }
  }

  it('finishes a one-sided result after a restart, from what the written save remembers', async () => {
    const { server, alice, bob, plan } = await pair()
    // Only Alice's write landed before the process died.
    await server.edit(alice.id, (save) => void settleSeasonSide(save, 0, plan, clock))

    const restarted = new SeasonSettler(server.store, 0)
    await restarted.replayFromSave((await server.store.get(alice.id))!)
    await restarted.replayFromSave((await server.store.get(alice.id))!)

    const [a, b] = [(await server.store.get(alice.id))!, (await server.store.get(bob.id))!]
    expect(a.season.rating + b.season.rating).toBe(SEASON_BASE_RATING * 2)
    expect(a.season.wins).toBe(1)
    expect(b.season.losses).toBe(1)
    expect(a.season.owed).toEqual([])
    expect(b.season.pairCounts[alice.id]).toBe(1)
  })

  it('files a retry from a finished season under that season, not over the new one', async () => {
    const { server, bob, plan } = await pair()
    const draft = structuredClone((await server.store.get(bob.id))!)
    const later = clock + SEASON_MS
    draft.season = { ...draft.season, seasonId: seasonIdOf(later), rating: 1040, wins: 2, pairDay: '2027-01-20', pairCounts: { x: 3 } }

    applySeasonSettlement(draft, 1, plan, clock)

    expect(draft.season).toMatchObject({ seasonId: seasonIdOf(later), rating: 1040, wins: 2, losses: 0 })
    expect(draft.season.pairCounts).toEqual({ x: 3 })
  })

  it('requeues the eligible player when the waiting one swapped in a banned monster', async () => {
    server = await testServer({ now: () => clock })
    const alice = await server.createPlayer('Alice', 'water')
    const bob = await server.createPlayer('Bob', 'fire')
    const [wsA, wsB] = [await server.connect(alice.token), await server.connect(bob.token)]
    await Promise.all([wsA.next('ready'), wsB.next('ready')])
    wsA.send({ type: 'pvp.season' })
    await wsA.next('pvp.waiting')

    const genome = genomeWithRarity('epic')
    await server.edit(alice.id, (save) => {
      save.monsters.banned = { id: 'banned', genome, level: 25, exp: 0, hp: 1, caughtAt: clock }
      save.party.push('banned')
    })
    wsB.send({ type: 'pvp.season' })

    expect((await wsA.next('error')).monsters).toEqual(['banned'])
    expect((await wsB.next('pvp.waiting')).mode).toBe('season')
    expect(wsB.log.filter((message) => message.type === 'error')).toEqual([])
  })
})
