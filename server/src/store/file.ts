import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { EVENT_ID_PATTERN, emptyEventStats, isCardId, upgradeSave, type EventStats, type GameEvent, type GameRoute, type PlayerSave, type RaidDamageEntry, type RaidWeekRecord } from '@qrm/shared'
import { GameError } from '../errors.ts'
import {
  STAT_FIELDS,
  emptyRaidRecord,
  emptyStats,
  isPlayerId,
  isStatsDay,
  mergeRaidEntries,
  normalizeRaidRecord,
  normalizeStats,
  serializeRaidRecord,
  type AdminLogEntry,
  type AdminLogStore,
  type CardReport,
  type DailyStats,
  type StatsDelta,
  type Store,
} from './types.ts'

type DataFolder = 'events' | 'event-stats' | 'routes' | 'route-stats'

export class FileStore implements Store, AdminLogStore {
  private readonly dir: string
  private readonly queues = new Map<string, Promise<unknown>>()

  constructor(dir: string) {
    this.dir = dir
  }

  private path(id: string) {
    if (!isPlayerId(id)) throw new GameError('not_found')
    return join(this.dir, `${id}.json`)
  }

  private statsDir() {
    return join(this.dir, 'stats')
  }

  private statsPath(day: string) {
    if (!isStatsDay(day)) throw new GameError('bad_request')
    return join(this.statsDir(), `${day}.json`)
  }

  private cardsDir() {
    return join(this.dir, 'cards')
  }

  private cardPath(cardId: string) {
    if (!isCardId(cardId)) throw new GameError('bad_request')
    return join(this.cardsDir(), `${cardId}.json`)
  }

  private reportsDir() {
    return join(this.dir, 'reports')
  }

  private raidsDir() {
    return join(this.dir, 'raids')
  }

  private raidPath(weekId: string) {
    if (!isStatsDay(weekId)) throw new GameError('bad_request')
    return join(this.raidsDir(), `${weekId}.json`)
  }

  private enqueue<T>(key: string, run: () => Promise<T>): Promise<T> {
    const next = (this.queues.get(key) ?? Promise.resolve()).then(run, run)
    this.queues.set(key, next)
    const forget = () => {
      if (this.queues.get(key) === next) this.queues.delete(key)
    }
    next.then(forget, forget)
    return next
  }

  private async write(player: PlayerSave) {
    await mkdir(this.dir, { recursive: true })
    const temp = `${this.path(player.id)}.${randomUUID()}.tmp`
    await writeFile(temp, JSON.stringify(player))
    await rename(temp, this.path(player.id))
  }

  async create(player: PlayerSave) {
    await this.write(player)
  }

  async get(id: string): Promise<PlayerSave | null> {
    if (!isPlayerId(id)) return null
    try {
      return upgradeSave(JSON.parse(await readFile(this.path(id), 'utf8')))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
  }

  update<T>(id: string, change: (draft: PlayerSave) => T): Promise<T> {
    return this.enqueue(id, async () => {
      const draft = await this.get(id)
      if (!draft) throw new GameError('not_found')
      const result = change(draft)
      await this.write(draft)
      return result
    })
  }

  async getStats(day: string): Promise<DailyStats | null> {
    if (!isStatsDay(day)) return null
    try {
      return normalizeStats(JSON.parse(await readFile(this.statsPath(day), 'utf8')) as Record<string, unknown>)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
  }

  addStats(day: string, delta: StatsDelta): Promise<void> {
    const file = this.statsPath(day)
    return this.enqueue(`stats:${day}`, async () => {
      const current = (await this.getStats(day)) ?? emptyStats()
      let changed = false
      for (const field of STAT_FIELDS) {
        const value = delta[field]
        if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
          current[field] += Math.floor(value)
          changed = true
        }
      }
      if (!changed) return
      await mkdir(this.statsDir(), { recursive: true })
      const temp = `${file}.${randomUUID()}.tmp`
      await writeFile(temp, JSON.stringify(current))
      await rename(temp, file)
    })
  }

  async putCard(cardId: string, playerId: string): Promise<void> {
    if (!isPlayerId(playerId)) throw new GameError('bad_request')
    const file = this.cardPath(cardId)
    await mkdir(this.cardsDir(), { recursive: true })
    const temp = `${file}.${randomUUID()}.tmp`
    await writeFile(temp, JSON.stringify({ playerId }))
    await rename(temp, file)
  }

  async getCardOwner(cardId: string): Promise<string | null> {
    if (!isCardId(cardId)) return null
    try {
      const parsed = JSON.parse(await readFile(this.cardPath(cardId), 'utf8')) as { playerId?: unknown }
      return typeof parsed.playerId === 'string' && isPlayerId(parsed.playerId) ? parsed.playerId : null
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
  }

  async deleteCard(cardId: string): Promise<void> {
    if (!isCardId(cardId)) return
    try {
      await unlink(this.cardPath(cardId))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }

  async addReport(report: CardReport): Promise<void> {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(report.id)) throw new GameError('bad_request')
    await mkdir(this.reportsDir(), { recursive: true })
    const file = join(this.reportsDir(), `${report.id}.json`)
    const temp = `${file}.${randomUUID()}.tmp`
    await writeFile(temp, JSON.stringify(report))
    await rename(temp, file)
  }

  async listReports(): Promise<CardReport[]> {
    let entries: string[]
    try {
      entries = await readdir(this.reportsDir())
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw error
    }
    const reports: CardReport[] = []
    for (const name of entries) {
      if (!name.endsWith('.json')) continue
      try {
        reports.push(JSON.parse(await readFile(join(this.reportsDir(), name), 'utf8')) as CardReport)
      } catch {
        // Skip unreadable or partial files.
      }
    }
    return reports
  }

  async addAdminLog(entry: AdminLogEntry): Promise<void> {
    const dir = join(this.dir, 'admin-log')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, `${String(entry.time).padStart(15, '0')}-${randomUUID()}.json`), JSON.stringify(entry), { flag: 'wx' })
  }

  async listAdminLog(limit: number): Promise<AdminLogEntry[]> {
    const dir = join(this.dir, 'admin-log')
    let names: string[]
    try {
      names = await readdir(dir)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw error
    }
    const newest = names.filter((name) => name.endsWith('.json')).sort().reverse().slice(0, limit)
    return Promise.all(newest.map(async (name) => JSON.parse(await readFile(join(dir, name), 'utf8')) as AdminLogEntry))
  }

  private eventPath(folder: DataFolder, eventId: string) {
    if (!EVENT_ID_PATTERN.test(eventId)) throw new GameError('bad_request')
    return join(this.dir, folder, `${eventId}.json`)
  }

  private async readEventFile<T>(folder: DataFolder, eventId: string): Promise<T | null> {
    try {
      return JSON.parse(await readFile(this.eventPath(folder, eventId), 'utf8')) as T
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
  }

  private async writeEventFile(folder: DataFolder, eventId: string, value: object) {
    const file = this.eventPath(folder, eventId)
    await mkdir(join(this.dir, folder), { recursive: true })
    const temp = `${file}.${randomUUID()}.tmp`
    await writeFile(temp, JSON.stringify(value))
    await rename(temp, file)
  }

  async getEvent(eventId: string): Promise<GameEvent | null> {
    return EVENT_ID_PATTERN.test(eventId) ? this.readEventFile('events', eventId) : null
  }

  putEvent(event: GameEvent): Promise<void> {
    return this.writeEventFile('events', event.eventId, event)
  }

  private async listDataFiles<T>(folder: DataFolder): Promise<T[]> {
    let names: string[]
    try {
      names = await readdir(join(this.dir, folder))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw error
    }
    const found = await Promise.all(names.filter((name) => name.endsWith('.json')).map((name) => this.readEventFile<T>(folder, name.slice(0, -5))))
    return found.filter((entry) => entry !== null)
  }

  listEvents(): Promise<GameEvent[]> {
    return this.listDataFiles('events')
  }

  async getRoute(routeId: string): Promise<GameRoute | null> {
    return EVENT_ID_PATTERN.test(routeId) ? this.readEventFile('routes', routeId) : null
  }

  putRoute(route: GameRoute): Promise<void> {
    return this.writeEventFile('routes', route.routeId, route)
  }

  listRoutes(): Promise<GameRoute[]> {
    return this.listDataFiles('routes')
  }

  addRouteStats(routeId: string, delta: Record<string, number>): Promise<void> {
    return this.enqueue(`route:${routeId}`, async () => {
      const current = await this.getRouteStats(routeId)
      for (const [field, value] of Object.entries(delta)) current[field] = (current[field] ?? 0) + value
      await this.writeEventFile('route-stats', routeId, current)
    })
  }

  async getRouteStats(routeId: string): Promise<Record<string, number>> {
    return (await this.readEventFile<Record<string, number>>('route-stats', routeId)) ?? {}
  }

  addEventStats(eventId: string, delta: Partial<EventStats>): Promise<void> {
    return this.enqueue(`event:${eventId}`, async () => {
      const current = await this.getEventStats(eventId)
      for (const [field, value] of Object.entries(delta)) current[field as keyof EventStats] += value
      await this.writeEventFile('event-stats', eventId, current)
    })
  }

  async getEventStats(eventId: string): Promise<EventStats> {
    return { ...emptyEventStats(), ...(await this.readEventFile<Partial<EventStats>>('event-stats', eventId)) }
  }

  async getRaid(weekId: string): Promise<RaidWeekRecord | null> {
    if (!isStatsDay(weekId)) return null
    try {
      const raw = JSON.parse(await readFile(this.raidPath(weekId), 'utf8')) as Record<string, unknown>
      return normalizeRaidRecord(weekId, raw, 0)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
  }

  applyRaidBatch(weekId: string, maxHp: number, entries: readonly RaidDamageEntry[], now: number): Promise<RaidWeekRecord> {
    const file = this.raidPath(weekId)
    return this.enqueue(`raid:${weekId}`, async () => {
      const current = (await this.getRaid(weekId)) ?? emptyRaidRecord(weekId, maxHp)
      mergeRaidEntries(current, entries, now)
      await mkdir(this.raidsDir(), { recursive: true })
      const temp = `${file}.${randomUUID()}.tmp`
      await writeFile(temp, JSON.stringify(serializeRaidRecord(current)))
      await rename(temp, file)
      return structuredClone(current)
    })
  }
}
