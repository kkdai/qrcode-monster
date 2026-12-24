import { dayOf } from '@qrm/shared'
import type { Activity } from './game.ts'
import { STAT_FIELDS, type StatsDelta, type Store } from './store/types.ts'

export interface Stats {
  record(delta: StatsDelta, at?: number): void
  recordActivity(activity: Activity, at?: number): void
  flush(): Promise<void>
  close(): Promise<void>
}

export interface StatsOptions {
  store: Store
  flushMs: number
  now: () => number
}

/**
 * Buffers anonymous daily counters in memory and flushes periodically, on activity once past the
 * flush interval (since Cloud Run throttles idle CPUs), and on shutdown. Failed writes stay buffered.
 */
export class DailyStatsTracker implements Stats {
  private readonly store: Store
  private readonly flushMs: number
  private readonly now: () => number
  private readonly pending = new Map<string, StatsDelta>()
  private flushing: Promise<void> | null = null
  private lastFlushAt: number
  private timer: NodeJS.Timeout | undefined
  private closed = false

  constructor(options: StatsOptions) {
    this.store = options.store
    this.flushMs = options.flushMs
    this.now = options.now
    this.lastFlushAt = options.now()
    if (options.flushMs > 0) {
      this.timer = setInterval(() => void this.flush(), options.flushMs)
      this.timer.unref()
    }
  }

  record(delta: StatsDelta, at = this.now()) {
    const day = dayOf(at)
    if (!this.addPending(day, delta)) return
    if (!this.closed && !this.flushing && this.flushMs > 0 && at - this.lastFlushAt >= this.flushMs) {
      void this.flush()
    }
  }

  recordActivity(activity: Activity, at = this.now()) {
    if (!activity.active) return
    this.record(
      {
        activePlayers: 1,
        ...(activity.returnedNextDay ? { returnedNextDay: 1 } : {}),
      },
      at,
    )
  }

  flush(): Promise<void> {
    const next = this.flushing ? this.flushing.then(() => this.drain()) : this.drain()
    this.flushing = next
    return next.finally(() => {
      if (this.flushing === next) this.flushing = null
    })
  }

  async close(): Promise<void> {
    this.closed = true
    clearInterval(this.timer)
    this.timer = undefined
    await this.flush()
  }

  private addPending(day: string, delta: StatsDelta): boolean {
    let added = false
    let bucket = this.pending.get(day)
    for (const field of STAT_FIELDS) {
      const value = delta[field]
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue
      if (!bucket) {
        bucket = {}
        this.pending.set(day, bucket)
      }
      bucket[field] = (bucket[field] ?? 0) + Math.floor(value)
      added = true
    }
    return added
  }

  private async drain(): Promise<void> {
    if (this.pending.size === 0) return
    this.lastFlushAt = this.now()
    const batch = Array.from(this.pending.entries())
    this.pending.clear()
    for (const [day, delta] of batch) {
      try {
        await this.store.addStats(day, delta)
      } catch (error) {
        console.error('failed to flush stats', day, error)
        this.addPending(day, delta)
      }
    }
  }
}

export const noopStats: Stats = {
  record() {},
  recordActivity() {},
  async flush() {},
  async close() {},
}
