import { randomBytes, randomUUID } from 'node:crypto'
import {
  CARD_ATTACK_DAILY_CAP,
  CARD_ATTACK_LOSE_COINS,
  CARD_ATTACK_WIN_COINS,
  CARD_DEFENSE_DAILY_COIN_CAP,
  CARD_DEFENSE_HOLD_COINS,
  CARD_DEFENSE_PARTICIPATE_COINS,
  CARD_PAIR_DAILY_REWARDS,
  MAX_BLOCKED_PLAYERS,
  PVP_LEVEL,
  applyQuestProgress,
  cardFallbackCode,
  dayOf,
  dexCounts,
  formatCardName,
  isCardId,
  isPublicNameAllowed,
  type PlayerSave,
  type PublicCard,
  type PublicPlayer,
  type QuestReward,
  type ReportReason,
  type TeamInit,
} from '@qrm/shared'
import { GameError } from './errors.ts'
import { partyOf, publicPlayer } from './game.ts'
import type { Store } from './store/types.ts'

/** 18 random bytes (144 bits) encoded as 24 unpadded base64url characters. Independent of playerId/token/backup. */
export function issueCardId(): string {
  return randomBytes(18).toString('base64url')
}

export function isBlockedBetween(a: PlayerSave, b: PlayerSave): boolean {
  return a.card.blocked.includes(b.id) || b.card.blocked.includes(a.id)
}

export function buildPublicCard(owner: PlayerSave, cardId: string, isSelf: boolean): PublicCard {
  const safeName = isPublicNameAllowed(owner.name) ? owner.name : null
  return {
    cardId,
    name: safeName,
    fallbackCode: cardFallbackCode(cardId),
    dexCount: dexCounts(owner.families).base,
    heroTitle: owner.trainersBeaten.includes('towerGuardian'),
    seasonTitle: owner.season.title,
    routeTitle: owner.titles.at(-1)?.title ?? null,
    frame: owner.season.frame,
    party: partyOf(owner).map(({ genome, level }) => ({ genome, level })),
    isSelf,
  }
}

/** Ensures the player has a valid public cardId in the separate cards collection. */
export async function ensureCard(store: Store, playerId: string): Promise<{ player: PublicPlayer; card: PublicCard }> {
  const existing = await store.get(playerId)
  if (!existing) throw new GameError('not_found')
  if (existing.card.id && (await store.getCardOwner(existing.card.id)) === playerId) {
    return { player: publicPlayer(existing), card: buildPublicCard(existing, existing.card.id, true) }
  }
  const candidate = existing.card.id ?? issueCardId()
  await store.putCard(candidate, playerId)
  const result = await store.update(playerId, (draft) => {
    if (!draft.card.id) draft.card.id = candidate
    return {
      cardId: draft.card.id,
      player: publicPlayer(draft),
      card: buildPublicCard(draft, draft.card.id, true),
    }
  })
  // If a concurrent request set a different cardId first, clean up the unused candidate mapping.
  if (result.cardId !== candidate) {
    await store.deleteCard(candidate).catch((error) => console.error('failed to delete unused card', candidate, error))
  }
  return { player: result.player, card: result.card }
}

/** Rotates to a brand-new cardId and immediately invalidates the old one. */
export async function rotateCard(store: Store, playerId: string): Promise<{ player: PublicPlayer; card: PublicCard }> {
  const nextId = issueCardId()
  await store.putCard(nextId, playerId)
  const { previousId, player, card } = await store.update(playerId, (draft) => {
    const old = draft.card.id
    draft.card.id = nextId
    return {
      previousId: old,
      player: publicPlayer(draft),
      card: buildPublicCard(draft, nextId, true),
    }
  })
  // Even if cleanup fails, lookup checks owner.card.id === cardId so the old id is already dead.
  if (previousId && previousId !== nextId) {
    await store.deleteCard(previousId).catch((error) => console.error('failed to delete retired card', previousId, error))
  }
  return { player, card }
}

export function setCardPaused(player: PlayerSave, paused: boolean) {
  player.card.paused = paused
}

/** Subtracts only the counts already displayed to the user so concurrent new challenges are preserved. */
export function ackDefense(player: PlayerSave, seen: { challenges: number; holds: number; coins: number }) {
  const def = player.card.defense
  def.unseenChallenges = Math.max(0, def.unseenChallenges - seen.challenges)
  def.unseenHolds = Math.max(0, def.unseenHolds - seen.holds)
  def.unseenCoins = Math.max(0, def.unseenCoins - seen.coins)
}

export function unblockAll(player: PlayerSave) {
  player.card.blocked = []
}

export function blockPlayer(player: PlayerSave, targetPlayerId: string) {
  if (player.id === targetPlayerId) throw new GameError('card_unavailable')
  player.friends.list = player.friends.list.filter((entry) => entry.playerId !== targetPlayerId)
  if (player.card.blocked.includes(targetPlayerId)) return
  if (player.card.blocked.length >= MAX_BLOCKED_PLAYERS) player.card.blocked.shift()
  player.card.blocked.push(targetPlayerId)
}

/**
 * Resolves a public cardId for a viewer.
 * Not found, rotated/stale, paused, and blocked (either direction) all return `card_unavailable` uniformly.
 */
export async function lookupCard(
  store: Store,
  viewer: PlayerSave,
  cardId: string,
): Promise<{ owner: PlayerSave; card: PublicCard }> {
  if (!isCardId(cardId)) throw new GameError('card_unavailable')
  const ownerId = await store.getCardOwner(cardId)
  if (!ownerId) throw new GameError('card_unavailable')
  const owner = await store.get(ownerId)
  if (!owner || owner.card.id !== cardId) throw new GameError('card_unavailable')
  const isSelf = owner.id === viewer.id
  if (!isSelf && (owner.card.paused || isBlockedBetween(viewer, owner))) {
    throw new GameError('card_unavailable')
  }
  const card = buildPublicCard(owner, cardId, isSelf)
  if (!isSelf) {
    const mine = viewer.friends.list.find((entry) => entry.playerId === owner.id)
    const theirs = owner.friends.list.find((entry) => entry.playerId === viewer.id)
    if (!mine) card.friendStatus = 'none'
    else if (mine.status === 'friend' && theirs?.status === 'friend') card.friendStatus = 'friend'
    else card.friendStatus = 'pending'
  }
  return { owner, card }
}

export async function fileCardReport(
  store: Store,
  reporter: PlayerSave,
  cardId: string,
  reason: ReportReason,
  now: number,
): Promise<void> {
  const { owner } = await lookupCard(store, reporter, cardId)
  if (owner.id === reporter.id) throw new GameError('card_unavailable')
  await store.addReport({
    id: randomUUID(),
    cardId,
    targetPlayerId: owner.id,
    reporterId: reporter.id,
    reason,
    createdAt: now,
  })
}

/** Clones the defender's party at Lv.25 with full HP, AI control, and no items/nicknames/monster IDs. */
export function cloneTeamFor(defender: PlayerSave, cardId: string): { team: TeamInit; fallbackCode?: string } {
  const allowed = isPublicNameAllowed(defender.name)
  const fallbackCode = allowed ? undefined : cardFallbackCode(cardId)
  const safeName = allowed ? defender.name : formatCardName(null, fallbackCode!, 'en')
  return {
    team: {
      name: safeName,
      ai: true,
      members: partyOf(defender).map(({ genome }, index) => ({
        id: `clone-${index}`,
        genome,
        level: PVP_LEVEL,
      })),
    },
    ...(fallbackCode ? { fallbackCode } : {}),
  }
}

/** Updates attacker's daily card rewards and quest progress inside store.update. */
export function settleCardAttack(
  attacker: PlayerSave,
  defenderId: string,
  outcome: 'win' | 'lose' | 'draw',
  superHits: number,
  now: number,
): { coins: number; quests: QuestReward | null } {
  const day = dayOf(now)
  if (attacker.card.attack.day !== day) {
    attacker.card.attack = { day, rewards: 0, byDefender: {} }
  }
  const pairCount = attacker.card.attack.byDefender[defenderId] ?? 0
  let coins = 0
  if (attacker.card.attack.rewards < CARD_ATTACK_DAILY_CAP && pairCount < CARD_PAIR_DAILY_REWARDS) {
    attacker.card.attack.rewards += 1
    attacker.card.attack.byDefender[defenderId] = pairCount + 1
    coins = outcome === 'win' ? CARD_ATTACK_WIN_COINS : CARD_ATTACK_LOSE_COINS
    attacker.coins += coins
  }
  const quests = applyQuestProgress(
    attacker,
    {
      ...(outcome === 'win' ? { win: 1 } : {}),
      ...(superHits > 0 ? { superHit: superHits } : {}),
    },
    day,
  )
  return { coins, quests }
}

/**
 * Updates ONLY the defender's defense log and coin reward inside store.update.
 * Daily counters reset across midnight, while unseen* persists until acknowledged.
 */
export function settleCardDefense(defender: PlayerSave, attackerId: string, held: boolean, now: number) {
  const day = dayOf(now)
  const defense = defender.card.defense
  if (defense.day !== day) {
    defense.day = day
    defense.challenges = 0
    defense.holds = 0
    defense.coins = 0
    defense.byAttacker = {}
  }
  defense.challenges += 1
  defense.unseenChallenges += 1
  if (held) {
    defense.holds += 1
    defense.unseenHolds += 1
  }
  const pairCount = defense.byAttacker[attackerId] ?? 0
  if (pairCount < CARD_PAIR_DAILY_REWARDS && defense.coins < CARD_DEFENSE_DAILY_COIN_CAP) {
    const base = held ? CARD_DEFENSE_HOLD_COINS : CARD_DEFENSE_PARTICIPATE_COINS
    const grant = Math.min(base, CARD_DEFENSE_DAILY_COIN_CAP - defense.coins)
    defense.byAttacker[attackerId] = pairCount + 1
    defense.coins += grant
    defense.unseenCoins += grant
    defender.coins += grant
  }
}
