import type { Localized } from './family.ts'
import type { Genome } from './genome.ts'
import { dayOf } from './save.ts'
import { speciesOf, type Rarity } from './species.ts'

export const SEASON_WEEKS = 4
export const SEASON_MS = SEASON_WEEKS * 7 * 86_400_000
/** 2026-12-21 00:00:00 Asia/Taipei (UTC+8), a Monday — anchors Season 1. */
export const FIRST_SEASON_MONDAY_MS = Date.UTC(2026, 11, 20, 16, 0, 0)

export const SEASON_BASE_RATING = 1000
export const SEASON_MIN_RATING = 800
export const SEASON_PAIR_DAILY_CAP = 3
export const SEASON_RECENT_LIMIT = 50
export const SEASON_K = 32
export const SEASON_WAIT_HINT_MS = 30_000

export type SeasonRuleId = 'commonRareOnly' | 'standard'

export interface SeasonRuleDef {
  id: SeasonRuleId
  /** When set, every party monster must have one of these rarities. */
  allowedRarities?: readonly Rarity[]
  name: Localized
  description: Localized
}

/** Data-driven table of seasonal battle rules. Season 1 uses `commonRareOnly`. */
export const SEASON_RULES: Record<SeasonRuleId, SeasonRuleDef> = {
  commonRareOnly: {
    id: 'commonRareOnly',
    allowedRarities: ['common', 'rare'],
    name: {
      'zh-TW': '普通與稀有限定',
      en: 'Common & Rare Only',
      ja: 'ふつう・レア限定',
    },
    description: {
      'zh-TW': '限普通與稀有怪獸上場（Lv.25・特性有效・裝備與第五招無效）',
      en: 'Common & Rare monsters only (Lv.25 · Traits on · No gear/5th move)',
      ja: 'ふつう・レアのみ参加可（Lv.25・特性あり・装備/5つめ無効）',
    },
  },
  standard: {
    id: 'standard',
    name: {
      'zh-TW': '自由對戰季',
      en: 'Open Season',
      ja: 'フリーシーズン',
    },
    description: {
      'zh-TW': '不限稀有度（Lv.25・特性有效・裝備與第五招無效）',
      en: 'All rarities allowed (Lv.25 · Traits on · No gear/5th move)',
      ja: 'レア度制限なし（Lv.25・特性あり・装備/5つめ無効）',
    },
  },
}

export const SEASON_RULE_ROTATION: readonly SeasonRuleId[] = ['commonRareOnly', 'standard']

export const SEASON_TIER_IDS = ['bronze', 'silver', 'gold', 'master'] as const
export type SeasonTierId = (typeof SEASON_TIER_IDS)[number]

export const CARD_FRAMES = ['default', 'bronze', 'silver', 'gold', 'master'] as const
export type CardFrameId = (typeof CARD_FRAMES)[number]

export interface SeasonTierDef {
  id: SeasonTierId
  minRating: number
  name: Localized
  title: Localized
  frame: CardFrameId
}

export const SEASON_TIERS: readonly SeasonTierDef[] = [
  {
    id: 'bronze',
    minRating: 0,
    name: { 'zh-TW': '銅牌', en: 'Bronze', ja: 'ブロンズ' },
    title: { 'zh-TW': '信號新手', en: 'Signal Rookie', ja: 'シグナルルーキー' },
    frame: 'bronze',
  },
  {
    id: 'silver',
    minRating: 1100,
    name: { 'zh-TW': '銀牌', en: 'Silver', ja: 'シルバー' },
    title: { 'zh-TW': '波段好手', en: 'Wave Runner', ja: 'ウェーブランナー' },
    frame: 'silver',
  },
  {
    id: 'gold',
    minRating: 1250,
    name: { 'zh-TW': '金牌', en: 'Gold', ja: 'ゴールド' },
    title: { 'zh-TW': '高頻戰將', en: 'Pulse Ace', ja: 'パルスエース' },
    frame: 'gold',
  },
  {
    id: 'master',
    minRating: 1400,
    name: { 'zh-TW': '大師', en: 'Master', ja: 'マスター' },
    title: { 'zh-TW': '滿格王者', en: 'Signal Legend', ja: 'フルシグナル王者' },
    frame: 'master',
  },
] as const

export function seasonTierDef(id: SeasonTierId): SeasonTierDef {
  return SEASON_TIERS.find((tier) => tier.id === id) ?? SEASON_TIERS[0]!
}

export function seasonTierOf(rating: number): SeasonTierId {
  let matched: SeasonTierId = 'bronze'
  for (const tier of SEASON_TIERS) {
    if (rating >= tier.minRating) matched = tier.id
  }
  return matched
}

export function frameRankOf(frame: CardFrameId): number {
  return CARD_FRAMES.indexOf(frame)
}

export function isCardFrame(value: unknown): value is CardFrameId {
  return typeof value === 'string' && (CARD_FRAMES as readonly string[]).includes(value)
}

export function isSeasonTier(value: unknown): value is SeasonTierId {
  return typeof value === 'string' && (SEASON_TIER_IDS as readonly string[]).includes(value)
}

/** 0-indexed 4-week season counter anchored at Taipei Monday 2026-12-21 00:00. */
export function seasonIndexOf(timestamp: number): number {
  return Math.floor((timestamp - FIRST_SEASON_MONDAY_MS) / SEASON_MS)
}

/** Human-facing 1-based season number (Season 1 starts 2026-12-21). */
export function seasonNumberOf(timestamp: number): number {
  return Math.max(1, seasonIndexOf(timestamp) + 1)
}

export function seasonStartMs(seasonIndex: number): number {
  return FIRST_SEASON_MONDAY_MS + seasonIndex * SEASON_MS
}

/** Taipei Monday YYYY-MM-DD identifier for the 4-week season containing `timestamp`. */
export function seasonIdOf(timestamp: number): string {
  return dayOf(seasonStartMs(seasonIndexOf(timestamp)))
}

/** Exact UTC timestamp of the next season's Taipei Monday 00:00. */
export function seasonEndsAt(timestamp: number): number {
  return seasonStartMs(seasonIndexOf(timestamp) + 1)
}

export function seasonIndexFromId(seasonId: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(seasonId)
  if (!match) return 0
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) - 8 * 3_600_000
  return seasonIndexOf(ms + 1_000)
}

/** Data-table rule lookup; Season 1 (index <= 0) always uses `commonRareOnly`. */
export function seasonRuleOf(seasonIndex: number): SeasonRuleId {
  if (seasonIndex <= 0) return 'commonRareOnly'
  return SEASON_RULE_ROTATION[seasonIndex % SEASON_RULE_ROTATION.length]!
}

export function seasonRuleOfTimestamp(timestamp: number): SeasonRuleDef {
  return SEASON_RULES[seasonRuleOf(seasonIndexOf(timestamp))]
}

/** Validates whether every monster in `party` satisfies `ruleId`, returning exact offending monster IDs. */
export function validateSeasonParty(
  party: ReadonlyArray<{ id: string; genome: Genome }>,
  ruleId: SeasonRuleId,
): { ok: true; disallowedIds: [] } | { ok: false; disallowedIds: string[] } {
  const rule = SEASON_RULES[ruleId]
  if (!rule.allowedRarities) return { ok: true, disallowedIds: [] }
  const disallowedIds = party
    .filter((member) => !rule.allowedRarities!.includes(speciesOf(member.genome).rarity))
    .map((member) => member.id)
  if (disallowedIds.length > 0) return { ok: false, disallowedIds }
  return { ok: true, disallowedIds: [] }
}

/** Gentle soft reset toward base rating at the start of a new season (never resets below base rating). */
export function softResetRating(previousRating: number): number {
  return Math.max(SEASON_BASE_RATING, Math.round(SEASON_BASE_RATING + (previousRating - SEASON_BASE_RATING) * 0.5))
}

/** Computes Elo rating deltas for a counted ranked match between A and B. */
export function computeSeasonDeltas(
  ratingA: number,
  ratingB: number,
  outcomeA: 'win' | 'lose' | 'draw',
): [number, number] {
  const expectedA = 1 / (1 + 10 ** ((ratingB - ratingA) / 400))
  const scoreA = outcomeA === 'win' ? 1 : outcomeA === 'draw' ? 0.5 : 0
  if (outcomeA === 'draw') {
    const deltaA = Math.round(SEASON_K * (0.5 - expectedA))
    return [deltaA, -deltaA]
  }
  const raw = Math.round(SEASON_K * (scoreA - expectedA))
  const mag = Math.max(8, Math.abs(raw))
  return outcomeA === 'win' ? [mag, -mag] : [-mag, mag]
}

export interface SeasonRewardSnapshot {
  seasonId: string
  tier: SeasonTierId
  rating: number
  wins: number
  losses: number
  draws: number
}

/** Everything both saves need to apply one ranked result, fixed before either is written. */
export interface SeasonSettlementPlan {
  battleId: string
  seasonId: string
  day: string
  players: readonly [string, string]
  outcomes: readonly ['win' | 'lose' | 'draw', 'win' | 'lose' | 'draw']
  deltas: readonly [number, number]
  counted: boolean
  reason?: 'pair_cap' | 'both_disconnected'
  pairUsedBefore: number
}

export interface PlayerSeasonSave {
  seasonId: string
  rating: number
  peakRating: number
  wins: number
  losses: number
  draws: number
  /** Asia/Taipei day for `pairCounts`. */
  pairDay: string
  /** Internal: ranked matches counted today per opponent playerId (max 3/day on both sides). */
  pairCounts: Record<string, number>
  /** Recent settled ranked battleIds for idempotent cross-player settlement retries. */
  recentBattles: string[]
  /** Internal: results written here that the opponent's save may still be missing. Survives restarts. */
  owed: Array<{ plan: SeasonSettlementPlan; at: number }>
  claimedSeasonId: string
  /** Carried-over finished season awaiting next-login result display & cosmetic reward claim. */
  pendingReward: SeasonRewardSnapshot | null
  /** Best unlocked cosmetic season title. */
  title: SeasonTierId | null
  /** Active cosmetic card frame shown on trainer card PNG, card view, and friends list. */
  frame: CardFrameId
  unlockedFrames: CardFrameId[]
}

export interface PublicSeasonState {
  seasonId: string
  rating: number
  peakRating: number
  wins: number
  losses: number
  draws: number
  claimedSeasonId: string
  pendingReward: SeasonRewardSnapshot | null
  title: SeasonTierId | null
  frame: CardFrameId
  unlockedFrames: CardFrameId[]
}

export interface PublicSeasonStatus {
  seasonId: string
  seasonNumber: number
  endsAt: number
  rule: SeasonRuleId
  rating: number
  tier: SeasonTierId
  wins: number
  losses: number
  draws: number
  played: boolean
  title: SeasonTierId | null
  frame: CardFrameId
  claimable: {
    seasonId: string
    tier: SeasonTierId
    rating: number
    wins: number
    losses: number
    draws: number
    frame: CardFrameId
  } | null
}

export function emptySeasonSave(): PlayerSeasonSave {
  return {
    seasonId: '',
    rating: SEASON_BASE_RATING,
    peakRating: SEASON_BASE_RATING,
    wins: 0,
    losses: 0,
    draws: 0,
    pairDay: '',
    pairCounts: {},
    recentBattles: [],
    owed: [],
    claimedSeasonId: '',
    pendingReward: null,
    title: null,
    frame: 'default',
    unlockedFrames: ['default'],
  }
}

export function publicSeasonState({
  pairDay: _pairDay,
  pairCounts: _pairCounts,
  recentBattles: _recentBattles,
  owed: _owed,
  ...rest
}: PlayerSeasonSave): PublicSeasonState {
  return {
    ...rest,
    pendingReward: rest.pendingReward ? { ...rest.pendingReward } : null,
    unlockedFrames: [...rest.unlockedFrames],
  }
}
