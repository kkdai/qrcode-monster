import type { PlayerSave, ReportReason } from '@qrm/shared'

export const STAT_FIELDS = [
  'newPlayers',
  'activePlayers',
  'returnedNextDay',
  'battles',
  'scans',
  'catches',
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
    catches: 0,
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
}

export const isPlayerId = (id: string) => /^[0-9a-f]{32}$/.test(id)
export const isStatsDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day)
