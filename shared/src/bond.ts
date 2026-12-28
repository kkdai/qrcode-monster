import { genomeByte, type Genome } from './genome.ts'
import type { TrainerId } from './regions.ts'
import { dayOf } from './save.ts'

/** The order is part of what a QR code means: append, never reorder. */
export const PERSONALITIES = ['cuddly', 'shy', 'lively', 'foodie', 'proud', 'sleepy'] as const
export type PersonalityId = (typeof PERSONALITIES)[number]

export type HeartLevel = 1 | 2 | 3 | 4 | 5
export const HEART_THRESHOLDS = [0, 10, 30, 70, 150] as const
export const MAX_BOND_POINTS = 150
export const MAX_ORIGIN_LENGTH = 20

export const DAILY_PET_CAP = 3
export const DAILY_WIN_CAP = 4
export const BOND_POINTS_PET = 1
export const BOND_POINTS_SNACK = 3
export const BOND_POINTS_WIN = 1

export type BondActionKind = 'pet' | 'snack' | 'win'

export interface MonsterBond {
  points: number
  day: string
  pets: number
  snack: boolean
  wins: number
}

/** The four regional guardians and the Signal Tower guardian. */
export const GUARDIAN_TRAINERS = [
  'marketGuardian',
  'harborGuardian',
  'arcadeGuardian',
  'mountainGuardian',
  'towerGuardian',
] as const satisfies readonly TrainerId[]

export type Memory =
  | { kind: 'evolved'; stage: 2 | 3; at: number }
  | { kind: 'guardian'; trainer: TrainerId; at: number }
  | { kind: 'maxed'; at: number }
  | { kind: 'heart'; level: 2 | 3 | 4 | 5; at: number }

export type TimelineEntry = { kind: 'met'; at: number } | Memory

export interface BondGrantResult {
  bond: MonsterBond
  gained: number
  prevLevel: HeartLevel
  level: HeartLevel
  leveledUp: boolean
}

export interface HeartProgress {
  level: HeartLevel
  points: number
  current: number
  next: number | null
}

const DAY_MS = 86_400_000
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

const nonNegInt = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null

export function isGuardianTrainer(value: unknown): value is (typeof GUARDIAN_TRAINERS)[number] {
  return typeof value === 'string' && (GUARDIAN_TRAINERS as readonly string[]).includes(value)
}

/**
 * Byte 28 decides personality because nothing else reads it: 0 to 6 are element, rarity and stats,
 * 7 the family, 8 and 9 the moves, 10 to 15 the looks, 17, 18, 21, 25, 26, 29 and 30 the
 * generation, and 31 the trait.
 */
export function personalityOf(genome: Genome): PersonalityId {
  return PERSONALITIES[genomeByte(genome, 28) % PERSONALITIES.length]!
}

export function clampBondPoints(points: number): number {
  if (!Number.isFinite(points) || points <= 0) return 0
  return Math.min(MAX_BOND_POINTS, Math.floor(points))
}

export function bondPointsOf(monster: { bond?: MonsterBond }): number {
  return monster.bond ? clampBondPoints(monster.bond.points) : 0
}

export function heartLevelOf(points: number): HeartLevel {
  const value = clampBondPoints(points)
  if (value >= HEART_THRESHOLDS[4]) return 5
  if (value >= HEART_THRESHOLDS[3]) return 4
  if (value >= HEART_THRESHOLDS[2]) return 3
  if (value >= HEART_THRESHOLDS[1]) return 2
  return 1
}

export function heartProgress(points: number): HeartProgress {
  const value = clampBondPoints(points)
  const level = heartLevelOf(value)
  const current = HEART_THRESHOLDS[level - 1]!
  const next = level === 5 ? null : HEART_THRESHOLDS[level]
  return { level, points: value, current, next }
}

/** Returns today's daily bond counters, or zeros when `bond` belongs to an earlier day. */
export function bondToday(bond: MonsterBond | undefined, day: string): { pets: number; snack: boolean; wins: number } {
  if (!bond || bond.day !== day) return { pets: 0, snack: false, wins: 0 }
  return {
    pets: Math.min(DAILY_PET_CAP, Math.max(0, Math.floor(bond.pets))),
    snack: bond.snack === true,
    wins: Math.min(DAILY_WIN_CAP, Math.max(0, Math.floor(bond.wins))),
  }
}

export function memoryKey(memory: Memory): string {
  switch (memory.kind) {
    case 'evolved':
      return `evolved:${memory.stage}`
    case 'guardian':
      return `guardian:${memory.trainer}`
    case 'maxed':
      return 'maxed'
    case 'heart':
      return `heart:${memory.level}`
  }
}

/** Purely appends `memory` if its key is not already present (and guardian trainers are valid). */
export function addMemory(memories: readonly Memory[] | undefined, memory: Memory): Memory[] {
  const list = memories ? [...memories] : []
  if (memory.kind === 'guardian' && !isGuardianTrainer(memory.trainer)) return list
  const key = memoryKey(memory)
  if (list.some((item) => memoryKey(item) === key)) return list
  list.push(memory)
  return list
}

export function recordMonsterMemory(monster: { memories?: Memory[] }, memory: Memory): boolean {
  const before = monster.memories?.length ?? 0
  const next = addMemory(monster.memories, memory)
  if (next.length === before) return false
  monster.memories = next
  return true
}

/** Purely computes the next bond state for a pet, snack, or PvE win on the given Asia/Taipei date. */
export function grantBond(bond: MonsterBond | undefined, kind: BondActionKind, day: string): BondGrantResult {
  const prevPoints = bond ? clampBondPoints(bond.points) : 0
  const prevLevel = heartLevelOf(prevPoints)
  const daily = bondToday(bond, day)
  const next: MonsterBond = {
    points: prevPoints,
    day,
    pets: daily.pets,
    snack: daily.snack,
    wins: daily.wins,
  }
  let gained = 0
  if (kind === 'pet') {
    if (next.pets < DAILY_PET_CAP) {
      next.pets += 1
      gained = Math.min(BOND_POINTS_PET, MAX_BOND_POINTS - next.points)
      next.points += gained
    }
  } else if (kind === 'snack') {
    if (!next.snack) {
      next.snack = true
      gained = Math.min(BOND_POINTS_SNACK, MAX_BOND_POINTS - next.points)
      next.points += gained
    }
  } else if (kind === 'win') {
    if (next.wins < DAILY_WIN_CAP) {
      next.wins += 1
      gained = Math.min(BOND_POINTS_WIN, MAX_BOND_POINTS - next.points)
      next.points += gained
    }
  }
  const level = heartLevelOf(next.points)
  return { bond: next, gained, prevLevel, level, leveledUp: level > prevLevel }
}

/** Applies bond points on a monster draft and records any newly reached heart level memories. */
export function applyMonsterBond(
  monster: { bond?: MonsterBond; memories?: Memory[] },
  kind: BondActionKind,
  now: number,
): BondGrantResult {
  const result = grantBond(monster.bond, kind, dayOf(now))
  monster.bond = result.bond
  if (result.leveledUp) {
    for (let lv = result.prevLevel + 1; lv <= result.level; lv++) {
      if (lv === 2 || lv === 3 || lv === 4 || lv === 5) {
        recordMonsterMemory(monster, { kind: 'heart', level: lv, at: now })
      }
    }
  }
  return result
}

/** Calendar day difference in Asia/Taipei + 1, minimum 1. */
export function daysTogether(caughtAt: number, now: number): number {
  if (!Number.isFinite(caughtAt) || !Number.isFinite(now)) return 1
  const startDay = dayOf(caughtAt)
  const endDay = dayOf(now)
  const diff = Math.round(
    (Date.parse(`${endDay}T00:00:00+08:00`) - Date.parse(`${startDay}T00:00:00+08:00`)) / DAY_MS,
  )
  return Math.max(1, diff + 1)
}

/** Orders the initial meeting (`caughtAt`) and recorded memories chronologically for UI display. */
export function memoryTimeline(monster: { caughtAt: number; memories?: readonly Memory[] }): TimelineEntry[] {
  const entries: TimelineEntry[] = [{ kind: 'met', at: monster.caughtAt }, ...(monster.memories ?? [])]
  return entries.sort((a, b) => {
    if (a.at !== b.at) return a.at - b.at
    if (a.kind === 'met') return -1
    if (b.kind === 'met') return 1
    return 0
  })
}

/** Normalizes a monster's private origin note (1..20 code points after trim, no control characters). */
export function normalizeOrigin(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  const len = [...trimmed].length
  if (len < 1 || len > MAX_ORIGIN_LENGTH || /\p{C}/u.test(trimmed)) return undefined
  return trimmed
}

/** Normalizes a monster's bond record, discarding corrupt values while preserving valid points. */
export function normalizeBond(value: unknown): MonsterBond | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  const points = Math.min(MAX_BOND_POINTS, nonNegInt(record.points) ?? 0)
  const day = typeof record.day === 'string' && DAY_PATTERN.test(record.day) ? record.day : ''
  if (points === 0 && day === '') return undefined
  const pets = day ? Math.min(DAILY_PET_CAP, nonNegInt(record.pets) ?? 0) : 0
  const snack = day ? record.snack === true : false
  const wins = day ? Math.min(DAILY_WIN_CAP, nonNegInt(record.wins) ?? 0) : 0
  return { points, day, pets, snack, wins }
}

/** Normalizes and deduplicates a monster's memories array, dropping malformed entries. */
export function normalizeMemories(value: unknown): Memory[] | undefined {
  if (!Array.isArray(value)) return undefined
  const seen = new Set<string>()
  const out: Memory[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const record = item as Record<string, unknown>
    const at = nonNegInt(record.at)
    if (at === null) continue
    let entry: Memory | null = null
    if (record.kind === 'evolved' && (record.stage === 2 || record.stage === 3)) {
      entry = { kind: 'evolved', stage: record.stage, at }
    } else if (record.kind === 'guardian' && isGuardianTrainer(record.trainer)) {
      entry = { kind: 'guardian', trainer: record.trainer, at }
    } else if (record.kind === 'maxed') {
      entry = { kind: 'maxed', at }
    } else if (
      record.kind === 'heart' &&
      (record.level === 2 || record.level === 3 || record.level === 4 || record.level === 5)
    ) {
      entry = { kind: 'heart', level: record.level, at }
    }
    if (!entry) continue
    const key = memoryKey(entry)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(entry)
  }
  return out.length > 0 ? out : undefined
}
