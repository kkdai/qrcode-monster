import type { Localized } from './family.ts'
import type { CardMonster } from './card.ts'
import type { CardFrameId, SeasonTierId } from './season.ts'

/** 12 random bytes in unpadded base64url = 96-bit opaque per-viewer handle (never a playerId). */
export const FRIEND_HANDLE_PATTERN = /^[A-Za-z0-9_-]{16}$/

export function isFriendHandle(value: unknown): value is string {
  return typeof value === 'string' && FRIEND_HANDLE_PATTERN.test(value)
}

export const MAX_FRIENDS = 100
export const MAX_PENDING_FRIENDS = 100
export const FRIEND_INVITE_TTL_MS = 60_000

export const EMOTE_IDS = [0, 1, 2, 3, 4, 5, 6, 7] as const
export type EmoteId = (typeof EMOTE_IDS)[number]
export const EMOTE_COUNT = EMOTE_IDS.length
export const EMOTE_COOLDOWN_MS = 3_000

export function isEmoteId(value: unknown): value is EmoteId {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < EMOTE_COUNT
}

export type FriendStatus = 'pending' | 'friend'

export interface FriendRelationSave {
  /** Opaque per-viewer handle sent to the client; never the target's internal playerId. */
  handle: string
  /** Internal target playerId (server-only, never serialized to clients). */
  playerId: string
  status: FriendStatus
  addedAt: number
}

export interface PlayerFriendsSave {
  acceptInvites: boolean
  list: FriendRelationSave[]
}

export interface PublicFriendsState {
  acceptInvites: boolean
  count: number
  pendingCount: number
}

/** Public friend entry shown in the Friends list. Never includes playerId, online status, or invite opt-out state. */
export interface PublicFriend {
  handle: string
  status: FriendStatus
  /** Filtered trainer name, or null when masked to localized "Trainer XXXX". */
  name: string | null
  fallbackCode: string
  dexCount: number
  heroTitle: boolean
  /** The most recently earned stamp route title. */
  routeTitle?: Localized | null
  seasonTitle?: SeasonTierId | null
  frame?: CardFrameId
  party: CardMonster[]
  paused: boolean
}

export function emptyFriendsSave(): PlayerFriendsSave {
  return { acceptInvites: true, list: [] }
}

export function publicFriendsState(friends: PlayerFriendsSave): PublicFriendsState {
  let count = 0
  let pendingCount = 0
  for (const entry of friends.list) {
    if (entry.status === 'friend') count += 1
    else pendingCount += 1
  }
  return { acceptInvites: friends.acceptInvites, count, pendingCount }
}
