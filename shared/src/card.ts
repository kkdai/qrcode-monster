import type { Localized } from './family.ts'
import type { Genome } from './genome.ts'
import type { CardFrameId, SeasonTierId } from './season.ts'

/** 18 random bytes in unpadded base64url = 144 bits (>= 128 bits). */
export const CARD_ID_PATTERN = /^[A-Za-z0-9_-]{24}$/

export function isCardId(value: unknown): value is string {
  return typeof value === 'string' && CARD_ID_PATTERN.test(value)
}

export const CARD_PAIR_DAILY_REWARDS = 3
export const CARD_ATTACK_DAILY_CAP = 10
export const CARD_ATTACK_WIN_COINS = 60
export const CARD_ATTACK_LOSE_COINS = 20
export const CARD_DEFENSE_HOLD_COINS = 30
export const CARD_DEFENSE_PARTICIPATE_COINS = 10
export const CARD_DEFENSE_DAILY_COIN_CAP = 150
export const MAX_BLOCKED_PLAYERS = 500

export const REPORT_REASONS = ['inappropriate_name', 'impersonation', 'harassment', 'spam'] as const
export type ReportReason = (typeof REPORT_REASONS)[number]

export interface CardDefenseLog {
  day: string
  challenges: number
  holds: number
  coins: number
  /** Internal: rewarded defenses per attacker today (max 3 per pair). */
  byAttacker: Record<string, number>
  unseenChallenges: number
  unseenHolds: number
  unseenCoins: number
}

export interface CardAttackDaily {
  day: string
  rewards: number
  /** Internal: rewarded attacks per defender today (max 3 per pair). */
  byDefender: Record<string, number>
}

export interface PlayerCardSave {
  id: string | null
  paused: boolean
  /** Internal list of blocked player IDs. Never returned to clients. */
  blocked: string[]
  defense: CardDefenseLog
  attack: CardAttackDaily
}

export interface PublicCardState {
  id: string | null
  paused: boolean
  blockedCount: number
  defense: {
    day: string
    challenges: number
    holds: number
    coins: number
    unseenChallenges: number
    unseenHolds: number
    unseenCoins: number
  }
  attack: {
    day: string
    rewards: number
  }
}

export interface CardMonster {
  genome: Genome
  level: number
}

/** Public trainer card shown to viewers and rendered into shareable card PNGs. Never includes player ID or save data. */
export interface PublicCard {
  cardId: string
  /** Safe trainer name, or null when masked to localized "Trainer XXXX". */
  name: string | null
  fallbackCode: string
  dexCount: number
  heroTitle: boolean
  /** The most recently earned stamp route title. */
  routeTitle?: Localized | null
  seasonTitle?: SeasonTierId | null
  frame?: CardFrameId
  party: CardMonster[]
  isSelf: boolean
  /** Viewer's own friend status toward this card owner (omitted on self). Never leaks one-way scans from the other side. */
  friendStatus?: 'none' | 'pending' | 'friend'
}

export function emptyCardSave(): PlayerCardSave {
  return {
    id: null,
    paused: false,
    blocked: [],
    defense: {
      day: '',
      challenges: 0,
      holds: 0,
      coins: 0,
      byAttacker: {},
      unseenChallenges: 0,
      unseenHolds: 0,
      unseenCoins: 0,
    },
    attack: {
      day: '',
      rewards: 0,
      byDefender: {},
    },
  }
}

export function publicCardState(card: PlayerCardSave): PublicCardState {
  return {
    id: card.id,
    paused: card.paused,
    blockedCount: card.blocked.length,
    defense: {
      day: card.defense.day,
      challenges: card.defense.challenges,
      holds: card.defense.holds,
      coins: card.defense.coins,
      unseenChallenges: card.defense.unseenChallenges,
      unseenHolds: card.defense.unseenHolds,
      unseenCoins: card.defense.unseenCoins,
    },
    attack: {
      day: card.attack.day,
      rewards: card.attack.rewards,
    },
  }
}
