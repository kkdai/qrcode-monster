import {
  SEASON_BASE_RATING,
  SEASON_MIN_RATING,
  SEASON_PAIR_DAILY_CAP,
  SEASON_RECENT_LIMIT,
  computeSeasonDeltas,
  dayOf,
  frameRankOf,
  seasonEndsAt,
  seasonIdOf,
  seasonNumberOf,
  seasonRuleOfTimestamp,
  seasonTierDef,
  seasonTierOf,
  softResetRating,
  type PlayerSave,
  type PublicSeasonStatus,
  type Rewards,
  type SeasonClaimResponse,
  type SeasonRewardSnapshot,
  type SeasonSettlementPlan,
  type SeasonTierId,
} from '@qrm/shared'
import { GameError } from './errors.ts'
import { publicPlayer } from './game.ts'
import type { Store } from './store/types.ts'

function playedGames(s: Pick<PlayerSave['season'], 'wins' | 'losses' | 'draws'>): number {
  return s.wins + s.losses + s.draws
}

function effectiveRatingFor(player: PlayerSave, currentSeasonId: string): number {
  if (player.season.seasonId === currentSeasonId) return player.season.rating
  if (player.season.seasonId !== '') return softResetRating(player.season.rating)
  return SEASON_BASE_RATING
}

/**
 * Transitions a player's save into the current 4-week season if needed.
 * Preserves an unclaimed previous season snapshot (only when the player actually played >= 1 ranked match)
 * and applies a gentle soft reset toward SEASON_BASE_RATING.
 */
export function ensureCurrentSeason(draft: PlayerSave, now: number): void {
  const currentId = seasonIdOf(now)
  // Never backwards: a late retry carries the clock of the match it settles.
  if (draft.season.seasonId >= currentId) return

  if (
    draft.season.seasonId !== '' &&
    playedGames(draft.season) > 0 &&
    draft.season.claimedSeasonId !== draft.season.seasonId
  ) {
    draft.season.pendingReward = {
      seasonId: draft.season.seasonId,
      tier: seasonTierOf(draft.season.rating),
      rating: draft.season.rating,
      wins: draft.season.wins,
      losses: draft.season.losses,
      draws: draft.season.draws,
    }
  }

  const nextRating = draft.season.seasonId !== '' ? softResetRating(draft.season.rating) : SEASON_BASE_RATING
  draft.season.seasonId = currentId
  draft.season.rating = nextRating
  draft.season.peakRating = nextRating
  draft.season.wins = 0
  draft.season.losses = 0
  draft.season.draws = 0
}

/** Plans deterministic rating deltas & pair-cap check from both players' saves BEFORE mutating either save. */
export function planSeasonSettlement(input: {
  battleId: string
  now: number
  players: readonly [PlayerSave, PlayerSave]
  outcomes: readonly ['win' | 'lose' | 'draw', 'win' | 'lose' | 'draw']
  bothDisconnected: boolean
}): SeasonSettlementPlan {
  const seasonId = seasonIdOf(input.now)
  const day = dayOf(input.now)
  const [pA, pB] = input.players
  const countA = pA.season.pairDay === day ? (pA.season.pairCounts[pB.id] ?? 0) : 0
  const countB = pB.season.pairDay === day ? (pB.season.pairCounts[pA.id] ?? 0) : 0
  const pairUsedBefore = Math.max(countA, countB)

  if (input.bothDisconnected) {
    return {
      battleId: input.battleId,
      seasonId,
      day,
      players: [pA.id, pB.id],
      outcomes: input.outcomes,
      deltas: [0, 0],
      counted: false,
      reason: 'both_disconnected',
      pairUsedBefore,
    }
  }
  if (pairUsedBefore >= SEASON_PAIR_DAILY_CAP) {
    return {
      battleId: input.battleId,
      seasonId,
      day,
      players: [pA.id, pB.id],
      outcomes: input.outcomes,
      deltas: [0, 0],
      counted: false,
      reason: 'pair_cap',
      pairUsedBefore,
    }
  }

  const ratingA = effectiveRatingFor(pA, seasonId)
  const ratingB = effectiveRatingFor(pB, seasonId)
  const deltas = computeSeasonDeltas(ratingA, ratingB, input.outcomes[0])
  return {
    battleId: input.battleId,
    seasonId,
    day,
    players: [pA.id, pB.id],
    outcomes: input.outcomes,
    deltas,
    counted: true,
    pairUsedBefore,
  }
}

/**
 * Applies one side of a pre-computed SeasonSettlementPlan onto `draft`.
 * Deduplicated by `battleId` in `draft.season.recentBattles`, so transaction retries or resends never double-apply.
 */
export function applySeasonSettlement(
  draft: PlayerSave,
  side: 0 | 1,
  plan: SeasonSettlementPlan,
  now: number,
): NonNullable<Rewards['season']> {
  const result = () => ({
    seasonId: plan.seasonId,
    counted: plan.counted,
    ...(plan.reason ? { reason: plan.reason } : {}),
    delta: plan.deltas[side],
    rating: draft.season.rating,
    tier: seasonTierOf(draft.season.rating),
    pairUsed: Math.min(SEASON_PAIR_DAILY_CAP, plan.pairUsedBefore + (plan.counted ? 1 : 0)),
    pairMax: SEASON_PAIR_DAILY_CAP,
  })
  if (draft.season.recentBattles.includes(plan.battleId)) return result()

  ensureCurrentSeason(draft, now)
  draft.season.recentBattles.push(plan.battleId)
  while (draft.season.recentBattles.length > SEASON_RECENT_LIMIT) draft.season.recentBattles.shift()

  const outcome = plan.outcomes[side]
  const tally = outcome === 'win' ? 'wins' : outcome === 'lose' ? 'losses' : 'draws'

  // A retry that arrives after the player moved to a new season belongs to the finished one.
  if (draft.season.seasonId > plan.seasonId) {
    const pending = draft.season.pendingReward
    if (plan.counted && pending?.seasonId === plan.seasonId) {
      pending.rating = Math.max(SEASON_MIN_RATING, pending.rating + plan.deltas[side])
      pending.tier = seasonTierOf(pending.rating)
      pending[tally] += 1
    }
    return result()
  }

  // Likewise a retry from an earlier day must not wipe today's pair counts.
  if (plan.day > draft.season.pairDay) {
    draft.season.pairDay = plan.day
    draft.season.pairCounts = {}
  }

  if (plan.counted) {
    const opponentId = plan.players[side === 0 ? 1 : 0]
    if (plan.day === draft.season.pairDay) {
      draft.season.pairCounts[opponentId] = (draft.season.pairCounts[opponentId] ?? 0) + 1
    }
    draft.season.rating = Math.max(SEASON_MIN_RATING, draft.season.rating + plan.deltas[side])
    draft.season.peakRating = Math.max(draft.season.peakRating, draft.season.rating)
    draft.season[tally] += 1
  }
  return result()
}

/** `applySeasonSettlement` for the live write, which also notes that the other save still has to follow. */
export function settleSeasonSide(draft: PlayerSave, side: 0 | 1, plan: SeasonSettlementPlan, now: number) {
  const result = applySeasonSettlement(draft, side, plan, now)
  if (plan.counted && !draft.season.owed.some((entry) => entry.plan.battleId === plan.battleId)) {
    draft.season.owed.push({ plan, at: now })
  }
  return result
}

function claimableSnapshotOf(player: PlayerSave, currentSeasonId: string): SeasonRewardSnapshot | null {
  const pending = player.season.pendingReward
  if (pending && player.season.claimedSeasonId !== pending.seasonId) return pending
  const s = player.season
  if (s.seasonId !== '' && s.seasonId !== currentSeasonId && playedGames(s) > 0 && s.claimedSeasonId !== s.seasonId) {
    return {
      seasonId: s.seasonId,
      tier: seasonTierOf(s.rating),
      rating: s.rating,
      wins: s.wins,
      losses: s.losses,
      draws: s.draws,
    }
  }
  return null
}

/** Builds public season overview + any claimable end-of-season cosmetic reward for `player`. */
export function seasonStatusFor(player: PlayerSave, now: number): PublicSeasonStatus {
  const currentId = seasonIdOf(now)
  const rule = seasonRuleOfTimestamp(now)
  const inCurrent = player.season.seasonId === currentId
  const rating = effectiveRatingFor(player, currentId)
  const wins = inCurrent ? player.season.wins : 0
  const losses = inCurrent ? player.season.losses : 0
  const draws = inCurrent ? player.season.draws : 0
  const claim = claimableSnapshotOf(player, currentId)
  return {
    seasonId: currentId,
    seasonNumber: seasonNumberOf(now),
    endsAt: seasonEndsAt(now),
    rule: rule.id,
    rating,
    tier: seasonTierOf(rating),
    wins,
    losses,
    draws,
    played: wins + losses + draws > 0,
    title: player.season.title,
    frame: player.season.frame,
    claimable: claim ? { ...claim, frame: seasonTierDef(claim.tier).frame } : null,
  }
}

/** Claims the finished season's cosmetic rewards (title + card frame) at most once and soft-resets for the new season. */
export async function claimSeasonReward(store: Store, playerId: string, now: number): Promise<SeasonClaimResponse> {
  const currentId = seasonIdOf(now)
  const snap = await store.get(playerId)
  if (!snap) throw new GameError('not_found')
  if (!claimableSnapshotOf(snap, currentId)) {
    return { claimed: false, reward: null, player: publicPlayer(snap) }
  }

  return store.update(playerId, (draft) => {
    const claim = claimableSnapshotOf(draft, currentId)
    if (!claim) return { claimed: false, reward: null, player: publicPlayer(draft) }
    const def = seasonTierDef(claim.tier)
    draft.season.claimedSeasonId = claim.seasonId
    draft.season.pendingReward = null
    if (!draft.season.unlockedFrames.includes(def.frame)) {
      draft.season.unlockedFrames.push(def.frame)
    }
    if (frameRankOf(def.frame) >= frameRankOf(draft.season.frame)) {
      draft.season.frame = def.frame
    }
    const bestTitleRank = (t: SeasonTierId | null) => (t ? frameRankOf(seasonTierDef(t).frame) : -1)
    if (bestTitleRank(claim.tier) >= bestTitleRank(draft.season.title)) {
      draft.season.title = claim.tier
    }
    ensureCurrentSeason(draft, now)
    return {
      claimed: true,
      reward: { ...claim, frame: def.frame },
      player: publicPlayer(draft),
    }
  })
}

interface PendingSettlement {
  plan: SeasonSettlementPlan
  now: number
  done: [boolean, boolean]
}

/**
 * Retries one-sided ranked settlement failures so one player gaining rating while the other's save
 * transiently fails never leaves the pair permanently inconsistent. Both sides deduplicate by battleId.
 */
export class SeasonSettler {
  private readonly store: Store
  private readonly pending = new Map<string, PendingSettlement>()
  private timer: NodeJS.Timeout | undefined

  constructor(store: Store, retryMs = 2_000) {
    this.store = store
    if (retryMs > 0) {
      this.timer = setInterval(() => void this.retryAll(), retryMs)
      this.timer.unref()
    }
  }

  pendingCount() {
    return this.pending.size
  }

  /**
   * Call once both live writes have settled either way. A side that failed is retried until it lands;
   * once both hold the result, the notes in their saves are dropped.
   */
  async track(plan: SeasonSettlementPlan, now: number, done: [boolean, boolean]) {
    if (!done[0] && !done[1]) return
    this.pending.set(plan.battleId, { plan, now, done: [done[0], done[1]] })
    await this.retry(plan.battleId)
  }

  /** Picks up what `player`'s opponents are still owed, including from before a restart. */
  async replayFromSave(player: PlayerSave): Promise<void> {
    for (const { plan, at } of player.season.owed) {
      if (this.pending.has(plan.battleId)) continue
      const mine = plan.players[0] === player.id ? 0 : 1
      this.pending.set(plan.battleId, { plan, now: at, done: [mine === 0, mine === 1] })
    }
    await this.retryAll(player.id)
  }

  /** Retries any pending ranked settlement involving `playerId` (or all pending when omitted). */
  async retryAll(playerId?: string): Promise<void> {
    for (const [battleId, entry] of [...this.pending.entries()]) {
      if (playerId && !entry.plan.players.includes(playerId)) continue
      await this.retry(battleId)
    }
  }

  private async retry(battleId: string) {
    const entry = this.pending.get(battleId)
    if (!entry) return
    for (const side of [0, 1] as const) {
      if (entry.done[side]) continue
      try {
        await this.store.update(entry.plan.players[side], (draft) => {
          applySeasonSettlement(draft, side, entry.plan, entry.now)
        })
        entry.done[side] = true
      } catch (error) {
        console.error('failed to retry season settlement', battleId, error)
      }
    }
    if (!entry.done[0] || !entry.done[1]) return
    try {
      for (const id of entry.plan.players) {
        await this.store.update(id, (draft) => {
          draft.season.owed = draft.season.owed.filter((owed) => owed.plan.battleId !== battleId)
        })
      }
      this.pending.delete(battleId)
    } catch (error) {
      console.error('failed to clear season settlement', battleId, error)
    }
  }

  async close(): Promise<void> {
    clearInterval(this.timer)
    this.timer = undefined
    await this.retryAll()
  }
}
