import type { Localized } from './family.ts'
import type { QuestKind } from './quests.ts'
import type { PublicRoute, RouteTitle } from './route.ts'
import type { FestivalId } from './festival.ts'
import type { Action, BattleEvent, BattleKind, Fighter, Side } from './battle.ts'
import type { PublicCard } from './card.ts'
import type { EmoteId, FriendStatus, PublicFriend } from './friends.ts'
import type { Genome } from './genome.ts'
import type { Ailment, Buff } from './moves.ts'
import type { QuestReward } from './quests.ts'
import type { PublicRaidStatus, RaidTitleId } from './raid.ts'
import type { RegionId, RuleId, TrainerId } from './regions.ts'
import type { ItemId, PublicPlayer, StarterId } from './save.ts'
import type { CardFrameId, PublicSeasonStatus, SeasonTierId } from './season.ts'
import type { Element } from './species.ts'
import type { Shards } from './storage.ts'
import type { Growth } from './stats.ts'

export interface CreatePlayerRequest {
  name: string
  starter: StarterId
}
export interface CreatePlayerResponse {
  /** `<playerId>.<secret>`, sent as `Authorization: Bearer`. */
  token: string
  player: PublicPlayer
}
export interface PlayerResponse {
  player: PublicPlayer
}
export interface BackupResponse {
  /** `<playerId>.<43-char base64url secret>`, shown only once on creation. */
  card: string
  player: PublicPlayer
}
export interface RestoreRequest {
  card: string
  secret: string
}
export interface RestoreResponse {
  token: string
  player: PublicPlayer
}
export interface DexClaimResponse extends PlayerResponse {
  reward: { claimed: number; coins: number; capsules: number }
}
export interface ReleaseResponse extends PlayerResponse {
  released: number
  shards: Shards
}
export interface ApplyPresetResponse extends PlayerResponse {
  missing: number
}
export interface CardResponse {
  card: PublicCard
}
export interface MyCardResponse extends PlayerResponse {
  card: PublicCard
}
export interface FriendsResponse {
  tab: FriendStatus
  page: number
  pageSize: number
  total: number
  friendCount: number
  pendingCount: number
  friends: PublicFriend[]
  acceptInvites: boolean
}
export interface FriendScanResponse extends PlayerResponse {
  status: 'pending' | 'friend' | 'full'
}
export interface RaidResponse {
  raid: PublicRaidStatus
}
export interface RaidClaimResponse extends PlayerResponse {
  claimed: boolean
  reward: {
    weekId: string
    defeated: boolean
    element: Element
    coins: number
    shards: number
    title: RaidTitleId
  } | null
}
export interface SeasonResponse {
  season: PublicSeasonStatus
}
export interface SeasonClaimResponse extends PlayerResponse {
  claimed: boolean
  reward: {
    seasonId: string
    tier: SeasonTierId
    rating: number
    wins: number
    losses: number
    draws: number
    frame: CardFrameId
  } | null
}

export type BattleSource =
  | { type: 'scan'; genome: Genome }
  | { type: 'grass'; region?: RegionId }
  | { type: 'trainer'; id: TrainerId }
  | { type: 'card'; cardId: string }
  | { type: 'friend'; handle: string }
  | { type: 'raid' }
  /** `pass` comes from POST /api/event/peek. */
  | { type: 'event'; pass: string }
  /** The guaranteed encounter earned by the festival ('festival') or a finished route (its routeId). */
  | { type: 'bonus'; bonus: string }

export type ClientMessage =
  | { type: 'auth'; token: string }
  | { type: 'battle.start'; source: BattleSource }
  | { type: 'pvp.create' }
  | { type: 'pvp.join'; code: string }
  | { type: 'pvp.quick' }
  | { type: 'pvp.season' }
  | { type: 'pvp.cancel' }
  /** Asks the opponent of the match that just ended for another. */
  | { type: 'pvp.rematch' }
  | { type: 'battle.action'; battleId: string; turn: number; action: Action }
  | { type: 'battle.emote'; battleId: string; emote: EmoteId }
  | { type: 'friend.invite'; handle: string }
  | { type: 'friend.inviteAccept'; inviteId: string }
  | { type: 'friend.inviteDecline'; inviteId: string }

export interface FoeView {
  genome: Genome
  level: number
  nickname?: string
  hp: number
  maxHp: number
  ailment: Ailment | null
  buff: Buff | null
}

export interface BattleView {
  battleId: string
  kind: BattleKind
  /** True for AI-controlled trainer card clone battles (PvP rules, no turn timer/rematch). */
  clone?: boolean
  /** True for ranked seasonal live PvP matches. */
  season?: boolean
  /** Which side of the event stream is you. */
  side: Side
  turn: number
  /** Current round number and optional round cap (set in weekly raid battles). */
  round?: number
  maxRounds?: number
  phase: 'choose' | 'replace' | 'over'
  you: { name: string; active: number; party: Array<Fighter & { maxHp: number }>; items: Record<ItemId, number> }
  foe: { name: string; fallbackCode?: string; active: FoeView; size: number; standing: number }
  actions: Action[]
  captureBlock: 'not_wild' | 'already_caught' | 'storage_full' | null
  /** Remaining rounds the wild foe is distracted eating a cookie (0 when not eating). */
  cookieTurns: number
  /** Cookies already used in this battle. */
  cookiesUsed: number
  /** True when the next Seal Frame is guaranteed to succeed. */
  sureCapture?: boolean
  /** Prior failed capture battles on this scanned QR (1..3+). */
  scanMisses?: number
  /** Active guardian battle rule, or null in standard battles. */
  rule: RuleId | null
  /** Next rule to trigger (for `noise`, rotates hearth -> fog -> overload), or null when no rule is active. */
  ruleNext: RuleId | null
  /** Rounds until a periodic rule triggers (1 = next resolution), or null when not periodic. */
  ruleIn: number | null
  /** Your action for this turn is already in. */
  submitted: boolean
  /** Milliseconds left to act. PvP only. */
  timeLeft: number | null
  /** Milliseconds before a disconnected opponent forfeits, or null while they are connected. PvP only. */
  foeAway: number | null
}

export type BattleResult = 'win' | 'lose' | 'draw' | 'caught' | 'run'

export interface Rewards {
  coins: number
  /** Coins lost because the whole party fainted. The party is healed. */
  whiteout: number | null
  growth: Array<Growth & { id: string }>
  caught: string | null
  firstClear: boolean
  quests: QuestReward | null
  raid?: {
    weekId: string
    damage: number
    totalDamage: number
    hp: number
    maxHp: number
    defeated: boolean
  }
  season?: {
    seasonId: string
    counted: boolean
    reason?: 'pair_cap' | 'both_disconnected'
    delta: number
    rating: number
    tier: SeasonTierId
    pairUsed: number
    pairMax: number
  }
}

export type ServerMessage =
  | { type: 'ready'; player: PublicPlayer; battleId: string | null }
  | { type: 'pvp.waiting'; code: string | null; mode?: 'room' | 'quick' | 'season' }
  | { type: 'pvp.cancelled' }
  /** Your last opponent is asking for a rematch. */
  | { type: 'pvp.offer' }
  | { type: 'battle.state'; view: BattleView }
  | { type: 'battle.turn'; events: BattleEvent[]; view: BattleView }
  | { type: 'battle.end'; result: BattleResult; rewards: Rewards; player: PublicPlayer }
  | { type: 'battle.emote'; battleId: string; side: Side; emote: EmoteId }
  | { type: 'friend.invite'; inviteId: string; fromName: string | null; fallbackCode: string; ttlMs: number }
  | { type: 'friend.inviteExpired'; inviteId: string }
  | { type: 'error'; code: ErrorCode; monsters?: string[] }

export type ErrorCode =
  | 'bad_request'
  | 'unauthorized'
  | 'rate_limited'
  | 'not_found'
  | 'busy'
  | 'in_battle'
  | 'not_in_battle'
  | 'stale_turn'
  | 'already_submitted'
  | 'illegal_action'
  | 'storage_full'
  | 'party_fainted'
  | 'scan_cooldown'
  | 'scan_limit'
  | 'room_not_found'
  | 'foe_left'
  | 'not_enough_coins'
  | 'invalid_party'
  | 'last_monster'
  | 'monster_locked'
  | 'in_party'
  | 'is_buddy'
  | 'in_preset'
  | 'preset_empty'
  | 'card_unavailable'
  | 'self_challenge'
  | 'friends_full'
  | 'friend_not_found'
  | 'invite_unavailable'
  | 'invite_no_reply'
  | 'invite_expired'
  | 'event_invalid'
  | 'event_expired'
  | 'event_not_started'
  | 'event_ended'
  | 'event_disabled'
  | 'event_used_up'
  | 'bonus_unavailable'
  | 'raid_limit'
  | 'raid_defeated'
  | 'raid_nothing_to_claim'
  | 'season_party_invalid'
  | 'backup_invalid'
  | 'region_locked'
  | 'floor_locked'
  | 'item_locked'
  | 'no_gear'
  | 'not_enough_shards'
  | 'server_error'

/** Other official addresses of this service; empty when only the current one exists. */
export interface ConfigResponse {
  origins: string[]
}

export interface RoutesResponse {
  routes: PublicRoute[]
  titles: RouteTitle[]
}

export interface PublicFestival {
  id: FestivalId
  name: Localized
  from: string
  to: string
  story: readonly Localized[]
  quests: Array<{ kind: QuestKind; target: number; progress: number }>
  featured: { element: Element; family: number }
  unlocked: boolean
  claimed: boolean
  sure: boolean
}

export interface FestivalResponse {
  festival: PublicFestival | null
}
