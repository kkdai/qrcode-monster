import { Firestore } from '@google-cloud/firestore'
import { upgradeSave, type PlayerSave } from '@qrm/shared'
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
    const data = snapshot.data()
    return data ? upgradeSave(data) : null
  }

  async update<T>(id: string, change: (draft: PlayerSave) => T): Promise<T> {
    const ref = this.ref(id)
    return this.db.runTransaction(async (transaction) => {
      const raw = (await transaction.get(ref)).data()
      if (!raw) throw new GameError('not_found')
      const draft = upgradeSave(raw)
      const result = change(draft)
      transaction.set(ref, draft)
      return result
    })
  }
}
