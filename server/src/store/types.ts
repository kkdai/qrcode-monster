import {
  RAID_MAX_TRACKED_PLAYERS,
  type EventStats,
  type GameEvent,
  type GameRoute,
  type PlayerSave,
  type RaidDamageEntry,
  type RaidWeekRecord,
  type ReportReason,
  type StoredRaidWeekRecord,
} from '@qrm/shared'

export const STAT_FIELDS = [
  'newPlayers',
  'activePlayers',
  'returnedNextDay',
  'battles',
  'scans',
  'firstScans',
  'catches',
  'firstCatches',
  'questsAllDone',
  'pvpMatches',
  'backups',
  'restores',
] as const

export type StatField = (typeof STAT_FIELDS)[number]
export type DailyStats = Record<StatField, number>
export type StatsDelta = Partial<Record<StatField, number>>

export function emptyStats(): DailyStats {
  return {
    newPlayers: 0,
    activePlayers: 0,
    returnedNextDay: 0,
    battles: 0,
    scans: 0,
    firstScans: 0,
    catches: 0,
    firstCatches: 0,
    questsAllDone: 0,
    pvpMatches: 0,
    backups: 0,
    restores: 0,
  }
}

export function normalizeStats(raw: Partial<Record<string, unknown>>): DailyStats {
  const result = emptyStats()
  for (const field of STAT_FIELDS) {
    const value = raw[field]
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) result[field] = Math.floor(value)
  }
  return result
}

export interface CardReport {
  id: string
  cardId: string
  targetPlayerId: string
  reporterId: string
  reason: ReportReason
  createdAt: number
}

/** One organizer action. Never holds keys or tokens. */
export interface AdminLogEntry {
  time: number
  action: 'create-event' | 'update-event' | 'extend-event' | 'disable-event' | 'create-route' | 'export-qr'
  targetId: string
}

/** Only the local admin tool writes and reads this; the game server never does. */
export interface AdminLogStore {
  addAdminLog(entry: AdminLogEntry): Promise<void>
  /** Newest first. */
  listAdminLog(limit: number): Promise<AdminLogEntry[]>
}

export interface Store {
  create(player: PlayerSave): Promise<void>
  get(id: string): Promise<PlayerSave | null>
  /**
   * Atomically reads, mutates and writes one player. Throwing from `change` writes nothing.
   * `change` may run more than once, so it must only touch its draft.
   */
  update<T>(id: string, change: (draft: PlayerSave) => T): Promise<T>
  /** Atomically adds anonymous daily counter deltas for one Asia/Taipei calendar day. */
  addStats(day: string, delta: StatsDelta): Promise<void>
  /** Reads one day's anonymous summary, or null when nothing was recorded. */
  getStats(day: string): Promise<DailyStats | null>
  /** Maps a public random cardId to its owner playerId in a separate collection. */
  putCard(cardId: string, playerId: string): Promise<void>
  /** Resolves a public cardId to its owner playerId, or null if absent. */
  getCardOwner(cardId: string): Promise<string | null>
  /** Removes a retired cardId mapping. */
  deleteCard(cardId: string): Promise<void>
  /** Persists a structured abuse report with minimal required fields. */
  addReport(report: CardReport): Promise<void>
  /** Reads all stored abuse reports for read-only moderation tooling. */
  listReports(): Promise<CardReport[]>
  getEvent(eventId: string): Promise<GameEvent | null>
  putEvent(event: GameEvent): Promise<void>
  listEvents(): Promise<GameEvent[]>
  /** Atomically adds to an event's totals. */
  addEventStats(eventId: string, delta: Partial<EventStats>): Promise<void>
  getEventStats(eventId: string): Promise<EventStats>
  getRoute(routeId: string): Promise<GameRoute | null>
  putRoute(route: GameRoute): Promise<void>
  listRoutes(): Promise<GameRoute[]>
  /** Totals only: stamps per stop (keyed by eventId) and `done` for completions. */
  addRouteStats(routeId: string, delta: Record<string, number>): Promise<void>
  getRouteStats(routeId: string): Promise<Record<string, number>>
  /** Reads one weekly raid titan record, or null when that week has no record yet. */
  getRaid(weekId: string): Promise<RaidWeekRecord | null>
  /** Atomically applies a deduplicated batch of raid damage entries for one week. */
  applyRaidBatch(weekId: string, maxHp: number, entries: readonly RaidDamageEntry[], now: number): Promise<RaidWeekRecord>
}

export const isPlayerId = (id: string) => /^[0-9a-f]{32}$/.test(id)
export const isStatsDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day)

const RAID_ENTRY_BYTES = 20
const MAX_UINT32 = 0xffff_ffff

export function emptyRaidRecord(weekId: string, maxHp: number): RaidWeekRecord {
  return {
    weekId,
    maxHp,
    totalDamage: 0,
    participants: 0,
    byPlayer: {},
    defeatedAt: null,
  }
}

/** Encodes `byPlayer` into one compact base64 blob (16B playerId + 4B uint32BE damage per player). */
export function encodeRaidTotals(byPlayer: Record<string, number>): string {
  const entries = Object.entries(byPlayer).filter(([id, dmg]) => isPlayerId(id) && Number.isFinite(dmg) && dmg > 0)
  if (entries.length === 0) return ''
  const buf = Buffer.allocUnsafe(entries.length * RAID_ENTRY_BYTES)
  let offset = 0
  for (const [id, dmg] of entries) {
    buf.write(id, offset, 16, 'hex')
    buf.writeUInt32BE(Math.min(MAX_UINT32, Math.floor(dmg)), offset + 16)
    offset += RAID_ENTRY_BYTES
  }
  return buf.toString('base64')
}

/** Decodes a compact base64 `totals` blob back into `playerId -> cumulative weekly damage`. */
export function decodeRaidTotals(totals: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (typeof totals !== 'string' || totals.length === 0) return out
  const buf = Buffer.from(totals, 'base64')
  const count = Math.floor(buf.length / RAID_ENTRY_BYTES)
  for (let i = 0; i < count; i++) {
    const offset = i * RAID_ENTRY_BYTES
    const id = buf.subarray(offset, offset + 16).toString('hex')
    const dmg = buf.readUInt32BE(offset + 16)
    if (dmg > 0) out[id] = Math.max(out[id] ?? 0, dmg)
  }
  return out
}

/** Converts an in-memory RaidWeekRecord into a flat scalar-field document safe for Firestore (no per-player maps). */
export function serializeRaidRecord(record: RaidWeekRecord): StoredRaidWeekRecord {
  return {
    weekId: record.weekId,
    maxHp: record.maxHp,
    totalDamage: record.totalDamage,
    participants: record.participants,
    totals: encodeRaidTotals(record.byPlayer),
    defeatedAt: record.defeatedAt,
    ...(record.overflowed ? { overflowed: true } : {}),
  }
}

export function normalizeRaidRecord(weekId: string, raw: Record<string, unknown>, fallbackMaxHp: number): RaidWeekRecord {
  const nonNeg = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0)
  const maxHp = nonNeg(raw.maxHp) || fallbackMaxHp
  const byPlayer = decodeRaidTotals(raw.totals)
  const trackedCount = Object.keys(byPlayer).length
  let totalDamage = 0
  for (const dmg of Object.values(byPlayer)) totalDamage += dmg
  const participants = trackedCount > 0 ? trackedCount : nonNeg(raw.participants)
  if (trackedCount === 0) totalDamage = nonNeg(raw.totalDamage)
  const defeatedAt = typeof raw.defeatedAt === 'number' && Number.isFinite(raw.defeatedAt) ? raw.defeatedAt : null
  return {
    weekId,
    maxHp,
    totalDamage,
    participants,
    byPlayer,
    defeatedAt,
    ...(raw.overflowed === true ? { overflowed: true } : {}),
  }
}

/**
 * Pure helper merging per-player cumulative weekly raid totals via max(old, new).
 * Enforces RAID_MAX_TRACKED_PLAYERS so a single Firestore document never exceeds 1 MiB.
 */
export function mergeRaidEntries(record: RaidWeekRecord, entries: readonly RaidDamageEntry[], now: number): RaidWeekRecord {
  let tracked = Object.keys(record.byPlayer).length
  for (const entry of entries) {
    if (!isPlayerId(entry.playerId)) continue
    const dmg = Number.isFinite(entry.damage) && entry.damage > 0 ? Math.min(MAX_UINT32, Math.floor(entry.damage)) : 0
    if (dmg <= 0) continue
    const prev = record.byPlayer[entry.playerId] ?? 0
    if (prev === 0) {
      if (tracked >= RAID_MAX_TRACKED_PLAYERS) {
        record.overflowed = true
        continue
      }
      record.byPlayer[entry.playerId] = dmg
      tracked += 1
    } else if (dmg > prev) {
      record.byPlayer[entry.playerId] = dmg
    }
  }
  let sum = 0
  for (const dmg of Object.values(record.byPlayer)) sum += dmg
  record.totalDamage = sum
  record.participants = tracked
  if (record.totalDamage >= record.maxHp && record.defeatedAt === null) {
    record.defeatedAt = now
  }
  return record
}
