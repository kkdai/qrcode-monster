import type { Localized } from './family.ts'
import type { Genome } from './genome.ts'
import type { MoveId } from './moves.ts'
import { dayOf } from './save.ts'
import { ELEMENTS, FAMILIES_PER_ELEMENT, familyGenome, type Element } from './species.ts'

export const WEEK_MS = 7 * 86_400_000
/** 1970-01-05 00:00:00 Asia/Taipei (UTC+8), a Monday. */
export const RAID_REF_MONDAY_MS = Date.UTC(1970, 0, 4, 16, 0, 0)

export const RAID_DAILY_ATTEMPTS = 3
export const RAID_ROUNDS = 8
export const RAID_HP_FLOOR = 1_350
export const RAID_HP_PER_PLAYER = 1_350
export const RAID_HP_CAP = 500_000
/**
 * Maximum unique players stored in a single weekly raid document.
 * Each entry packs 16 bytes (playerId) + 4 bytes (uint32BE cumulative damage) = 20 bytes raw,
 * encoded as one base64 string (~26.67 B/player): 35,000 players ≈ 933.5 KiB < Firestore 1 MiB limit,
 * with only 7 scalar fields (zero per-player map index entries).
 */
export const RAID_MAX_TRACKED_PLAYERS = 35_000

/** Material rewards are identical for all participants regardless of level or damage dealt. */
export const RAID_DEFEAT_COINS = 400
export const RAID_DEFEAT_SHARDS = 15
export const RAID_PARTICIPATE_COINS = 200
export const RAID_PARTICIPATE_SHARDS = 8

export type RaidTitleId = 'ally' | 'striker' | 'vanguard'

export const RAID_TITLES: Record<RaidTitleId, Localized> = {
  ally: { 'zh-TW': '協防夥伴', en: 'Raid Ally', ja: 'レイド仲間' },
  striker: { 'zh-TW': '突擊隊員', en: 'Raid Striker', ja: 'レイド隊員' },
  vanguard: { 'zh-TW': '巨獸先鋒', en: 'Titan Vanguard', ja: '巨獣バンガード' },
}

const RAID_BOSS_MOVES: Record<Element, readonly MoveId[]> = {
  fire: ['tackle', 'flameStrike', 'burn', 'inferno'],
  water: ['tackle', 'freeze', 'tsunami'],
  electric: ['tackle', 'chainLightning', 'paralyze', 'thunderbolt'],
  wood: ['tackle', 'vineTrap', 'seedBomb', 'forestPower'],
}

/** Integer week index rotating every Monday 00:00 Asia/Taipei. */
export function weekNumberOf(timestamp: number): number {
  return Math.floor((timestamp - RAID_REF_MONDAY_MS) / WEEK_MS)
}

/** Exact UTC timestamp of the Taipei Monday 00:00 starting `weekNumber`. */
export function weekStartMs(weekNumber: number): number {
  return RAID_REF_MONDAY_MS + weekNumber * WEEK_MS
}

/** Taipei Monday YYYY-MM-DD identifier for the week containing `timestamp`. */
export function weekIdOf(timestamp: number): string {
  return dayOf(weekStartMs(weekNumberOf(timestamp)))
}

/** Exact UTC timestamp of the next Taipei Monday 00:00. */
export function weekEndsAt(timestamp: number): number {
  return weekStartMs(weekNumberOf(timestamp) + 1)
}

export function previousWeekIdOf(timestamp: number): string {
  return weekIdOf(timestamp - WEEK_MS)
}

export function weekNumberFromId(weekId: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(weekId)
  if (!match) return 0
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) - 8 * 3_600_000
  return weekNumberOf(ms + 1_000)
}

/** Taipei Monday YYYY-MM-DD identifier for the week immediately preceding `weekId`. */
export function previousWeekIdFromId(weekId: string): string {
  return dayOf(weekStartMs(weekNumberFromId(weekId) - 1))
}

export interface RaidBossSpec {
  weekNumber: number
  element: Element
  family: number
  /** Canonical genome from an existing family (never adds a new family). */
  genome: Genome
  moves: readonly MoveId[]
}

/** Deterministic weekly Titan chosen from the existing 64 families (cycles all 64 across 64 weeks). */
export function raidBossOf(weekNumber: number): RaidBossSpec {
  const elIndex = ((weekNumber % ELEMENTS.length) + ELEMENTS.length) % ELEMENTS.length
  const cycle = Math.floor(weekNumber / ELEMENTS.length)
  const element = ELEMENTS[elIndex]!
  const family = (((cycle * 5 + elIndex * 3) % FAMILIES_PER_ELEMENT) + FAMILIES_PER_ELEMENT) % FAMILIES_PER_ELEMENT
  return {
    weekNumber,
    element,
    family,
    genome: familyGenome(element, family),
    moves: RAID_BOSS_MOVES[element],
  }
}

export function raidBossOfWeekId(weekId: string): RaidBossSpec {
  return raidBossOf(weekNumberFromId(weekId))
}

/** Scales shared weekly HP from last week's participants within [floor, cap], defeatable by 1-5 players. */
export function raidMaxHp(prevParticipants: number): number {
  const scaled = Math.max(1, Math.floor(prevParticipants)) * RAID_HP_PER_PLAYER
  return Math.min(RAID_HP_CAP, Math.max(RAID_HP_FLOOR, scaled))
}

/** Matches the boss's battle stats to the challenger's level so every level fights a same-stage Titan. */
export function raidBossLevelFor(partyMaxLevel: number): number {
  return Math.max(4, Math.min(50, Math.round(partyMaxLevel)))
}

/**
 * Normalizes damage dealt against a raid Titan across player levels (1.0 at Lv.50, boosted at lower levels).
 * Applied directly inside battle damage calculation so HP bar, hit popups, battle summary, and shared HP always match.
 */
export function raidDamageScale(attackerLevel: number): number {
  return (9 + 0.26 * attackerLevel) / ((2 * attackerLevel) / 5 + 2)
}

/** Cosmetic title derived purely from contribution; material rewards remain identical for all participants. */
export function raidTitleFor(damage: number, maxHp: number): RaidTitleId {
  if (damage >= Math.min(1_000, Math.ceil(maxHp * 0.15))) return 'vanguard'
  if (damage >= Math.min(300, Math.ceil(maxHp * 0.05))) return 'striker'
  return 'ally'
}

export function raidRewardFor(defeated: boolean, element: Element): { coins: number; shards: number; element: Element } {
  return defeated
    ? { coins: RAID_DEFEAT_COINS, shards: RAID_DEFEAT_SHARDS, element }
    : { coins: RAID_PARTICIPATE_COINS, shards: RAID_PARTICIPATE_SHARDS, element }
}

export interface PlayerRaidSave {
  weekId: string
  damage: number
  day: string
  attempts: number
  /** Last settled raid battleId so store.update retries or resends never double-count. */
  lastBattleId: string
  claimedWeekId: string
  lastTitle: RaidTitleId | null
  /** Previous week carried over if the player started a new week before claiming the old reward. */
  unclaimed: { weekId: string; damage: number } | null
}

export interface PublicRaidState {
  weekId: string
  damage: number
  day: string
  attempts: number
  claimedWeekId: string
  lastTitle: RaidTitleId | null
  unclaimed: { weekId: string; damage: number } | null
}

/** In-memory decoded weekly raid record. `byPlayer` is internal only and stored compactly as `totals`. */
export interface RaidWeekRecord {
  weekId: string
  maxHp: number
  totalDamage: number
  participants: number
  byPlayer: Record<string, number>
  defeatedAt: number | null
  overflowed?: boolean
}

/** Compact persisted weekly raid record stored in FileStore / Firestore (no per-player map fields). */
export interface StoredRaidWeekRecord {
  weekId: string
  maxHp: number
  totalDamage: number
  participants: number
  /** Packed 20-byte records (16-byte playerId + 4-byte uint32BE cumulative damage), base64-encoded. */
  totals: string
  defeatedAt: number | null
  overflowed?: boolean
}

/** One player's cumulative weekly raid damage from their persisted save. */
export interface RaidDamageEntry {
  playerId: string
  damage: number
}

/** Public raid status returned by GET /api/raid. Never leaks other players' IDs. */
export interface PublicRaidStatus {
  weekId: string
  endsAt: number
  element: Element
  genome: Genome
  maxHp: number
  hp: number
  totalDamage: number
  participants: number
  defeated: boolean
  myDamage: number
  attemptsUsed: number
  attemptsMax: number
  claimable: {
    weekId: string
    defeated: boolean
    element: Element
    coins: number
    shards: number
    title: RaidTitleId
  } | null
}

export function emptyRaidSave(): PlayerRaidSave {
  return {
    weekId: '',
    damage: 0,
    day: '',
    attempts: 0,
    lastBattleId: '',
    claimedWeekId: '',
    lastTitle: null,
    unclaimed: null,
  }
}

export function publicRaidState({ lastBattleId: _lastBattleId, ...rest }: PlayerRaidSave): PublicRaidState {
  return { ...rest }
}
