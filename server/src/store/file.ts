import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { upgradeSave, type PlayerSave } from '@qrm/shared'
import { GameError } from '../errors.ts'
import { isPlayerId, type Store } from './types.ts'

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
    const run = async () => {
      const draft = await this.get(id)
      if (!draft) throw new GameError('not_found')
      const result = change(draft)
      await this.write(draft)
      return result
    }
    const next = (this.queues.get(id) ?? Promise.resolve()).then(run, run)
    this.queues.set(id, next)
    const forget = () => {
      if (this.queues.get(id) === next) this.queues.delete(id)
    }
    next.then(forget, forget)
    return next
  }
}
