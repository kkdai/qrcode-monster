import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { upgradeSave, type PlayerSave } from '@qrm/shared'
import { GameError } from '../errors.ts'
import {
  STAT_FIELDS,
  emptyStats,
  isPlayerId,
  isStatsDay,
  normalizeStats,
  type DailyStats,
  type StatsDelta,
  type Store,
} from './types.ts'

export class FileStore implements Store {
  private readonly dir: string
  private readonly queues = new Map<string, Promise<unknown>>()

  constructor(dir: string) {
    this.dir = dir
  }

  private path(id: string) {
    if (!isPlayerId(id)) throw new GameError('not_found')
    return join(this.dir, `${id}.json`)
  }

  private statsDir() {
    return join(this.dir, 'stats')
  }

  private statsPath(day: string) {
    if (!isStatsDay(day)) throw new GameError('bad_request')
    return join(this.statsDir(), `${day}.json`)
  }

  private enqueue<T>(key: string, run: () => Promise<T>): Promise<T> {
    const next = (this.queues.get(key) ?? Promise.resolve()).then(run, run)
    this.queues.set(key, next)
    const forget = () => {
      if (this.queues.get(key) === next) this.queues.delete(key)
    }
    next.then(forget, forget)
    return next
  }

  private async write(player: PlayerSave) {
    await mkdir(this.dir, { recursive: true })
    const temp = `${this.path(player.id)}.${randomUUID()}.tmp`
    await writeFile(temp, JSON.stringify(player))
    await rename(temp, this.path(player.id))
  }

  async create(player: PlayerSave) {
    await this.write(player)
  }

  async get(id: string): Promise<PlayerSave | null> {
    if (!isPlayerId(id)) return null
    try {
      return upgradeSave(JSON.parse(await readFile(this.path(id), 'utf8')))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
  }

  update<T>(id: string, change: (draft: PlayerSave) => T): Promise<T> {
    return this.enqueue(id, async () => {
      const draft = await this.get(id)
      if (!draft) throw new GameError('not_found')
      const result = change(draft)
      await this.write(draft)
      return result
    })
  }

  async getStats(day: string): Promise<DailyStats | null> {
    if (!isStatsDay(day)) return null
    try {
      return normalizeStats(JSON.parse(await readFile(this.statsPath(day), 'utf8')) as Record<string, unknown>)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
  }

  addStats(day: string, delta: StatsDelta): Promise<void> {
    const file = this.statsPath(day)
    return this.enqueue(`stats:${day}`, async () => {
      const current = (await this.getStats(day)) ?? emptyStats()
      let changed = false
      for (const field of STAT_FIELDS) {
        const value = delta[field]
        if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
          current[field] += Math.floor(value)
          changed = true
        }
      }
      if (!changed) return
      await mkdir(this.statsDir(), { recursive: true })
      const temp = `${file}.${randomUUID()}.tmp`
      await writeFile(temp, JSON.stringify(current))
      await rename(temp, file)
    })
  }
}
