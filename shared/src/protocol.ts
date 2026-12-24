import type { Action, BattleEvent, BattleKind, Fighter, Side } from './battle.ts'
import type { Genome } from './genome.ts'
import type { Ailment, Buff } from './moves.ts'
import type { QuestReward } from './quests.ts'
import type { PublicPlayer, StarterId, TrainerId } from './save.ts'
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

export type BattleSource = { type: 'scan'; genome: Genome } | { type: 'grass' } | { type: 'trainer'; id: TrainerId }

export type ClientMessage =
  | { type: 'auth'; token: string }
  | { type: 'battle.start'; source: BattleSource }
  | { type: 'pvp.create' }
  | { type: 'pvp.join'; code: string }
  | { type: 'pvp.quick' }
  | { type: 'pvp.cancel' }
  /** Asks the opponent of the match that just ended for another. */
  | { type: 'pvp.rematch' }
  | { type: 'battle.action'; battleId: string; turn: number; action: Action }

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
  /** Which side of the event stream is you. */
  side: Side
  turn: number
  phase: 'choose' | 'replace' | 'over'
  you: { name: string; active: number; party: Array<Fighter & { maxHp: number }>; items: { potion: number; capsule: number } }
  foe: { name: string; active: FoeView; size: number; standing: number }
  actions: Action[]
  captureBlock: 'not_wild' | 'already_caught' | 'storage_full' | null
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
}

export type ServerMessage =
  | { type: 'ready'; player: PublicPlayer; battleId: string | null }
  | { type: 'pvp.waiting'; code: string | null }
  | { type: 'pvp.cancelled' }
  /** Your last opponent is asking for a rematch. */
  | { type: 'pvp.offer' }
  | { type: 'battle.state'; view: BattleView }
  | { type: 'battle.turn'; events: BattleEvent[]; view: BattleView }
  | { type: 'battle.end'; result: BattleResult; rewards: Rewards; player: PublicPlayer }
  | { type: 'error'; code: ErrorCode }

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
  | 'backup_invalid'
  | 'server_error'
