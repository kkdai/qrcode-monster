import { Firestore } from '@google-cloud/firestore'
import type { PlayerSave } from '@qrm/shared'
import { GameError } from '../errors.ts'
import { isPlayerId, type Store } from './types.ts'

export class FirestoreStore implements Store {
  private readonly db: Firestore

  constructor(db: Firestore) {
    this.db = db
  }

  static open(databaseId: string) {
    return new FirestoreStore(new Firestore({ databaseId }))
  }

  private ref(id: string) {
    if (!isPlayerId(id)) throw new GameError('not_found')
    return this.db.collection('players').doc(id)
  }

  async create(player: PlayerSave) {
    await this.ref(player.id).create(player)
  }

  async get(id: string): Promise<PlayerSave | null> {
    if (!isPlayerId(id)) return null
    const snapshot = await this.ref(id).get()
    return (snapshot.data() as PlayerSave | undefined) ?? null
  }

  async update<T>(id: string, change: (draft: PlayerSave) => T): Promise<T> {
    const ref = this.ref(id)
    return this.db.runTransaction(async (transaction) => {
      const draft = (await transaction.get(ref)).data() as PlayerSave | undefined
      if (!draft) throw new GameError('not_found')
      const result = change(draft)
      transaction.set(ref, draft)
      return result
    })
  }
}
