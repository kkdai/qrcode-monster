import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  DAILY_NEW_SCANS,
  FIRST_CATCH_MAX_LEVEL,
  MAX_MONSTERS,
  createBattle,
  dailyQuests,
  dayOf,
  familyGenome,
  hasCaught,
  resolve,
  statsOf,
  type BattleView,
  type CreatePlayerResponse,
  type GameEvent,
  type PlayerSave,
} from '../../shared/src/index.ts'
import { startServer } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { planEncounter } from '../src/encounters.ts'
import { generateEventKey, parseSigningKey, signEventToken } from '../src/events.ts'
import { newPlayer } from '../src/game.ts'
import { FileStore } from '../src/store/file.ts'
import type { Store } from '../src/store/types.ts'
import { Client, testServer } from './helpers.ts'

const LEGENDARY = 'ff'.repeat(32)
const GENOME_A = familyGenome('water', 2)
const GENOME_B = familyGenome('wood', 3)
const ALWAYS_FAIL_RNG = () => 0.9999

let server: Awaited<ReturnType<typeof testServer>> | undefined
let tempDir: string | undefined

afterEach(async () => {
  await server?.stop()
  if (tempDir) await rm(tempDir, { recursive: true, force: true })
  server = undefined
  tempDir = undefined
})

describe('first-catch encounter rules', () => {
  it('guarantees capture with a failing rng on scan, town grass, and region grass, then restores normal odds after first catch', () => {
    const now = Date.UTC(2026, 4, 1, 4, 0, 0)
    const player = newPlayer({ id: 'a'.repeat(32), tokenHash: 'hash', name: 'Mei', starter: 'fire', monsterId: 'm0', now })
    expect(hasCaught(player)).toBe(false)

    // 1. Scan encounter sets sureCapture and catches even when rng() always returns 0.9999.
    const scanEnc = planEncounter(player, { type: 'scan', genome: LEGENDARY }, now, () => 0.5)
    expect(scanEnc.sureCapture).toBe(true)
    const scanState = createBattle({
      kind: 'wild',
      captureBlock: scanEnc.captureBlock,
      sureCapture: scanEnc.sureCapture,
      teams: [
        { name: player.name, members: [{ id: 'p0', genome: player.monsters[player.party[0]!]!.genome, level: 5 }], items: { capsule: 1 } },
        scanEnc.foe,
      ],
    })
    const caughtStep = resolve(scanState, [{ type: 'capsule' }, { type: 'move', move: 'tackle' }], ALWAYS_FAIL_RNG)
    expect(caughtStep.state.phase).toEqual({ type: 'over', winner: 0, reason: 'caught' })

    // 2. Town grass and region grass also set sureCapture before first catch.
    const townGrass = planEncounter(player, { type: 'grass' }, now, () => 0.5)
    expect(townGrass.sureCapture).toBe(true)

    player.trainersBeaten.push('rookie')
    const regionGrass = planEncounter(player, { type: 'grass', region: 'market' }, now, () => 0.5)
    expect(regionGrass.sureCapture).toBe(true)

    // 3. Trainers never get sureCapture.
    const trainerEnc = planEncounter(player, { type: 'trainer', id: 'rookie' }, now, () => 0.5)
    expect(trainerEnc.sureCapture).toBeUndefined()

    // 4. Once the player has caught a monster, sureCapture disappears and failing rng misses again.
    player.monsters.second = { id: 'second', genome: GENOME_A, level: 5, exp: 0, hp: 20, caughtAt: now }
    expect(hasCaught(player)).toBe(true)
    const afterScan = planEncounter(player, { type: 'scan', genome: LEGENDARY }, now, () => 0.5)
    expect(afterScan.sureCapture).toBeUndefined()
    const afterGrass = planEncounter(player, { type: 'grass' }, now, () => 0.5)
    expect(afterGrass.sureCapture).toBeUndefined()

    const normalState = createBattle({
      kind: 'wild',
      captureBlock: afterScan.captureBlock,
      sureCapture: afterScan.sureCapture,
      teams: [
        { name: player.name, members: [{ id: 'p0', genome: player.monsters[player.party[0]!]!.genome, level: 5 }], items: { capsule: 1 } },
        afterScan.foe,
      ],
    })
    const missedStep = resolve(normalState, [{ type: 'capsule' }, { type: 'move', move: 'tackle' }], ALWAYS_FAIL_RNG)
    expect(missedStep.state.phase.type).not.toBe('over')
  })

  it('never grants sureCapture when storage is full or QR is already caught', () => {
    const now = Date.UTC(2026, 4, 1, 4, 0, 0)
    const full = newPlayer({ id: 'b'.repeat(32), tokenHash: 'hash', name: 'Full', starter: 'fire', monsterId: 'm0', now })
    const first = full.monsters[full.party[0]!]!
    for (let i = 1; i < MAX_MONSTERS; i++) full.monsters[`m${i}`] = { ...first, id: `m${i}` }
    const fullScan = planEncounter(full, { type: 'scan', genome: LEGENDARY }, now, () => 0.5)
    expect(fullScan.captureBlock).toBe('storage_full')
    expect(fullScan.sureCapture).toBeUndefined()
    const fullGrass = planEncounter(full, { type: 'grass' }, now, () => 0.5)
    expect(fullGrass.captureBlock).toBe('storage_full')
    expect(fullGrass.sureCapture).toBeUndefined()

    const already = newPlayer({ id: 'c'.repeat(32), tokenHash: 'hash', name: 'Done', starter: 'fire', monsterId: 'm0', now })
    already.scans[LEGENDARY] = { caught: true, lastDay: '2000-01-01' }
    const knownEnc = planEncounter(already, { type: 'scan', genome: LEGENDARY }, now, () => 0.5)
    expect(knownEnc.captureBlock).toBe('already_caught')
    expect(knownEnc.sureCapture).toBeUndefined()
  })

  it('waives scan cooldown below FIRST_CATCH_MAX_LEVEL without double-counting daily scans or quests, and restores cooldown at Lv.10 or after first catch', async () => {
    let clock = Date.UTC(2026, 4, 1, 4, 0, 0)
    server = await testServer({ now: () => clock })
    const me = await server.createPlayer('Newbie', 'fire')

    // Pick a day where the scan daily quest is active so we can verify rescanning does not double-count it.
    let scanQuestIdx = -1
    for (let d = 0; d < 60; d++) {
      const candidate = clock + d * 86_400_000
      const idx = dailyQuests(me.id, dayOf(candidate)).findIndex((q) => q.kind === 'scan')
      if (idx >= 0) {
        clock = candidate
        scanQuestIdx = idx
        break
      }
    }
    expect(scanQuestIdx).toBeGreaterThanOrEqual(0)

    const client = await server.connect(me.token)
    await client.next('ready')

    // 1. First scan of GENOME_A: run without catching -> daily.scans becomes 1, quest progress becomes 1.
    client.send({ type: 'battle.start', source: { type: 'scan', genome: GENOME_A } })
    let view: BattleView = (await client.next('battle.state')).view
    expect(view.sureCapture).toBe(true)
    client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'run' } })
    const run1 = await client.next('battle.end')
    expect(run1.player.daily.scans).toBe(1)
    expect(run1.player.quests.progress[scanQuestIdx]).toBe(1)

    // 2. Rescan the SAME QR immediately while still !hasCaught and Lv.5 (< 10) -> allowed!
    client.send({ type: 'battle.start', source: { type: 'scan', genome: GENOME_A } })
    view = (await client.next('battle.state')).view
    expect(view.sureCapture).toBe(true)
    client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'run' } })
    const run2 = await client.next('battle.end')
    // Rescanning must not double-count daily.scans or the scan daily quest.
    expect(run2.player.daily.scans).toBe(1)
    expect(run2.player.quests.progress[scanQuestIdx]).toBe(1)

    // 3. Daily 30 new QR limit still applies.
    await server.edit(me.id, (save) => {
      save.daily = { day: dayOf(clock), scans: DAILY_NEW_SCANS, pvp: 0 }
    })
    client.send({ type: 'battle.start', source: { type: 'scan', genome: GENOME_B } })
    expect((await client.next('error')).code).toBe('scan_limit')

    // 4. At level FIRST_CATCH_MAX_LEVEL (10), scan cooldown is restored even before catching anything.
    await server.edit(me.id, (save) => {
      save.daily.scans = 1
      const lead = save.monsters[save.party[0]!]!
      lead.level = FIRST_CATCH_MAX_LEVEL
      lead.hp = statsOf(lead.genome, FIRST_CATCH_MAX_LEVEL).hp
    })
    client.send({ type: 'battle.start', source: { type: 'scan', genome: GENOME_A } })
    expect((await client.next('error')).code).toBe('scan_cooldown')

    // 5. Drop back to Lv.9, catch GENOME_A, then verify cooldown is restored right after catching.
    await server.edit(me.id, (save) => {
      const lead = save.monsters[save.party[0]!]!
      lead.level = FIRST_CATCH_MAX_LEVEL - 1
      lead.hp = statsOf(lead.genome, FIRST_CATCH_MAX_LEVEL - 1).hp
    })
    client.send({ type: 'battle.start', source: { type: 'scan', genome: GENOME_A } })
    view = (await client.next('battle.state')).view
    client.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'capsule' } })
    const caught = await client.next('battle.end')
    expect(caught.result).toBe('caught')

    client.send({ type: 'battle.start', source: { type: 'scan', genome: GENOME_A } })
    expect((await client.next('error')).code).toBe('scan_cooldown')
  })

  it('lends a capsule when out of all frames and settles counts cleanly; uses capsulePlus without lending when only capsulePlus is owned', async () => {
    server = await testServer()

    // Case A: 0 capsules and 0 capsulePlus -> server lends 1 capsule.
    const empty = await server.createPlayer('Empty', 'water')
    await server.edit(empty.id, (save) => {
      save.items.capsule = 0
      save.items.capsulePlus = 0
    })
    const c1 = await server.connect(empty.token)
    await c1.next('ready')

    // Running without throwing returns the lent capsule (stays 0, never becomes 1).
    c1.send({ type: 'battle.start', source: { type: 'scan', genome: LEGENDARY } })
    let v1 = (await c1.next('battle.state')).view
    expect(v1.sureCapture).toBe(true)
    expect(v1.you.items.capsule).toBe(1)
    c1.send({ type: 'battle.action', battleId: v1.battleId, turn: v1.turn, action: { type: 'run' } })
    const ran = await c1.next('battle.end')
    expect(ran.player.items.capsule).toBe(0)

    // Rescanning and throwing the lent capsule catches and leaves 0 (never negative).
    c1.send({ type: 'battle.start', source: { type: 'scan', genome: LEGENDARY } })
    v1 = (await c1.next('battle.state')).view
    expect(v1.you.items.capsule).toBe(1)
    c1.send({ type: 'battle.action', battleId: v1.battleId, turn: v1.turn, action: { type: 'capsule' } })
    const caught1 = await c1.next('battle.end')
    expect(caught1.result).toBe('caught')
    expect(caught1.player.items.capsule).toBe(0)

    // Case B: 0 capsules and 1 capsulePlus -> does NOT lend a regular capsule; throws capsulePlus and catches.
    const plusOnly = await server.createPlayer('PlusOnly', 'wood')
    await server.edit(plusOnly.id, (save) => {
      save.items.capsule = 0
      save.items.capsulePlus = 1
    })
    const c2 = await server.connect(plusOnly.token)
    await c2.next('ready')
    c2.send({ type: 'battle.start', source: { type: 'scan', genome: LEGENDARY } })
    const v2 = (await c2.next('battle.state')).view
    expect(v2.sureCapture).toBe(true)
    expect(v2.you.items.capsule).toBe(0)
    expect(v2.you.items.capsulePlus).toBe(1)
    c2.send({ type: 'battle.action', battleId: v2.battleId, turn: v2.turn, action: { type: 'capsulePlus' } })
    const caught2 = await c2.next('battle.end')
    expect(caught2.result).toBe('caught')
    expect(caught2.player.items.capsule).toBe(0)
    expect(caught2.player.items.capsulePlus).toBe(0)
  })
})

describe('firstScans and firstCatches stats', () => {
  it('records firstScans and firstCatches once per player, counts event first catches, defaults legacy stats to 0, and stays idempotent on store.update retries', async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'qrm-first-stats-'))
    const baseStore = new FileStore(tempDir)

    // Legacy stats file missing firstScans and firstCatches must read them as 0.
    const legacyDay = '2026-04-30'
    await mkdir(join(tempDir, 'stats'), { recursive: true })
    await writeFile(
      join(tempDir, 'stats', `${legacyDay}.json`),
      JSON.stringify({ newPlayers: 5, activePlayers: 4, returnedNextDay: 1, battles: 10, scans: 6, catches: 2, questsAllDone: 0, pvpMatches: 0, backups: 0, restores: 0 }),
    )
    expect(await baseStore.getStats(legacyDay)).toMatchObject({ scans: 6, catches: 2, firstScans: 0, firstCatches: 0 })

    // Wrap store.update to simulate Firestore transaction retries (calling change twice on every update).
    let updateCalls = 0
    const retryingStore: Store = {
      create: (p) => baseStore.create(p),
      get: (id) => baseStore.get(id),
      update: (id, change) =>
        baseStore.update(id, (draft: PlayerSave) => {
          updateCalls += 1
          change(structuredClone(draft))
          return change(draft)
        }),
      addStats: (d, delta) => baseStore.addStats(d, delta),
      getStats: (d) => baseStore.getStats(d),
      putCard: (c, p) => baseStore.putCard(c, p),
      getCardOwner: (c) => baseStore.getCardOwner(c),
      deleteCard: (c) => baseStore.deleteCard(c),
      addReport: (r) => baseStore.addReport(r),
      listReports: () => baseStore.listReports(),
      getEvent: (id) => baseStore.getEvent(id),
      putEvent: (e) => baseStore.putEvent(e),
      listEvents: () => baseStore.listEvents(),
      addEventStats: (id, d) => baseStore.addEventStats(id, d),
      getEventStats: (id) => baseStore.getEventStats(id),
      getRoute: (id) => baseStore.getRoute(id),
      putRoute: (r) => baseStore.putRoute(r),
      listRoutes: () => baseStore.listRoutes(),
      addRouteStats: (id, d) => baseStore.addRouteStats(id, d),
      getRouteStats: (id) => baseStore.getRouteStats(id),
      getRaid: (w) => baseStore.getRaid(w),
      applyRaidBatch: (w, m, e, n) => baseStore.applyRaidBatch(w, m, e, n),
    }

    // Set up an official event so we can also test event first-catch counting.
    const key = generateEventKey(1)
    const signing = parseSigningKey(key.privateKey)
    const clock = Date.UTC(2026, 5, 1, 4, 0, 0)
    const event: GameEvent = {
      eventId: '00112233445566bb',
      name: { 'zh-TW': '試玩活動', en: 'Test Event', ja: 'テストイベント' },
      startsAt: clock - 3_600_000,
      endsAt: clock + 3_600_000,
      limit: 2,
      spawns: [{ element: 'fire', family: 16, weight: 1 }],
      level: 5,
      disabled: false,
      rotating: false,
      createdAt: clock,
    }
    await baseStore.putEvent(event)

    const srv = await startServer(
      {
        ...loadConfig({}),
        port: 0,
        dataDir: tempDir,
        seed: 7,
        createPerHour: 1000,
        now: () => clock,
        eventPublicKeys: key.publicKey,
      },
      retryingStore,
    )

    try {
      const createPlayer = async (name: string) => {
        const res = await fetch(`http://localhost:${srv.port}/api/players`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name, starter: 'fire' }),
        })
        return (await res.json()) as CreatePlayerResponse
      }

      // Player 1: first scan runs away (firstScans=1, firstCatches=0), second scan catches (firstScans still 1, firstCatches=1), third catch doesn't increment firstCatches.
      const p1 = await createPlayer('Scanner')
      const c1 = await Client.open(`ws://localhost:${srv.port}/ws`)
      c1.send({ type: 'auth', token: p1.token })
      await c1.next('ready')

      c1.send({ type: 'battle.start', source: { type: 'scan', genome: GENOME_A } })
      let v = (await c1.next('battle.state')).view
      c1.send({ type: 'battle.action', battleId: v.battleId, turn: v.turn, action: { type: 'run' } })
      await c1.next('battle.end')

      c1.send({ type: 'battle.start', source: { type: 'scan', genome: GENOME_A } })
      v = (await c1.next('battle.state')).view
      c1.send({ type: 'battle.action', battleId: v.battleId, turn: v.turn, action: { type: 'capsule' } })
      expect((await c1.next('battle.end')).result).toBe('caught')

      // Catch a second monster via grass (not firstCatch).
      await baseStore.update(p1.player.id, (draft) => {
        draft.items.capsule = 50
      })
      c1.send({ type: 'battle.start', source: { type: 'grass' } })
      v = (await c1.next('battle.state')).view
      while (v.phase !== 'over') {
        c1.send({ type: 'battle.action', battleId: v.battleId, turn: v.turn, action: { type: 'capsule' } })
        v = (await c1.next('battle.turn')).view
      }
      expect((await c1.next('battle.end')).result).toBe('caught')
      c1.close()

      // Player 2: catches their very first monster in an event battle -> firstCatches +1, firstScans +0.
      const p2 = await createPlayer('Eventer')
      await baseStore.update(p2.player.id, (draft) => {
        draft.items.capsule = 50
      })
      const token = signEventToken(signing, event.eventId)
      const peekRes = await fetch(`http://localhost:${srv.port}/api/event/peek`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${p2.token}` },
        body: JSON.stringify({ token }),
      })
      const { pass } = (await peekRes.json()) as { pass: string }
      const c2 = await Client.open(`ws://localhost:${srv.port}/ws`)
      c2.send({ type: 'auth', token: p2.token })
      await c2.next('ready')
      c2.send({ type: 'battle.start', source: { type: 'event', pass } })
      let evView = (await c2.next('battle.state')).view
      // Event battles do not get first-catch sureCapture.
      expect(evView.sureCapture).toBeUndefined()
      while (evView.phase !== 'over') {
        c2.send({ type: 'battle.action', battleId: evView.battleId, turn: evView.turn, action: { type: 'capsule' } })
        evView = (await c2.next('battle.turn')).view
      }
      expect((await c2.next('battle.end')).result).toBe('caught')
      c2.close()

      expect(updateCalls).toBeGreaterThanOrEqual(4)
    } finally {
      await srv.close()
    }

    expect(await baseStore.getStats(dayOf(clock))).toMatchObject({
      scans: 2,
      firstScans: 1,
      catches: 3,
      firstCatches: 2,
    })
  })
})
