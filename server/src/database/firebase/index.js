import { DatabaseInterface } from '../interface.js'
import { initFirestore } from './config.js'
import { FieldValue } from 'firebase-admin/firestore'
import { v4 as uuidv4 } from 'uuid'

/**
 * Firestore 資料庫實作
 * 適用於 Cloud Run 生產環境
 */
export default class FirestoreDB extends DatabaseInterface {
  constructor() {
    super()
    this.db = null
  }

  async initialize() {
    this.db = initFirestore()
    console.log('✅ Firestore database ready')
  }

  async close() {
    // Firestore 不需要明確關閉連線
    console.log('ℹ️  Firestore connection managed by Firebase Admin SDK')
  }

  // ===== Player 操作 =====

  async getPlayer(id) {
    const doc = await this.db.collection('players').doc(id).get()
    if (!doc.exists) return null
    return { id: doc.id, ...doc.data() }
  }

  async createPlayer(data) {
    const id = data.id || uuidv4()
    const playerData = {
      username: data.username,
      email: data.email || null,
      password_hash: data.password_hash || null,
      coins: data.coins || 0,
      level: data.level || 1,
      exp: data.exp || 0,
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp()
    }

    await this.db.collection('players').doc(id).set(playerData)
    return this.getPlayer(id)
  }

  async updatePlayer(id, data) {
    const updateData = {
      ...data,
      updated_at: FieldValue.serverTimestamp()
    }

    await this.db.collection('players').doc(id).update(updateData)
    return this.getPlayer(id)
  }

  async addCoins(playerId, amount) {
    const playerRef = this.db.collection('players').doc(playerId)
    await playerRef.update({
      coins: FieldValue.increment(amount),
      updated_at: FieldValue.serverTimestamp()
    })
    return this.getPlayer(playerId)
  }

  // ===== Monster 操作 =====

  async getMonster(id, language = 'zh-TW') {
    const doc = await this.db.collection('monsters').doc(id).get()
    if (!doc.exists) return null

    const monster = { id: doc.id, ...doc.data() }
    monster.skills = await this.getSkills(id, language)

    return monster
  }

  async getMonstersByPlayer(playerId, options = {}) {
    let query = this.db.collection('monsters').where('player_id', '==', playerId)

    // 元素篩選
    if (options.element) {
      query = query.where('element', '==', options.element)
    }

    // 稀有度篩選
    if (options.rarity) {
      query = query.where('rarity', '==', options.rarity)
    }

    // 收藏篩選
    if (options.favorite) {
      query = query.where('is_favorite', '==', true)
    }

    // 排序
    const sortBy = options.sortBy || 'created_at'
    const sortOrder = options.sortOrder === 'ASC' ? 'asc' : 'desc'
    query = query.orderBy(sortBy, sortOrder)

    const snapshot = await query.get()
    const monsters = []

    const language = options.language || 'zh-TW'
    for (const doc of snapshot.docs) {
      const monster = { id: doc.id, ...doc.data() }
      monster.skills = await this.getSkills(doc.id, language)
      monsters.push(monster)
    }

    return monsters
  }

  async createMonster(data) {
    const id = data.id || uuidv4()
    const monsterData = {
      player_id: data.player_id,
      qr_hash: data.qr_hash,
      name: data.name,
      element: data.element,
      rarity: data.rarity,
      level: data.level || 1,
      exp: data.exp || 0,
      hp: data.hp,
      max_hp: data.max_hp,
      atk: data.atk,
      def: data.def,
      mp: data.mp,
      max_mp: data.max_mp,
      evolution_stage: data.evolution_stage || 0,
      is_favorite: data.is_favorite || false,
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp()
    }

    await this.db.collection('monsters').doc(id).set(monsterData)
    return this.getMonster(id)
  }

  async updateMonster(id, data) {
    const updateData = {
      ...data,
      updated_at: FieldValue.serverTimestamp()
    }

    await this.db.collection('monsters').doc(id).update(updateData)
    return this.getMonster(id)
  }

  // ===== QR Code 操作 =====

  async isQRScanned(qrHash, playerId) {
    // 使用複合文檔 ID: qrHash_playerId
    const docId = `${qrHash}_${playerId}`
    const doc = await this.db.collection('scanned_qrs').doc(docId).get()
    return doc.exists
  }

  async recordQRScan(playerId, qrHash) {
    // 使用複合文檔 ID: qrHash_playerId
    const docId = `${qrHash}_${playerId}`
    await this.db.collection('scanned_qrs').doc(docId).set({
      qr_hash: qrHash,
      player_id: playerId,
      scanned_at: FieldValue.serverTimestamp()
    })
  }

  // ===== Skill 操作 =====

  async getSkills(monsterId, language = 'zh-TW') {
    // 從 monster_skills 子集合取得技能 IDs
    const skillsSnapshot = await this.db
      .collection('monsters').doc(monsterId)
      .collection('skills').get()

    if (skillsSnapshot.empty) {
      return []
    }

    const skills = []

    for (const doc of skillsSnapshot.docs) {
      const skillData = doc.data()
      const skillId = skillData.skill_id

      // 取得技能基本資料
      const skillDoc = await this.db.collection('skills').doc(String(skillId)).get()

      if (skillDoc.exists) {
        const skill = skillDoc.data()

        // 取得翻譯
        const translationDoc = await this.db
          .collection('skills').doc(String(skillId))
          .collection('translations').doc(language).get()

        if (translationDoc.exists) {
          const translation = translationDoc.data()
          skills.push({
            id: skillId,
            ...skill,
            name: translation.name,
            description: translation.description,
            skill_level: skillData.skill_level || 1
          })
        } else {
          skills.push({
            id: skillId,
            ...skill,
            skill_level: skillData.skill_level || 1
          })
        }
      }
    }

    return skills
  }

  async addSkillsToMonster(monsterId, skillIds) {
    if (!skillIds || skillIds.length === 0) {
      return
    }

    const batch = this.db.batch()
    const monsterRef = this.db.collection('monsters').doc(monsterId)

    for (const skillId of skillIds) {
      if (skillId) {
        const skillRef = monsterRef.collection('skills').doc(String(skillId))
        batch.set(skillRef, {
          skill_id: skillId,
          skill_level: 1
        })
      }
    }

    await batch.commit()
  }

  async getSkillTranslation(skillId, language) {
    const doc = await this.db
      .collection('skills').doc(String(skillId))
      .collection('translations').doc(language).get()

    if (!doc.exists) return null
    return doc.data()
  }

  // ===== Monster Name 操作 =====

  async getMonsterName(element, nameIndex, language) {
    const doc = await this.db
      .collection('monster_names')
      .doc(`${element}_${nameIndex}_${language}`)
      .get()

    if (!doc.exists) return null
    return doc.data().name
  }

  // ===== 交易支援 =====

  async runTransaction(callback) {
    return this.db.runTransaction(async (transaction) => {
      return callback(transaction)
    })
  }
}
