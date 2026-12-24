import {
  RAID_DAILY_ATTEMPTS,
  RAID_MAX_TRACKED_PLAYERS,
  applyQuestProgress,
  dayOf,
  previousWeekIdFromId,
  raidBossLevelFor,
  raidBossOf,
  raidBossOfWeekId,
  raidMaxHp,
  raidRewardFor,
  raidTitleFor,
  statsOf,
  weekEndsAt,
  weekIdOf,
  weekNumberOf,
  type PlayerSave,
  type PublicRaidStatus,
  type QuestReward,
  type RaidClaimResponse,
  type RaidDamageEntry,
  type RaidWeekRecord,
  type TeamInit,
} from '@qrm/shared'
import { GameError } from './errors.ts'
import { partyOf, publicPlayer } from './game.ts'
import { emptyRaidRecord, type Store } from './store/types.ts'

const FLUSH_BATCH_SIZE = 50

export interface RaidCoordinatorOptions {
  store: Store
  flushMs: number
  now?: () => number
}

export interface LiveRaidSummary {
  weekId: string
  maxHp: number
  totalDamage: number
  hp: number
  participants: number
  defeated: boolean
}

/**
 * Accumulates per-player cumulative weekly raid totals in memory and flushes in batches to the Store.
 * Each player's save is the single source of truth; merging uses `max(old, new)` per playerId,
 * making resends, retries after write failure, and crash replays naturally idempotent without battleId logs.
 */
export class RaidCoordinator {
  private readonly store: Store
  private readonly now: () => number
  private readonly cached = new Map<string, RaidWeekRecord>()
  private readonly loading = new Map<string, Promise<RaidWeekRecord>>()
  private readonly pending = new Map<string, Map<string, number>>()
  private readonly flushing = new Map<string, Promise<void>>()
  private timer: NodeJS.Timeout | undefined

  constructor({ store, flushMs, now = Date.now }: RaidCoordinatorOptions) {
    this.store = store
    this.now = now
    if (flushMs > 0) {
      this.timer = setInterval(() => void this.flush(), flushMs)
      this.timer.unref()
    }
  }

  /** Loads or initializes a week's shared raid record (scaling maxHp from `weekId`'s own previous week). */
  async ensureWeek(weekId: string): Promise<RaidWeekRecord> {
    const hit = this.cached.get(weekId)
    if (hit) return hit
    const inflight = this.loading.get(weekId)
    if (inflight) return inflight
    const load = (async () => {
      const existing = await this.store.getRaid(weekId)
      if (existing) {
        this.cached.set(weekId, existing)
        return existing
      }
      const prevId = previousWeekIdFromId(weekId)
      const prev = prevId !== weekId ? await this.store.getRaid(prevId) : null
      const maxHp = raidMaxHp(prev?.participants ?? 0)
      const created = emptyRaidRecord(weekId, maxHp)
      this.cached.set(weekId, created)
      return created
    })()
    this.loading.set(weekId, load)
    try {
      return await load
    } finally {
      this.loading.delete(weekId)
    }
  }

  /** Computes the live effective summary combining persisted per-player totals + in-memory pending updates. */
  effectiveSummary(weekId: string, base: RaidWeekRecord): LiveRaidSummary {
    let totalDamage = base.totalDamage
    let extraPlayers = 0
    const queue = this.pending.get(weekId)
    if (queue) {
      for (const [playerId, dmg] of queue.entries()) {
        if (dmg <= 0) continue
        const prev = base.byPlayer[playerId] ?? 0
        if (prev === 0) {
          if (base.participants + extraPlayers >= RAID_MAX_TRACKED_PLAYERS) continue
          totalDamage += dmg
          extraPlayers += 1
        } else if (dmg > prev) {
          totalDamage += dmg - prev
        }
      }
    }
    const hp = Math.max(0, base.maxHp - totalDamage)
    return {
      weekId,
      maxHp: base.maxHp,
      totalDamage,
      hp,
      participants: base.participants + extraPlayers,
      defeated: hp === 0,
    }
  }

  /**
   * Queues one player's persisted cumulative weekly damage in memory via max(old, new).
   * Immediately flushes when pending players reach FLUSH_BATCH_SIZE or when the Titan is defeated.
   */
  async recordDamage(weekId: string, entry: RaidDamageEntry): Promise<LiveRaidSummary> {
    const base = await this.ensureWeek(weekId)
    const dmg = Number.isFinite(entry.damage) && entry.damage > 0 ? Math.floor(entry.damage) : 0
    const persisted = base.byPlayer[entry.playerId] ?? 0
    if (dmg > persisted) {
      const queue = this.pending.get(weekId)
      const queued = queue?.get(entry.playerId) ?? 0
      const liveParticipants = this.effectiveSummary(weekId, base).participants
      if (persisted === 0 && queued === 0 && liveParticipants >= RAID_MAX_TRACKED_PLAYERS) {
        console.error(
          `raid weekly participant cap (${RAID_MAX_TRACKED_PLAYERS}) reached for ${weekId}; player ${entry.playerId} keeps local save for reward claim`,
        )
      } else if (dmg > queued) {
        if (queue) {
          queue.set(entry.playerId, dmg)
        } else {
          this.pending.set(weekId, new Map([[entry.playerId, dmg]]))
        }
      }
    }
    const summary = this.effectiveSummary(weekId, base)
    const pendingCount = this.pending.get(weekId)?.size ?? 0
    if (pendingCount >= FLUSH_BATCH_SIZE || (pendingCount > 0 && summary.defeated)) {
      void this.flushWeek(weekId)
    }
    return summary
  }

  /** Replays the player's persisted weekly cumulative damage (including any unclaimed prior week) on login/status. */
  async replayFromSave(player: PlayerSave): Promise<void> {
    const targets: Array<{ weekId: string; damage: number }> = []
    if (player.raid.weekId && player.raid.damage > 0) {
      targets.push({ weekId: player.raid.weekId, damage: player.raid.damage })
    }
    if (player.raid.unclaimed && player.raid.unclaimed.damage > 0) {
      targets.push(player.raid.unclaimed)
    }
    for (const item of targets) {
      const base = await this.ensureWeek(item.weekId)
      if ((base.byPlayer[player.id] ?? 0) >= item.damage) continue
      await this.recordDamage(item.weekId, { playerId: player.id, damage: item.damage })
    }
  }

  /** Flushes all pending raid totals for one week. Keeps entries queued on write failure for safe retry. */
  async flushWeek(weekId: string): Promise<void> {
    const existing = this.flushing.get(weekId)
    if (existing) return existing
    const run = this.drainWeek(weekId)
    this.flushing.set(weekId, run)
    try {
      await run
    } finally {
      if (this.flushing.get(weekId) === run) this.flushing.delete(weekId)
    }
  }

  private async drainWeek(weekId: string): Promise<void> {
    const queue = this.pending.get(weekId)
    if (!queue || queue.size === 0) return
    const base = await this.ensureWeek(weekId)
    const batch: RaidDamageEntry[] = [...queue.entries()].map(([playerId, damage]) => ({ playerId, damage }))
    try {
      const saved = await this.store.applyRaidBatch(weekId, base.maxHp, batch, this.now())
      this.cached.set(weekId, saved)
      if (saved.overflowed) {
        console.error(
          `raid weekly document ${weekId} reached max tracked players (${RAID_MAX_TRACKED_PLAYERS}); sharding required to track more players in shared HP`,
        )
      }
      for (const { playerId, damage } of batch) {
        if ((queue.get(playerId) ?? 0) <= damage) queue.delete(playerId)
      }
      if (queue.size === 0) this.pending.delete(weekId)
    } catch (error) {
      console.error('failed to flush raid damage', weekId, error)
    }
  }

  async flush(): Promise<void> {
    const weeks = [...this.pending.keys()]
    await Promise.all(weeks.map((weekId) => this.flushWeek(weekId)))
  }

  async close(): Promise<void> {
    clearInterval(this.timer)
    this.timer = undefined
    await this.flush()
  }

  /** Builds the public weekly raid status and any claimable reward for `viewer`. */
  async statusFor(viewer: PlayerSave, now = this.now()): Promise<PublicRaidStatus> {
    await this.replayFromSave(viewer)
    const currentWeekId = weekIdOf(now)
    const boss = raidBossOf(weekNumberOf(now))
    const base = await this.ensureWeek(currentWeekId)
    const live = this.effectiveSummary(currentWeekId, base)
    const today = dayOf(now)
    const attemptsUsed = viewer.raid.day === today ? viewer.raid.attempts : 0
    const myDamage = viewer.raid.weekId === currentWeekId ? viewer.raid.damage : 0
    const claimable = await this.findClaimable(viewer, currentWeekId, live)

    return {
      weekId: currentWeekId,
      endsAt: weekEndsAt(now),
      element: boss.element,
      genome: boss.genome,
      maxHp: live.maxHp,
      hp: live.hp,
      totalDamage: live.totalDamage,
      participants: live.participants,
      defeated: live.defeated,
      myDamage,
      attemptsUsed,
      attemptsMax: RAID_DAILY_ATTEMPTS,
      claimable,
    }
  }

  private async findClaimable(
    viewer: PlayerSave,
    currentWeekId: string,
    currentLive: LiveRaidSummary,
  ): Promise<PublicRaidStatus['claimable']> {
    // 1. Carried-over unclaimed previous week takes priority.
    const carried = viewer.raid.unclaimed
    if (carried && carried.damage > 0 && viewer.raid.claimedWeekId !== carried.weekId) {
      await this.flushWeek(carried.weekId)
      const rec = await this.ensureWeek(carried.weekId)
      const live = this.effectiveSummary(carried.weekId, rec)
      const boss = raidBossOfWeekId(carried.weekId)
      const reward = raidRewardFor(live.defeated, boss.element)
      return {
        weekId: carried.weekId,
        defeated: live.defeated,
        element: reward.element,
        coins: reward.coins,
        shards: reward.shards,
        title: raidTitleFor(carried.damage, live.maxHp),
      }
    }

    // 2. Otherwise check the player's latest participated week (either ended or already defeated).
    const { weekId, damage, claimedWeekId } = viewer.raid
    if (!weekId || damage <= 0 || claimedWeekId === weekId) return null
    if (weekId === currentWeekId) {
      if (!currentLive.defeated) return null
      const boss = raidBossOfWeekId(weekId)
      const reward = raidRewardFor(true, boss.element)
      return {
        weekId,
        defeated: true,
        element: reward.element,
        coins: reward.coins,
        shards: reward.shards,
        title: raidTitleFor(damage, currentLive.maxHp),
      }
    }
    await this.flushWeek(weekId)
    const rec = await this.ensureWeek(weekId)
    const live = this.effectiveSummary(weekId, rec)
    const boss = raidBossOfWeekId(weekId)
    const reward = raidRewardFor(live.defeated, boss.element)
    return {
      weekId,
      defeated: live.defeated,
      element: reward.element,
      coins: reward.coins,
      shards: reward.shards,
      title: raidTitleFor(damage, live.maxHp),
    }
  }

  /** Claims the player's pending raid reward at most once (idempotent on retries). */
  async claimReward(playerId: string, now = this.now()): Promise<RaidClaimResponse> {
    const snap = await this.store.get(playerId)
    if (!snap) throw new GameError('not_found')
    await this.replayFromSave(snap)
    const currentWeekId = weekIdOf(now)
    const currentBase = await this.ensureWeek(currentWeekId)
    const currentLive = this.effectiveSummary(currentWeekId, currentBase)
    const claimable = await this.findClaimable(snap, currentWeekId, currentLive)
    if (!claimable) {
      return { claimed: false, reward: null, player: publicPlayer(snap) }
    }

    return this.store.update(playerId, (draft) => {
      const fromCarried = draft.raid.unclaimed?.weekId === claimable.weekId
      const fromLatest = draft.raid.weekId === claimable.weekId && draft.raid.damage > 0
      if (draft.raid.claimedWeekId === claimable.weekId || (!fromCarried && !fromLatest)) {
        return { claimed: false, reward: null, player: publicPlayer(draft) }
      }
      draft.raid.claimedWeekId = claimable.weekId
      draft.raid.lastTitle = claimable.title
      if (fromCarried) draft.raid.unclaimed = null
      draft.coins += claimable.coins
      draft.shards[claimable.element] += claimable.shards
      return { claimed: true, reward: claimable, player: publicPlayer(draft) }
    })
  }
}

/** Builds the player's raid party: full HP, no items, WITH equipped gear and 5th-move loadout active. */
export function raidPlayerTeam(player: PlayerSave): TeamInit {
  return {
    name: player.name,
    members: partyOf(player).map(({ id, genome, level, nickname, gear, moves }) => ({
      id,
      genome,
      level,
      hp: statsOf(genome, level).hp,
      ...(gear ? { gear } : {}),
      ...(moves ? { moves } : {}),
      ...(nickname ? { nickname } : {}),
    })),
  }
}

/** Builds the weekly raid Titan team scaled to the challenger's party level with shared HP. */
export function raidBossTeam(weekNumber: number, partyMaxLevel: number, remainingHp: number, maxHp: number): TeamInit {
  const boss = raidBossOf(weekNumber)
  return {
    name: 'raid',
    ai: true,
    members: [
      {
        id: `raid-${weekNumber}`,
        genome: boss.genome,
        level: raidBossLevelFor(partyMaxLevel),
        hp: Math.max(1, remainingHp),
        maxHp,
        trait: null,
        moves: boss.moves,
      },
    ],
  }
}

/**
 * Updates the player's raid attempt counter, weekly cumulative damage, and quest progress.
 * Guarded by `lastBattleId` so store.update transaction retries or resends never double-count.
 */
export function settlePlayerRaid(
  draft: PlayerSave,
  weekId: string,
  battleId: string,
  damage: number,
  defeated: boolean,
  superHits: number,
  now: number,
): { quests: QuestReward | null; weeklyDamage: number } {
  if (draft.raid.lastBattleId === battleId) {
    return { quests: null, weeklyDamage: draft.raid.weekId === weekId ? draft.raid.damage : 0 }
  }
  draft.raid.lastBattleId = battleId

  const day = dayOf(now)
  if (draft.raid.day !== day) {
    draft.raid.day = day
    draft.raid.attempts = 0
  }
  draft.raid.attempts += 1

  if (draft.raid.weekId !== weekId) {
    // Preserve an unclaimed prior week before switching to the new week.
    if (draft.raid.weekId && draft.raid.damage > 0 && draft.raid.claimedWeekId !== draft.raid.weekId) {
      draft.raid.unclaimed = { weekId: draft.raid.weekId, damage: draft.raid.damage }
    }
    draft.raid.weekId = weekId
    draft.raid.damage = 0
  }

  const dealt = Math.max(0, Math.floor(damage))
  if (dealt > 0) draft.raid.damage += dealt

  const quests = applyQuestProgress(
    draft,
    {
      ...(defeated ? { win: 1 } : {}),
      ...(superHits > 0 ? { superHit: superHits } : {}),
    },
    day,
  )
  return { quests, weeklyDamage: draft.raid.damage }
}
