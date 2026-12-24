import { randomBytes } from 'node:crypto'
import {
  MAX_FRIENDS,
  MAX_PENDING_FRIENDS,
  cardFallbackCode,
  dexCounts,
  isPublicNameAllowed,
  type FriendScanResponse,
  type FriendStatus,
  type FriendsResponse,
  type PlayerSave,
  type PublicFriend,
  type PublicPlayer,
} from '@qrm/shared'
import { blockPlayer, isBlockedBetween, lookupCard } from './cards.ts'
import { GameError } from './errors.ts'
import { partyOf, publicPlayer } from './game.ts'
import type { Store } from './store/types.ts'

/** 12 random bytes (96 bits) in unpadded base64url = 16 chars. Independent of playerId and cardId. */
export function issueFriendHandle(): string {
  return randomBytes(12).toString('base64url')
}

function mutualCount(player: PlayerSave): number {
  let count = 0
  for (const entry of player.friends.list) if (entry.status === 'friend') count += 1
  return count
}

function removeRelation(player: PlayerSave, targetPlayerId: string) {
  player.friends.list = player.friends.list.filter((entry) => entry.playerId !== targetPlayerId)
}

/**
 * Records an explicit "Add Friend" action from a viewer on another player's trainer card.
 * One-way requests stay private to the viewer as 'pending' ("waiting for them to scan you").
 * Once both sides have pressed Add Friend on each other's card, both promote to mutual 'friend' (up to MAX_FRIENDS).
 * Also self-heals a stale one-sided 'friend' entry (e.g. if a previous remote remove write failed) by downgrading to 'pending'.
 */
export async function scanCardForFriend(
  store: Store,
  viewerId: string,
  cardId: string,
  now: number,
): Promise<FriendScanResponse> {
  const viewerSnap = await store.get(viewerId)
  if (!viewerSnap) throw new GameError('not_found')
  const { owner } = await lookupCard(store, viewerSnap, cardId)
  if (owner.id === viewerId) throw new GameError('card_unavailable')

  // Generate opaque handle before store.update so transaction retries remain idempotent.
  const freshHandle = issueFriendHandle()
  const step1 = await store.update(viewerId, (draft) => {
    const existing = draft.friends.list.find((entry) => entry.playerId === owner.id)
    if (existing) {
      return { wasFriend: existing.status === 'friend', player: publicPlayer(draft) }
    }
    const pendingEntries = draft.friends.list.filter((entry) => entry.status === 'pending')
    if (pendingEntries.length >= MAX_PENDING_FRIENDS) {
      const oldest = pendingEntries[0]
      if (oldest) draft.friends.list = draft.friends.list.filter((entry) => entry.playerId !== oldest.playerId)
    }
    draft.friends.list.push({ handle: freshHandle, playerId: owner.id, status: 'pending', addedAt: now })
    return { wasFriend: false, player: publicPlayer(draft) }
  })

  // Always verify the other side after our write (catches concurrent mutual adds AND stale one-sided 'friend').
  const latestOwner = await store.get(owner.id)
  const reciprocal =
    latestOwner && !isBlockedBetween(viewerSnap, latestOwner)
      ? latestOwner.friends.list.find((entry) => entry.playerId === viewerId)
      : undefined

  if (!reciprocal) {
    if (step1.wasFriend) {
      // Self-heal: previous removal failed to update our save, so downgrade back to pending to re-enter normal flow.
      const healedPlayer = await store.update(viewerId, (draft) => {
        const entry = draft.friends.list.find((item) => item.playerId === owner.id)
        if (entry && entry.status === 'friend') {
          entry.status = 'pending'
          entry.addedAt = now
        }
        return publicPlayer(draft)
      })
      return { status: 'pending', player: healedPlayer }
    }
    return { status: 'pending', player: step1.player }
  }

  if (step1.wasFriend && reciprocal.status === 'friend') {
    return { status: 'friend', player: step1.player }
  }

  // Promote the other player first, checking their 100-friend cap.
  const ownerPromotion = await store.update(owner.id, (draft) => {
    if (draft.card.blocked.includes(viewerId)) return { ok: false as const, reason: 'blocked' as const }
    const entry = draft.friends.list.find((item) => item.playerId === viewerId)
    if (!entry) return { ok: false as const, reason: 'missing' as const }
    if (entry.status === 'friend') return { ok: true as const, promotedNow: false }
    if (mutualCount(draft) >= MAX_FRIENDS) return { ok: false as const, reason: 'full' as const }
    entry.status = 'friend'
    entry.addedAt = now
    return { ok: true as const, promotedNow: true }
  })

  if (!ownerPromotion.ok) {
    if (step1.wasFriend) {
      const healedPlayer = await store.update(viewerId, (draft) => {
        const entry = draft.friends.list.find((item) => item.playerId === owner.id)
        if (entry && entry.status === 'friend') entry.status = 'pending'
        return publicPlayer(draft)
      })
      return { status: ownerPromotion.reason === 'full' ? 'full' : 'pending', player: healedPlayer }
    }
    return { status: ownerPromotion.reason === 'full' ? 'full' : 'pending', player: step1.player }
  }

  // Promote the viewer, checking their 100-friend cap; roll back owner promotion if viewer is full.
  const viewerPromotion = await store.update(viewerId, (draft) => {
    const entry = draft.friends.list.find((item) => item.playerId === owner.id)
    if (!entry) return { status: 'pending' as const, player: publicPlayer(draft) }
    if (entry.status === 'friend') return { status: 'friend' as const, player: publicPlayer(draft) }
    if (mutualCount(draft) >= MAX_FRIENDS) return { status: 'full' as const, player: publicPlayer(draft) }
    entry.status = 'friend'
    entry.addedAt = now
    return { status: 'friend' as const, player: publicPlayer(draft) }
  })

  if (viewerPromotion.status !== 'friend' && ownerPromotion.promotedNow) {
    await store
      .update(owner.id, (draft) => {
        const entry = draft.friends.list.find((item) => item.playerId === viewerId)
        if (entry && entry.status === 'friend') entry.status = 'pending'
      })
      .catch(() => {})
  }

  return viewerPromotion
}

/** Lists ONE page of mutual friends or pending scans, reading only the saves on that page. */
export async function listFriends(
  store: Store,
  viewer: PlayerSave,
  query: { tab: FriendStatus; page: number; pageSize: number },
): Promise<FriendsResponse> {
  const blocked = new Set(viewer.card.blocked)
  const visible = viewer.friends.list.filter((entry) => !blocked.has(entry.playerId))
  let friendCount = 0
  let pendingCount = 0
  const matching = []
  for (const entry of visible) {
    if (entry.status === 'friend') friendCount += 1
    else pendingCount += 1
    if (entry.status === query.tab) matching.push(entry)
  }

  matching.sort((a, b) => b.addedAt - a.addedAt)
  const total = matching.length
  const totalPages = Math.max(1, Math.ceil(total / query.pageSize))
  const page = Math.min(query.page, totalPages - 1)
  const slice = matching.slice(page * query.pageSize, (page + 1) * query.pageSize)

  const loaded = await Promise.all(slice.map((entry) => store.get(entry.playerId)))
  const friends: PublicFriend[] = []
  for (let i = 0; i < slice.length; i++) {
    const entry = slice[i]!
    const target = loaded[i]
    if (!target || isBlockedBetween(viewer, target)) continue
    if (entry.status === 'friend' && !target.friends.list.some((other) => other.playerId === viewer.id && other.status === 'friend')) {
      continue
    }
    const safeName = isPublicNameAllowed(target.name) ? target.name : null
    friends.push({
      handle: entry.handle,
      status: entry.status,
      name: safeName,
      fallbackCode: cardFallbackCode(target.card.id ?? entry.handle),
      dexCount: dexCounts(target.families).base,
      heroTitle: target.trainersBeaten.includes('towerGuardian'),
      seasonTitle: target.season.title,
      routeTitle: target.titles.at(-1)?.title ?? null,
      frame: target.season.frame,
      party: partyOf(target).map(({ genome, level }) => ({ genome, level })),
      paused: target.card.paused,
    })
  }

  return {
    tab: query.tab,
    page,
    pageSize: query.pageSize,
    total,
    friendCount,
    pendingCount,
    friends,
    acceptInvites: viewer.friends.acceptInvites,
  }
}

/** Removes a mutual friend (on both sides) or cancels a one-way pending scan. */
export async function removeFriend(store: Store, playerId: string, handle: string): Promise<PublicPlayer> {
  const { targetId, wasMutual, player } = await store.update(playerId, (draft) => {
    const index = draft.friends.list.findIndex((entry) => entry.handle === handle)
    if (index === -1) throw new GameError('friend_not_found')
    const [removed] = draft.friends.list.splice(index, 1)
    return { targetId: removed!.playerId, wasMutual: removed!.status === 'friend', player: publicPlayer(draft) }
  })

  if (wasMutual) {
    await store
      .update(targetId, (draft) => {
        removeRelation(draft, playerId)
      })
      .catch(() => {})
  }
  return player
}

/** Blocks a target player and simultaneously removes any friendship on both sides. */
export async function blockAndRemoveFriend(store: Store, viewerId: string, targetId: string): Promise<PublicPlayer> {
  const player = await store.update(viewerId, (draft) => {
    blockPlayer(draft, targetId)
    removeRelation(draft, targetId)
    return publicPlayer(draft)
  })
  await store
    .update(targetId, (draft) => {
      removeRelation(draft, viewerId)
    })
    .catch(() => {})
  return player
}

export function setAcceptInvites(player: PlayerSave, acceptInvites: boolean) {
  player.friends.acceptInvites = acceptInvites
}

/** Resolves an opaque friend handle to a verified mutual friend save (works even after card rotation). */
export async function resolveMutualFriend(store: Store, viewer: PlayerSave, handle: string): Promise<PlayerSave> {
  const entry = viewer.friends.list.find((item) => item.handle === handle && item.status === 'friend')
  if (!entry) throw new GameError('friend_not_found')
  const target = await store.get(entry.playerId)
  if (!target || isBlockedBetween(viewer, target)) throw new GameError('friend_not_found')
  const reciprocal = target.friends.list.some((item) => item.playerId === viewer.id && item.status === 'friend')
  if (!reciprocal) throw new GameError('friend_not_found')
  return target
}
