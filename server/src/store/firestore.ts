import { FieldValue, Firestore } from '@google-cloud/firestore'
import { isCardId, upgradeSave, type PlayerSave, type RaidDamageEntry, type RaidWeekRecord } from '@qrm/shared'
import { GameError } from '../errors.ts'
import {
  STAT_FIELDS,
  emptyRaidRecord,
  isPlayerId,
  isStatsDay,
  mergeRaidEntries,
  normalizeRaidRecord,
  normalizeStats,
  serializeRaidRecord,
  type CardReport,
  type DailyStats,
  type StatsDelta,
  type Store,
} from './types.ts'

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

  async getStats(day: string): Promise<DailyStats | null> {
    if (!isStatsDay(day)) return null
    const snapshot = await this.db.collection('stats').doc(day).get()
    const data = snapshot.data()
    return data ? normalizeStats(data as Record<string, unknown>) : null
  }

  async addStats(day: string, delta: StatsDelta): Promise<void> {
    if (!isStatsDay(day)) throw new GameError('bad_request')
    const patch: Record<string, FieldValue> = {}
    for (const field of STAT_FIELDS) {
      const value = delta[field]
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        patch[field] = FieldValue.increment(Math.floor(value))
      }
    }
    if (Object.keys(patch).length === 0) return
    await this.db.collection('stats').doc(day).set(patch, { merge: true })
  }

  async putCard(cardId: string, playerId: string): Promise<void> {
    if (!isCardId(cardId) || !isPlayerId(playerId)) throw new GameError('bad_request')
    await this.db.collection('cards').doc(cardId).set({ playerId })
  }

  async getCardOwner(cardId: string): Promise<string | null> {
    if (!isCardId(cardId)) return null
    const snapshot = await this.db.collection('cards').doc(cardId).get()
    const data = snapshot.data() as { playerId?: unknown } | undefined
    return typeof data?.playerId === 'string' && isPlayerId(data.playerId) ? data.playerId : null
  }

  async deleteCard(cardId: string): Promise<void> {
    if (!isCardId(cardId)) return
    await this.db.collection('cards').doc(cardId).delete()
  }

  async addReport(report: CardReport): Promise<void> {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(report.id)) throw new GameError('bad_request')
    await this.db.collection('reports').doc(report.id).create(report)
  }

  async listReports(): Promise<CardReport[]> {
    const snapshot = await this.db.collection('reports').get()
    return snapshot.docs.map((doc) => doc.data() as CardReport)
  }

  async getRaid(weekId: string): Promise<RaidWeekRecord | null> {
    if (!isStatsDay(weekId)) return null
    const snapshot = await this.db.collection('raids').doc(weekId).get()
    const data = snapshot.data()
    return data ? normalizeRaidRecord(weekId, data as Record<string, unknown>, 0) : null
  }

  async applyRaidBatch(weekId: string, maxHp: number, entries: readonly RaidDamageEntry[], now: number): Promise<RaidWeekRecord> {
    if (!isStatsDay(weekId)) throw new GameError('bad_request')
    const ref = this.db.collection('raids').doc(weekId)
    return this.db.runTransaction(async (transaction) => {
      const raw = (await transaction.get(ref)).data()
      const record = raw ? normalizeRaidRecord(weekId, raw as Record<string, unknown>, maxHp) : emptyRaidRecord(weekId, maxHp)
      mergeRaidEntries(record, entries, now)
      transaction.set(ref, serializeRaidRecord(record))
      return structuredClone(record)
    })
  }
}
