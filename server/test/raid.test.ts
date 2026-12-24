import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Firestore } from '@google-cloud/firestore'
import { afterEach, describe, expect, it } from 'vitest'
import {
  RAID_DAILY_ATTEMPTS,
  RAID_DEFEAT_COINS,
  RAID_DEFEAT_SHARDS,
  RAID_HP_CAP,
  RAID_HP_FLOOR,
  RAID_PARTICIPATE_COINS,
  RAID_PARTICIPATE_SHARDS,
  RAID_ROUNDS,
  STARTERS,
  TOTAL_FAMILIES,
  chooseAiAction,
  createBattle,
  createRng,
  familyKeyOf,
  knownMoves,
  legalActions,
  previousWeekIdFromId,
  raidBossOf,
  raidMaxHp,
  randomGenome,
  resolve,
  speciesOf,
  statsOf,
  upgradeSave,
  weekIdOf,
  weekNumberOf,
  type BattleView,
  type GearId,
  type RaidClaimResponse,
  type RaidResponse,
  type StoredRaidWeekRecord,
} from '../../shared/src/index.ts'
import { RaidCoordinator, raidBossTeam, settlePlayerRaid } from '../src/raid.ts'
import { FileStore } from '../src/store/file.ts'
import { FirestoreStore } from '../src/store/firestore.ts'
import type { Store } from '../src/store/types.ts'
import { testServer } from './helpers.ts'

/** Simulates one full 8-round raid attempt using the real battle engine. */
function simulateAttempt(
  weekNumber: number,
  partySpec: ReadonlyArray<{ genome: string; level: number; gear?: GearId; useFifthMove?: boolean }>,
  remainingHp: number,
  maxHp: number,
  seed: number,
): number {
  const rng = createRng(seed)
  const maxLevel = Math.max(...partySpec.map((m) => m.level))
  const team = {
    name: 'Sim',
    members: partySpec.map((m, i) => {
      const known = knownMoves(m.genome, m.level)
      const moves = m.useFifthMove && known.length >= 5 ? [...known.slice(0, 3), known[4]!] : undefined
      return {
        id: `m-${i}`,
        genome: m.genome,
        level: m.level,
        hp: statsOf(m.genome, m.level).hp,
        ...(m.gear ? { gear: m.gear } : {}),
        ...(moves ? { moves } : {}),
      }
    }),
  }
  const boss = raidBossTeam(weekNumber, maxLevel, remainingHp, maxHp)
  let state = createBattle({ kind: 'raid', teams: [team, boss], maxRounds: RAID_ROUNDS })
  while (state.phase.type !== 'over') {
    const a0 = legalActions(state, 0).length > 0 ? chooseAiAction(state, 0, rng) : null
    const a1 = legalActions(state, 1).length > 0 ? chooseAiAction(state, 1, rng) : null
    state = resolve(state, [a0, a1], rng).state
  }
  return Math.max(0, remainingHp - state.teams[1].members[0]!.hp)
}

let server: Awaited<ReturnType<typeof testServer>> | undefined
const tempDirs: string[] = []
afterEach(async () => {
  await server?.stop()
  server = undefined
  for (const dir of tempDirs.splice(0)) await rm(dir, { recursive: true, force: true })
})

describe('weekly raid titan', () => {
  it('paces weekly defeat to days 4-6 for mixed players (1-2 runs/day), lets solo Lv.10 clear within a week, and stops solo Lv.50 from finishing day 1', () => {
    const weekNum = 2940
    // Verify boss reuses all 64 existing families across 64 consecutive weeks (no new family created).
    const seenFamilies = new Set<string>()
    for (let w = 0; w < 64; w++) {
      seenFamilies.add(familyKeyOf(raidBossOf(weekNum + w).genome))
    }
    expect(seenFamilies.size).toBe(TOTAL_FAMILIES)

    const rng = createRng(9911)
    const sampleRuns = (lv: number, geared: boolean, count = 80) => {
      const gears: readonly GearId[] = ['powerBank', 'plug', 'bubbleWrap']
      const out: number[] = []
      for (let i = 0; i < count; i++) {
        const party = Array.from({ length: 3 }, (_, idx) => {
          let genome: string
          for (;;) {
            genome = randomGenome(rng)
            const r = speciesOf(genome).rarity
            if (r === 'common' || r === 'rare') break
          }
          return { genome, level: lv, ...(geared ? { gear: gears[idx]!, useFifthMove: true } : {}) }
        })
        out.push(simulateAttempt(weekNum + (i % 64), party, 500_000, 500_000, 1000 + lv * 1000 + i))
      }
      return out
    }

    const pools = {
      lv5: sampleRuns(5, false),
      lv10: sampleRuns(10, false),
      lv25: sampleRuns(25, false),
      lv35: sampleRuns(35, true),
      lv50: sampleRuns(50, true),
    }
    const avg = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length
    expect(avg(pools.lv50)).toBeGreaterThan(avg(pools.lv10))
    // Beginners still contribute a meaningful share relative to Lv.50.
    expect(avg(pools.lv10) / avg(pools.lv50)).toBeGreaterThan(0.5)

    const simPacing = (roster: Array<keyof typeof pools>, attemptsPerDay: () => number) => {
      const days: number[] = []
      let cleared = 0
      let day1 = 0
      for (let t = 0; t < 200; t++) {
        let hp = raidMaxHp(roster.length)
        let clearDay = 8
        for (let day = 1; day <= 7 && hp > 0; day++) {
          for (const key of roster) {
            const runs = attemptsPerDay()
            for (let r = 0; r < runs && hp > 0; r++) {
              const pool = pools[key]
              hp = Math.max(0, hp - pool[Math.floor(rng() * pool.length)]!)
            }
          }
          if (hp === 0) clearDay = day
        }
        if (clearDay <= 7) cleared += 1
        if (clearDay === 1) day1 += 1
        days.push(clearDay)
      }
      days.sort((a, b) => a - b)
      return { median: days[100]!, clearedRate: cleared / 200, day1 }
    }

    const mixed = simPacing(['lv5', 'lv10', 'lv25', 'lv35', 'lv50'], () => (rng() < 0.5 ? 1 : 2))
    expect(mixed.median).toBeGreaterThanOrEqual(4)
    expect(mixed.median).toBeLessThanOrEqual(6)

    const solo10 = simPacing(['lv10'], () => 2)
    expect(solo10.median).toBeLessThanOrEqual(7)
    expect(solo10.clearedRate).toBeGreaterThanOrEqual(0.95)

    const solo50 = simPacing(['lv50'], () => 3)
    expect(solo50.day1).toBe(0)
    expect(raidMaxHp(1000)).toBe(RAID_HP_CAP)
  })

  it('aggregates 200 concurrent battles via max(old,new), deduplicates resends, retries failures, scales old weeks by weekId-1, and stores 5,000 players compactly under 1 MiB', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'qrm-raid-test-'))
    tempDirs.push(dir)
    const fileStore = new FileStore(dir)

    let failMode: 'none' | 'before-write' | 'after-write' = 'none'
    let clock = Date.UTC(2026, 4, 24, 15, 59, 50) // Sunday 2026-05-24 23:59:50 Asia/Taipei
    const week1 = weekIdOf(clock)
    expect(week1).toBe('2026-05-18')

    const flakyStore: Store = {
      create: (p) => fileStore.create(p),
      get: (id) => fileStore.get(id),
      update: (id, change) => fileStore.update(id, change),
      addStats: (day, delta) => fileStore.addStats(day, delta),
      getStats: (day) => fileStore.getStats(day),
      putCard: (c, p) => fileStore.putCard(c, p),
      getCardOwner: (c) => fileStore.getCardOwner(c),
      deleteCard: (c) => fileStore.deleteCard(c),
      addReport: (r) => fileStore.addReport(r),
      listReports: () => fileStore.listReports(),
      getEvent: (id) => fileStore.getEvent(id),
      putEvent: (e) => fileStore.putEvent(e),
      listEvents: () => fileStore.listEvents(),
      addEventStats: (id, d) => fileStore.addEventStats(id, d),
      getEventStats: (id) => fileStore.getEventStats(id),
      getRoute: (id) => fileStore.getRoute(id),
      putRoute: (r) => fileStore.putRoute(r),
      listRoutes: () => fileStore.listRoutes(),
      addRouteStats: (id, d) => fileStore.addRouteStats(id, d),
      getRouteStats: (id) => fileStore.getRouteStats(id),
      getRaid: (w) => fileStore.getRaid(w),
      async applyRaidBatch(w, m, e, n) {
        if (failMode === 'before-write') throw new Error('disk unavailable')
        const result = await fileStore.applyRaidBatch(w, m, e, n)
        if (failMode === 'after-write') throw new Error('timeout after remote commit')
        return result
      },
    }

    const coord = new RaidCoordinator({ store: flakyStore, flushMs: 0, now: () => clock })
    const players = Array.from({ length: 40 }, (_, i) => (i + 1).toString(16).padStart(32, '0'))

    // 200 concurrent battles across 40 unique players: each player runs 5 battles reaching cumulative 10..50
    // (submitted concurrently and out-of-order -> max(old, new) must converge to 50 * 40 = 2000).
    const allEntries = Array.from({ length: 200 }, (_, i) => ({
      playerId: players[i % 40]!,
      damage: (Math.floor(i / 40) + 1) * 10,
    }))
    await Promise.all(allEntries.map((entry) => coord.recordDamage(week1, entry)))
    await coord.flush()

    const after200 = await fileStore.getRaid(week1)
    expect(after200).not.toBeNull()
    expect(after200!.totalDamage).toBe(2000)
    expect(after200!.participants).toBe(40)

    // Resending the exact same 200 entries (in reverse order) adds 0 damage.
    await Promise.all([...allEntries].reverse().map((entry) => coord.recordDamage(week1, entry)))
    await coord.flush()
    expect((await fileStore.getRaid(week1))!.totalDamage).toBe(2000)

    // Write failure BEFORE commit -> entries stay pending -> retry succeeds cleanly with zero loss.
    failMode = 'before-write'
    await coord.recordDamage(week1, { playerId: players[0]!, damage: 170 }) // +120 over 50
    await coord.flush()
    expect((await fileStore.getRaid(week1))!.totalDamage).toBe(2000)

    failMode = 'none'
    await coord.flush()
    expect((await fileStore.getRaid(week1))!.totalDamage).toBe(2120)

    // Write failure AFTER remote commit (timeout) -> retry merges max(200, 200) -> ZERO double counting!
    failMode = 'after-write'
    await coord.recordDamage(week1, { playerId: players[1]!, damage: 200 }) // +150 over 50
    await coord.flush()
    expect((await fileStore.getRaid(week1))!.totalDamage).toBe(2270)

    failMode = 'none'
    await coord.flush()
    expect((await fileStore.getRaid(week1))!.totalDamage).toBe(2270)

    // Week boundary rollover: advance 20 seconds -> Monday 2026-05-25 00:00:10 Asia/Taipei!
    clock += 20_000
    const week2 = weekIdOf(clock)
    expect(week2).toBe('2026-05-25')
    expect(previousWeekIdFromId(week2)).toBe(week1)
    expect(weekNumberOf(clock)).toBe(weekNumberOf(clock - 20_000) + 1)

    // Point 2 regression test: ensureWeek on an OLD week (`week2`) when `now` is ALREADY in `week3`
    // MUST scale `week2` from `week1`'s 40 participants (NOT `now`'s previous week `week2`!).
    clock += 7 * 86_400_000
    const week3 = weekIdOf(clock)
    expect(week3).toBe('2026-06-01')
    const freshCoord = new RaidCoordinator({ store: fileStore, flushMs: 0, now: () => clock })
    const oldWeek2Rec = await freshCoord.ensureWeek(week2)
    expect(oldWeek2Rec.maxHp).toBe(raidMaxHp(40))
    // And ensureWeek for `week0` (before week1) scales from week(-1) = 0 participants, NOT week2.
    const week0 = previousWeekIdFromId(week1)
    const oldWeek0Rec = await freshCoord.ensureWeek(week0)
    expect(oldWeek0Rec.maxHp).toBe(RAID_HP_FLOOR)
    await coord.close()
    await freshCoord.close()

    // Point 1 test: 5,000 unique players stored as a single compact non-indexed blob well under 1 MiB.
    const fiveThousand = Array.from({ length: 5_000 }, (_, i) => ({
      playerId: (i + 1).toString(16).padStart(32, '0'),
      damage: 100 + (i % 500),
    }))
    const expectedSum = fiveThousand.reduce((sum, e) => sum + e.damage, 0)
    await fileStore.applyRaidBatch(week3, RAID_HP_CAP, fiveThousand, clock)

    const rawFileText = await readFile(join(dir, 'raids', `${week3}.json`), 'utf8')
    const rawDoc = JSON.parse(rawFileText) as StoredRaidWeekRecord & Record<string, unknown>
    expect(typeof rawDoc.totals).toBe('string')
    // No per-player map fields -> immune to Firestore's 40,000 index-entry limit.
    expect(Object.keys(rawDoc).sort()).toEqual(['defeatedAt', 'maxHp', 'participants', 'totalDamage', 'totals', 'weekId'])
    // 5,000 * 20B raw -> ~133.5 KiB base64 JSON, well under Firestore's 1 MiB (1,048,576 B) limit.
    const docBytes = Buffer.byteLength(rawFileText, 'utf8')
    expect(docBytes).toBeLessThan(200_000)

    const reloaded5k = await fileStore.getRaid(week3)
    expect(reloaded5k!.participants).toBe(5_000)
    expect(reloaded5k!.totalDamage).toBe(expectedSum)

    // FirestoreStore persists the same compact scalar schema transactionally and deduplicates via max(old,new).
    const docs = new Map<string, unknown>()
    const fakeDb = {
      collection: () => ({
        doc: (id: string) => ({
          get: async () => ({ data: () => docs.get(id) }),
          set: async (val: unknown) => void docs.set(id, structuredClone(val)),
        }),
      }),
      runTransaction: async <T>(
        fn: (tx: {
          get: (ref: { get: () => Promise<{ data: () => unknown }> }) => Promise<{ data: () => unknown }>
          set: (ref: { set: (v: unknown) => Promise<void> }, v: unknown) => void
        }) => Promise<T>,
      ) =>
        fn({
          get: (ref) => ref.get(),
          set: (ref, val) => void ref.set(val),
        }),
    }
    const firestore = new FirestoreStore(fakeDb as unknown as Firestore)
    const fs1 = await firestore.applyRaidBatch(week2, 5000, [{ playerId: players[0]!, damage: 300 }], clock)
    const fs2 = await firestore.applyRaidBatch(week2, 5000, [{ playerId: players[0]!, damage: 300 }], clock)
    const fs3 = await firestore.applyRaidBatch(week2, 5000, [{ playerId: players[0]!, damage: 250 }], clock)
    expect(fs1.totalDamage).toBe(300)
    expect(fs2.totalDamage).toBe(300)
    expect(fs3.totalDamage).toBe(300)
    const rawFsDoc = docs.get(week2) as StoredRaidWeekRecord
    expect(typeof rawFsDoc.totals).toBe('string')
    expect((await firestore.getRaid(week2))!.participants).toBe(1)
  })

  it('writes player save before aggregating (save failure leaves shared total unchanged), activates gear & 5th move, replays current + unclaimed saves, and grants equal rewards once', async () => {
    let clock = Date.UTC(2026, 4, 20, 4, 0, 0) // Wednesday 2026-05-20 12:00 Asia/Taipei
    server = await testServer({ now: () => clock, raidFlushMs: 0 })

    const vet = await server.createPlayer('Veteran', 'water')
    const newbie = await server.createPlayer('Newbie', 'fire')
    const bystander = await server.createPlayer('Skip', 'wood')

    const waterKnown = knownMoves(STARTERS.water, 50)
    const fifthMove = waterKnown[4]!
    await server.edit(vet.id, (save) => {
      const m = save.monsters[save.party[0]!]!
      m.level = 50
      m.hp = 12 // Damaged in save; raid must start full HP and leave saved HP untouched!
      m.gear = 'powerBank'
      m.moves = [...waterKnown.slice(0, 3), fifthMove]
    })

    // Point 1 test: If player save write fails during battle settlement, shared raid total MUST NOT increase!
    const origUpdate = server.store.update.bind(server.store)
    let failSaveFor: string | null = null
    server.store.update = (id, change) => {
      if (failSaveFor === id) return Promise.reject(new Error('save write failed'))
      return origUpdate(id, change)
    }

    const wsVet = await server.connect(vet.token)
    await wsVet.next('ready')
    wsVet.send({ type: 'battle.start', source: { type: 'raid' } })
    let startView: BattleView = (await wsVet.next('battle.state')).view
    expect(startView.kind).toBe('raid')
    expect(startView.maxRounds).toBe(RAID_ROUNDS)
    const active = startView.you.party[startView.you.active]!
    expect(active.gear).toBe('powerBank')
    expect(active.energy).toBe(3)
    expect(active.hp).toBe(statsOf(STARTERS.water, 50).hp)
    expect(active.moves).toContain(fifthMove)

    const atk0 = startView.actions.find((a) => a.type === 'move' && a.move !== 'tackle') ?? startView.actions.find((a) => a.type === 'move')!
    wsVet.send({ type: 'battle.action', battleId: startView.battleId, turn: startView.turn, action: atk0 })
    startView = (await wsVet.next('battle.turn')).view
    failSaveFor = vet.id
    wsVet.send({ type: 'battle.action', battleId: startView.battleId, turn: startView.turn, action: { type: 'forfeit' } })
    expect((await wsVet.next('error')).code).toBe('server_error')
    failSaveFor = null

    const afterFailedSave = (await server.call('GET', '/api/raid', vet.token)).body as RaidResponse
    expect(afterFailedSave.raid.totalDamage).toBe(0)
    expect(afterFailedSave.raid.participants).toBe(0)
    expect(afterFailedSave.raid.attemptsUsed).toBe(0)

    // Verify settlePlayerRaid idempotency when store.update retries with the same battleId.
    const draftCopy = structuredClone((await server.store.get(vet.id))!)
    const firstSettle = settlePlayerRaid(draftCopy, weekIdOf(clock), 'dup-bat-1', 120, false, 1, clock)
    const retrySettle = settlePlayerRaid(draftCopy, weekIdOf(clock), 'dup-bat-1', 120, false, 1, clock)
    expect(firstSettle.weeklyDamage).toBe(120)
    expect(retrySettle.weeklyDamage).toBe(120)
    expect(draftCopy.raid.attempts).toBe(1)
    expect(draftCopy.raid.damage).toBe(120)

    // Normal raid attempt succeeds, saves player cumulative damage, updates shared total, and preserves saved HP.
    wsVet.send({ type: 'battle.start', source: { type: 'raid' } })
    let view: BattleView = (await wsVet.next('battle.state')).view
    const atkMove = view.actions.find((a) => a.type === 'move' && a.move !== 'tackle') ?? view.actions.find((a) => a.type === 'move')!
    wsVet.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: atkMove })
    view = (await wsVet.next('battle.turn')).view
    wsVet.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'forfeit' } })
    const end1 = await wsVet.next('battle.end')
    expect(end1.rewards.raid).toBeDefined()
    expect(end1.rewards.raid!.damage).toBeGreaterThan(0)
    expect(end1.player.raid.damage).toBe(end1.rewards.raid!.damage)
    expect((await server.store.get(vet.id))!.monsters[end1.player.party[0]!]!.hp).toBe(12)

    // Use remaining 2 daily attempts -> 4th attempt on same Taipei day fails with raid_limit.
    for (let i = 1; i < RAID_DAILY_ATTEMPTS; i++) {
      wsVet.send({ type: 'battle.start', source: { type: 'raid' } })
      const v: BattleView = (await wsVet.next('battle.state')).view
      wsVet.send({ type: 'battle.action', battleId: v.battleId, turn: v.turn, action: { type: 'forfeit' } })
      await wsVet.next('battle.end')
    }
    wsVet.send({ type: 'battle.start', source: { type: 'raid' } })
    expect((await wsVet.next('error')).code).toBe('raid_limit')

    // Newbie deals a smaller hit in the same week.
    const wsNew = await server.connect(newbie.token)
    await wsNew.next('ready')
    wsNew.send({ type: 'battle.start', source: { type: 'raid' } })
    let newView: BattleView = (await wsNew.next('battle.state')).view
    wsNew.send({ type: 'battle.action', battleId: newView.battleId, turn: newView.turn, action: { type: 'move', move: 'tackle' } })
    newView = (await wsNew.next('battle.turn')).view
    wsNew.send({ type: 'battle.action', battleId: newView.battleId, turn: newView.turn, action: { type: 'forfeit' } })
    const newEnd = await wsNew.next('battle.end')
    expect(newEnd.rewards.raid!.damage).toBeGreaterThan(0)

    // Week rollover while undefeated -> Veteran & Newbie get IDENTICAL participation rewards; bystander gets none.
    clock += 7 * 86_400_000
    const vetStatus = (await server.call('GET', '/api/raid', vet.token)).body as RaidResponse
    const newStatus = (await server.call('GET', '/api/raid', newbie.token)).body as RaidResponse
    const skipStatus = (await server.call('GET', '/api/raid', bystander.token)).body as RaidResponse
    expect(vetStatus.raid.claimable).toMatchObject({ defeated: false, coins: RAID_PARTICIPATE_COINS, shards: RAID_PARTICIPATE_SHARDS })
    expect(newStatus.raid.claimable).toMatchObject({ defeated: false, coins: RAID_PARTICIPATE_COINS, shards: RAID_PARTICIPATE_SHARDS })
    expect(skipStatus.raid.claimable).toBeNull()

    const vetCoins0 = (await server.store.get(vet.id))!.coins
    const newCoins0 = (await server.store.get(newbie.id))!.coins
    const claimVet1 = (await server.call('POST', '/api/raid/claim', vet.token)).body as RaidClaimResponse
    const claimVet2 = (await server.call('POST', '/api/raid/claim', vet.token)).body as RaidClaimResponse
    const claimNew = (await server.call('POST', '/api/raid/claim', newbie.token)).body as RaidClaimResponse
    expect(claimVet1.claimed).toBe(true)
    expect(claimVet2.claimed).toBe(false)
    expect(claimNew.claimed).toBe(true)
    expect((await server.store.get(vet.id))!.coins - vetCoins0).toBe(RAID_PARTICIPATE_COINS)
    expect((await server.store.get(newbie.id))!.coins - newCoins0).toBe(RAID_PARTICIPATE_COINS)

    // Crash replay from player save (cumulative `raid.damage` AND carried-over `raid.unclaimed`, no recent limit!):
    const currentWeekId = weekIdOf(clock)
    const week2MaxHp = raidMaxHp(2)
    await server.edit(vet.id, (save) => {
      save.raid.weekId = currentWeekId
      save.raid.damage = week2MaxHp - 200
    })
    await server.edit(newbie.id, (save) => {
      save.raid.weekId = currentWeekId
      save.raid.damage = 300
    })
    // Replaying both players' cumulative weekly totals defeats the Titan cleanly!
    await server.call('GET', '/api/raid', vet.token)
    const afterCrashNew = (await server.call('GET', '/api/raid', newbie.token)).body as RaidResponse
    const afterCrashVet = (await server.call('GET', '/api/raid', vet.token)).body as RaidResponse
    expect(afterCrashVet.raid.defeated).toBe(true)
    expect(afterCrashNew.raid.defeated).toBe(true)
    expect(afterCrashVet.raid.claimable).toMatchObject({ defeated: true, coins: RAID_DEFEAT_COINS, shards: RAID_DEFEAT_SHARDS, title: 'vanguard' })
    expect(afterCrashNew.raid.claimable).toMatchObject({ defeated: true, coins: RAID_DEFEAT_COINS, shards: RAID_DEFEAT_SHARDS })

    const defeatClaimV = (await server.call('POST', '/api/raid/claim', vet.token)).body as RaidClaimResponse
    const defeatClaimN = (await server.call('POST', '/api/raid/claim', newbie.token)).body as RaidClaimResponse
    expect(defeatClaimV.reward!.coins).toBe(defeatClaimN.reward!.coins)
    expect(defeatClaimV.reward!.shards).toBe(defeatClaimN.reward!.shards)

    // Also test replaying `unclaimed` from a prior week after moving into a newer week.
    const week3Id = weekIdOf(clock + 7 * 86_400_000)
    const unrecordedWeek = '2026-04-06'
    await server.edit(bystander.id, (save) => {
      save.raid.weekId = week3Id
      save.raid.damage = 100
      save.raid.unclaimed = { weekId: unrecordedWeek, damage: RAID_HP_FLOOR }
    })
    clock += 7 * 86_400_000
    const replayUnclaimed = (await server.call('GET', '/api/raid', bystander.token)).body as RaidResponse
    expect(replayUnclaimed.raid.claimable).toMatchObject({
      weekId: unrecordedWeek,
      defeated: true,
      coins: RAID_DEFEAT_COINS,
      shards: RAID_DEFEAT_SHARDS,
    })

    // Old save without `raid` or with legacy `recent` upgrades cleanly.
    const rawOld = structuredClone((await server.store.get(bystander.id))!) as unknown as Record<string, unknown>
    delete rawOld.raid
    expect(upgradeSave(rawOld).raid).toMatchObject({
      weekId: '',
      damage: 0,
      attempts: 0,
      lastBattleId: '',
      claimedWeekId: '',
      unclaimed: null,
    })
  })
})
