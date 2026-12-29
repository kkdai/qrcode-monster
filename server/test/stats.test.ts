import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FieldValue, type Firestore } from '@google-cloud/firestore'
import { afterEach, describe, expect, it } from 'vitest'
import {
  dailyQuests,
  dayOf,
  familyGenome,
  statsOf,
  type BackupResponse,
  type BattleView,
  type CreatePlayerResponse,
  type PlayerSave,
  type PublicPlayer,
  type RestoreResponse,
} from '../../shared/src/index.ts'
import { formatStatsTable, loadRecentStats, retentionText } from '../../scripts/stats.ts'
import { startServer } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { publicPlayer } from '../src/game.ts'
import { DailyStatsTracker } from '../src/stats.ts'
import { FileStore } from '../src/store/file.ts'
import { FirestoreStore } from '../src/store/firestore.ts'
import { STAT_FIELDS, type Store } from '../src/store/types.ts'
import { Client, testServer } from './helpers.ts'

const DAY_MS = 86_400_000

let server: Awaited<ReturnType<typeof testServer>> | undefined
let tempDir: string | undefined
afterEach(async () => {
  await server?.stop()
  if (tempDir) await rm(tempDir, { recursive: true, force: true })
  server = undefined
  tempDir = undefined
})

describe('anonymous daily stats', () => {
  it('counts each player once per day even across parallel logins, and tracks next-day return', async () => {
    let clock = Date.UTC(2026, 4, 1, 4, 0, 0) // 2026-05-01 12:00 Taipei
    server = await testServer({ now: () => clock, statsFlushMs: 60_000 })

    // No public API exposes stats.
    expect((await server.call('GET', '/api/stats')).status).toBe(404)

    const p1 = await server.createPlayer('Mei', 'fire')
    const p2 = await server.createPlayer('Kai', 'water')
    // lastSeenDay is internal and never exposed to clients.
    expect(p1.player).not.toHaveProperty('lastSeenDay')
    expect((await server.call('GET', '/api/me', p1.token)).body.player).not.toHaveProperty('lastSeenDay')

    // Three concurrent WS logins for p1 on Day 1 must count activePlayers only once.
    const conns = await Promise.all([server.connect(p1.token), server.connect(p1.token), server.connect(p1.token)])
    // Wait until at least one receives ready and settles.
    await new Promise((done) => setTimeout(done, 100))
    for (const c of conns) c.close()

    // Another login later the same day still counts only once.
    const c1 = await server.connect(p1.token)
    const ready = await c1.next('ready')
    expect(ready.player).not.toHaveProperty('lastSeenDay')
    c1.close()

    await server.stats.flush()
    const day1 = dayOf(clock)
    expect(await server.store.getStats(day1)).toMatchObject({
      newPlayers: 2,
      activePlayers: 1,
      returnedNextDay: 0,
    })

    // Day 2: p1 returns (created yesterday -> returnedNextDay=1); second login does not double count.
    clock += DAY_MS
    const day2 = dayOf(clock)
    const c2a = await server.connect(p1.token)
    await c2a.next('ready')
    c2a.close()
    const c2b = await server.connect(p1.token)
    await c2b.next('ready')
    c2b.close()

    await server.stats.flush()
    expect(await server.store.getStats(day2)).toMatchObject({
      newPlayers: 0,
      activePlayers: 1,
      returnedNextDay: 1,
    })

    // Day 3: both p1 and p2 (who skipped Day 2) return -> activePlayers=2, returnedNextDay=0.
    clock += DAY_MS
    const day3 = dayOf(clock)
    const c3a = await server.connect(p1.token)
    await c3a.next('ready')
    const c3b = await server.connect(p2.token)
    await c3b.next('ready')
    await server.stats.flush()
    expect(await server.store.getStats(day3)).toMatchObject({
      newPlayers: 0,
      activePlayers: 2,
      returnedNextDay: 0,
    })
  })

  it('records battles, scans, catches, questsAllDone, pvpMatches and writes clean anonymous files on shutdown', async () => {
    let clock = Date.UTC(2026, 4, 10, 4, 0, 0)
    server = await testServer({ now: () => clock, statsFlushMs: 60_000, pvpTurnMs: 60_000, pvpDisconnectMs: 60_000 })
    const day = dayOf(clock)
    const p1 = await server.createPlayer('Lin', 'fire')
    const p2 = await server.createPlayer('Ren', 'wood')

    // Pre-complete 2 of 3 quests and leave a win quest 1 short so the next PvP win triggers questsAllDone.
    let winDay = clock
    for (let d = 0; d < 60; d++) {
      const candidate = clock + d * DAY_MS
      if (dailyQuests(p1.id, dayOf(candidate)).some((q) => q.kind === 'win')) {
        winDay = candidate
        break
      }
    }
    clock = winDay
    const activeDay = dayOf(clock)
    const defs = dailyQuests(p1.id, activeDay)
    const winIdx = defs.findIndex((q) => q.kind === 'win')

    await server.edit(p1.id, (save) => {
      save.items.capsule = 50
      const m = save.monsters[save.party[0]!]!
      m.level = 20
      m.hp = statsOf(m.genome, 20).hp
    })

    const c1 = await server.connect(p1.token)
    await c1.next('ready')
    const c2 = await server.connect(p2.token)
    await c2.next('ready')

    // 1) Scan and catch a wild QR monster: battles +1, scans +1, catches +1.
    const genome = familyGenome('wood', 4)
    c1.send({ type: 'battle.start', source: { type: 'scan', genome } })
    let view: BattleView = (await c1.next('battle.state')).view
    while (view.phase !== 'over') {
      c1.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action: { type: 'capsule' } })
      view = (await c1.next('battle.turn')).view
    }
    const catchEnd = await c1.next('battle.end')
    expect(catchEnd.result).toBe('caught')

    // 2) Set all quests except win (2/3) done, then win a PvP match -> questsAllDone +1, battles +1, pvpMatches +1.
    await server.edit(p1.id, (save) => {
      save.quests = {
        day: activeDay,
        progress: defs.map((def, i) => (i === winIdx ? def.target - 1 : def.target)),
      }
    })
    c1.send({ type: 'pvp.create' })
    const { code } = await c1.next('pvp.waiting')
    c2.send({ type: 'pvp.join', code: code! })
    await c1.next('battle.state')
    const v2 = (await c2.next('battle.state')).view
    c2.send({ type: 'battle.action', battleId: v2.battleId, turn: v2.turn, action: { type: 'forfeit' } })
    const pvpEnd = await c1.next('battle.end')
    await c2.next('battle.end')
    expect(pvpEnd.rewards.quests?.allDone).toBe(true)

    // Reserve fields backups & restores are accepted on Stats interface.
    server.stats.record({ backups: 1, restores: 2 }, clock)

    // Do NOT call flush manually: server shutdown must flush everything to disk.
    const dataDir = server.dataDir
    await server.shutdown()

    // Verify stats files live under stats/{day}.json, separate from player files, with no PII.
    const rootFiles = await readdir(dataDir)
    expect(rootFiles).toContain('stats')
    expect(rootFiles).not.toContain(`${activeDay}.json`)
    const rawText = await readFile(join(dataDir, 'stats', `${activeDay}.json`), 'utf8')
    expect(rawText).not.toContain(p1.id)
    expect(rawText).not.toContain(p2.id)
    expect(rawText).not.toContain('Lin')
    expect(rawText).not.toContain('Ren')
    expect(rawText).not.toContain(genome)
    expect(rawText).not.toContain('127.0.0.1')

    const parsed = JSON.parse(rawText) as Record<string, unknown>
    expect(Object.keys(parsed).sort()).toEqual([...STAT_FIELDS].sort())
    for (const value of Object.values(parsed)) expect(typeof value).toBe('number')
    expect(parsed).toEqual({
      newPlayers: activeDay === day ? 2 : 0,
      activePlayers: 2,
      returnedNextDay: activeDay === dayOf(Date.UTC(2026, 4, 10, 4, 0, 0) + DAY_MS) ? 2 : 0,
      battles: 2,
      scans: 1,
      firstScans: 1,
      catches: 1,
      firstCatches: 1,
      questsAllDone: 1,
      pvpMatches: 1,
      backups: 1,
      restores: 2,
    })
  })

  it('preserves pending counts across failed writes without losing or duplicating, and flushes on activity past interval', async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'qrm-stats-fail-'))
    const fileStore = new FileStore(tempDir)
    let failNext = true
    const flakyStore: Store = {
      create: (p) => fileStore.create(p),
      get: (id) => fileStore.get(id),
      update: (id, fn) => fileStore.update(id, fn),
      getStats: (day) => fileStore.getStats(day),
      putCard: (cardId, playerId) => fileStore.putCard(cardId, playerId),
      getCardOwner: (cardId) => fileStore.getCardOwner(cardId),
      deleteCard: (cardId) => fileStore.deleteCard(cardId),
      addReport: (report) => fileStore.addReport(report),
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
      applyRaidBatch: (w, m, e, n) => fileStore.applyRaidBatch(w, m, e, n),
      async addStats(day, delta) {
        if (failNext) {
          failNext = false
          throw new Error('disk full')
        }
        return fileStore.addStats(day, delta)
      },
    }

    let clock = Date.UTC(2026, 4, 1, 4, 0, 0)
    const day = dayOf(clock)
    const tracker = new DailyStatsTracker({ store: flakyStore, flushMs: 60_000, now: () => clock })

    tracker.record({ newPlayers: 2, battles: 3 }, clock)
    // First flush fails -> error swallowed (does not crash gameplay) and counts kept in memory.
    await tracker.flush()
    expect(await fileStore.getStats(day)).toBeNull()

    // More activity arrives > 60s later -> triggers activity-driven flush automatically without explicit flush().
    clock += 65_000
    tracker.record({ battles: 4, catches: 1 }, clock)
    await new Promise((done) => setTimeout(done, 50))
    expect(await fileStore.getStats(day)).toMatchObject({
      newPlayers: 2,
      battles: 7,
      catches: 1,
    })

    // Flushing again with nothing new does not duplicate anything.
    await tracker.flush()
    expect(await fileStore.getStats(day)).toMatchObject({
      newPlayers: 2,
      battles: 7,
      catches: 1,
    })
    await tracker.close()
  })

  it('does not double count activePlayers when store.update retries change twice', async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'qrm-stats-retry-'))
    const baseStore = new FileStore(tempDir)
    let retried = 0
    const retryingStore: Store = {
      create: (p) => baseStore.create(p),
      get: (id) => baseStore.get(id),
      update: (id, change) =>
        baseStore.update(id, (draft: PlayerSave) => {
          retried += 1
          change(structuredClone(draft))
          return change(draft)
        }),
      addStats: (day, delta) => baseStore.addStats(day, delta),
      getStats: (day) => baseStore.getStats(day),
      putCard: (cardId, playerId) => baseStore.putCard(cardId, playerId),
      getCardOwner: (cardId) => baseStore.getCardOwner(cardId),
      deleteCard: (cardId) => baseStore.deleteCard(cardId),
      addReport: (report) => baseStore.addReport(report),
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
    const clock = Date.UTC(2026, 4, 1, 4, 0, 0)
    const srv = await startServer(
      { ...loadConfig({}), port: 0, dataDir: tempDir, seed: 1, createPerHour: 1000, now: () => clock },
      retryingStore,
    )
    try {
      const res = await fetch(`http://localhost:${srv.port}/api/players`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Mei', starter: 'fire' }),
      })
      const { token } = (await res.json()) as CreatePlayerResponse
      const client = await Client.open(`ws://localhost:${srv.port}/ws`)
      client.send({ type: 'auth', token })
      await client.next('ready')
      client.close()
      expect(retried).toBeGreaterThanOrEqual(1)
    } finally {
      await srv.close()
    }
    expect(await baseStore.getStats(dayOf(clock))).toMatchObject({ newPlayers: 1, activePlayers: 1 })
  })

  it('writes Firestore stats with FieldValue.increment and merge:true on stats/{day}', async () => {
    const writes: Array<{ collection: string; id: string; data: unknown; options: unknown }> = []
    const stored = new Map<string, Record<string, unknown>>()
    const fake = {
      collection: (collection: string) => ({
        doc: (id: string) => ({
          set: async (data: unknown, options: unknown) => {
            writes.push({ collection, id, data, options })
            stored.set(`${collection}/${id}`, { newPlayers: 3, battles: 5 })
          },
          get: async () => ({ data: () => stored.get(`${collection}/${id}`) }),
        }),
      }),
    }
    const store = new FirestoreStore(fake as unknown as Firestore)
    await store.addStats('2026-05-01', { newPlayers: 3, battles: 5 })
    expect(writes).toHaveLength(1)
    expect(writes[0]).toEqual({
      collection: 'stats',
      id: '2026-05-01',
      data: { newPlayers: FieldValue.increment(3), battles: FieldValue.increment(5) },
      options: { merge: true },
    })
    expect(await store.getStats('2026-05-01')).toMatchObject({ newPlayers: 3, battles: 5, backups: 0, restores: 0 })
  })

  it('formats the 14-day stats table and handles zero denominators safely', async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'qrm-stats-table-'))
    const store = new FileStore(tempDir)
    const now = Date.UTC(2026, 4, 14, 4, 0, 0) // 2026-05-14
    await store.addStats('2026-05-12', { newPlayers: 4, activePlayers: 4, battles: 10 })
    await store.addStats('2026-05-13', { newPlayers: 0, activePlayers: 2, returnedNextDay: 2, battles: 6 })
    await store.addStats('2026-05-14', { newPlayers: 1, activePlayers: 1, returnedNextDay: 0, battles: 2 })

    const rows = await loadRecentStats(store, now, 14)
    expect(rows).toHaveLength(14)
    expect(rows.at(-2)).toMatchObject({ day: '2026-05-13', prevNewPlayers: 4 })
    expect(retentionText(2, 4)).toBe('50.0%')
    expect(retentionText(0, 0)).toBe('-')

    const table = formatStatsTable(rows)
    expect(table).toContain('1Scn')
    expect(table).toContain('1Cat')
    expect(table).toContain('2026-05-13')
    expect(table).toContain('50.0%')
    expect(table).toContain('2026-05-14')
    expect(table).toContain('Total')
  })

  it('still lets a player sign in when markSeen store.update fails', async () => {
    let failUpdates = true
    const wrap = (inner: Store): Store => ({
      create: (p) => inner.create(p),
      get: (id) => inner.get(id),
      addStats: (day, delta) => inner.addStats(day, delta),
      getStats: (day) => inner.getStats(day),
      putCard: (cardId, playerId) => inner.putCard(cardId, playerId),
      getCardOwner: (cardId) => inner.getCardOwner(cardId),
      deleteCard: (cardId) => inner.deleteCard(cardId),
      addReport: (report) => inner.addReport(report),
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
      async update(id, change) {
        if (failUpdates) throw new Error('firestore unavailable')
        return inner.update(id, change)
      },
    })
    server = await testServer({}, wrap)
    const { token, player } = await server.createPlayer('Mei', 'fire')
    const client = await server.connect(token)
    const ready = await client.next('ready')
    expect(ready.player).toEqual(player)
    failUpdates = false
    client.close()
  })

  it('keeps restore token protection when a restore races with markSeen in hub.attach', async () => {
    let pauseFirstUpdate = true
    let hitUpdate!: () => void
    let releaseUpdate!: () => void
    const paused = new Promise<void>((done) => (hitUpdate = done))
    const released = new Promise<void>((done) => (releaseUpdate = done))
    const wrap = (inner: Store): Store => ({
      create: (p) => inner.create(p),
      get: (id) => inner.get(id),
      addStats: (day, delta) => inner.addStats(day, delta),
      getStats: (day) => inner.getStats(day),
      putCard: (cardId, playerId) => inner.putCard(cardId, playerId),
      getCardOwner: (cardId) => inner.getCardOwner(cardId),
      deleteCard: (cardId) => inner.deleteCard(cardId),
      addReport: (report) => inner.addReport(report),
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
      async update(id, change) {
        if (pauseFirstUpdate) {
          pauseFirstUpdate = false
          hitUpdate()
          await released
        }
        return inner.update(id, change)
      },
    })
    server = await testServer({}, wrap)
    const { token: oldToken } = await server.createPlayer('Mina', 'water')
    pauseFirstUpdate = false
    const { card } = (await server.call('POST', '/api/backup', oldToken)).body as BackupResponse
    pauseFirstUpdate = true

    const oldWs = await server.connect(oldToken)
    const oldClosed = oldWs.closeCode
    await paused

    const { token: newToken } = (
      await server.call('POST', '/api/restore', undefined, { card, secret: randomBytes(32).toString('base64url') })
    ).body as RestoreResponse
    const newWs = await server.connect(newToken)
    await newWs.next('ready')

    releaseUpdate()
    expect(await oldClosed).toBe(4000)
    expect(oldWs.log.some((m) => m.type === 'ready')).toBe(false)
    newWs.send({ type: 'pvp.create' })
    expect((await newWs.next('pvp.waiting')).code).toMatch(/^[A-Z0-9]{5}$/)
  })

  it('counts backups and restores only when the token actually rotates, and omits all internal fields from publicPlayer', async () => {
    const clock = Date.UTC(2026, 4, 20, 4, 0, 0)
    server = await testServer({ now: () => clock, statsFlushMs: 60_000 })
    const { id, token, player: created } = await server.createPlayer('Sora', 'wood')

    const checkNoPrivateFields = (p: PublicPlayer) => {
      expect(p).not.toHaveProperty('tokenHash')
      expect(p).not.toHaveProperty('backupHash')
      expect(p).not.toHaveProperty('lastSeenDay')
    }
    checkNoPrivateFields(created)

    const ws1 = await server.connect(token)
    checkNoPrivateFields((await ws1.next('ready')).player)

    // Create a backup: backups +1, raw save now has tokenHash, backupHash, and lastSeenDay.
    const backup = await server.call('POST', '/api/backup', token)
    expect(backup.status).toBe(200)
    const { card, player: backed } = backup.body as BackupResponse
    expect(backed.hasBackup).toBe(true)
    checkNoPrivateFields(backed)

    const raw = (await server.store.get(id))!
    expect(raw.tokenHash).toBeTruthy()
    expect(raw.backupHash).toBeTruthy()
    expect(raw.lastSeenDay).toBe(dayOf(clock))
    const sanitized = publicPlayer(raw)
    expect(sanitized.hasBackup).toBe(true)
    checkNoPrivateFields(sanitized)
    checkNoPrivateFields((await server.call('GET', '/api/me', token)).body.player)

    // Invalid restore does not increment restores.
    const bad = await server.call('POST', '/api/restore', undefined, {
      card: `${id}.${randomBytes(32).toString('base64url')}`,
      secret: randomBytes(32).toString('base64url'),
    })
    expect(bad.status).toBe(400)

    // First valid restore rotates token: restores +1.
    const secret = randomBytes(32).toString('base64url')
    const first = await server.call('POST', '/api/restore', undefined, { card, secret })
    expect(first.status).toBe(200)
    checkNoPrivateFields((first.body as RestoreResponse).player)

    // Idempotent retry with the same secret succeeds but does NOT double-count restores.
    const retry = await server.call('POST', '/api/restore', undefined, { card, secret })
    expect(retry.status).toBe(200)

    await server.stats.flush()
    expect(await server.store.getStats(dayOf(clock))).toMatchObject({
      newPlayers: 1,
      activePlayers: 1,
      backups: 1,
      restores: 1,
    })
  })
})
