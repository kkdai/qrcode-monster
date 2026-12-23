import type { PlayerSave } from '@qrm/shared'

export interface Store {
  create(player: PlayerSave): Promise<void>
  get(id: string): Promise<PlayerSave | null>
  /**
   * Atomically reads, mutates and writes one player. Throwing from `change` writes nothing.
   * `change` may run more than once, so it must only touch its draft.
   */
  update<T>(id: string, change: (draft: PlayerSave) => T): Promise<T>
}

export const isPlayerId = (id: string) => /^[0-9a-f]{32}$/.test(id)
