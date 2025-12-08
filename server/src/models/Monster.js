import db from '../database/index.js'

/**
 * Monster 模型
 * 使用資料庫抽象層，支援 SQLite 和 Firestore
 */
export class Monster {
  /**
   * 創建新怪獸
   * @param {string} playerId - 玩家 ID
   * @param {object} monsterData - 怪獸資料
   * @returns {Promise<object>} - 創建的怪獸
   */
  static async create(playerId, monsterData) {
    return db.createMonster({
      player_id: playerId,
      ...monsterData
    })
  }

  /**
   * 為怪獸添加技能
   * @param {string} monsterId - 怪獸 ID
   * @param {Array<number>} skillIds - 技能 ID 陣列
   * @returns {Promise<void>}
   */
  static async addSkills(monsterId, skillIds) {
    return db.addSkillsToMonster(monsterId, skillIds)
  }

  /**
   * 根據 ID 查找怪獸
   * @param {string} id - 怪獸 ID
   * @param {string} language - 語言代碼 (en, zh-TW, ja)
   * @returns {Promise<object|null>} - 怪獸對象（包含技能）
   */
  static async findById(id, language = 'zh-TW') {
    return db.getMonster(id, language)
  }

  /**
   * 獲取怪獸的技能列表
   * @param {string} monsterId - 怪獸 ID
   * @param {string} language - 語言代碼 (en, zh-TW, ja)
   * @returns {Promise<Array>} - 技能陣列
   */
  static async getSkills(monsterId, language = 'zh-TW') {
    return db.getSkills(monsterId, language)
  }

  /**
   * 根據玩家 ID 獲取所有怪獸
   * @param {string} playerId - 玩家 ID
   * @param {object} options - 查詢選項（排序、篩選等）
   * @returns {Promise<Array>} - 怪獸陣列
   */
  static async findByPlayerId(playerId, options = {}) {
    return db.getMonstersByPlayer(playerId, options)
  }

  /**
   * 檢查 QR 雜湊是否已被特定玩家掃描
   * @param {string} qrHash - QR 雜湊值
   * @param {string} playerId - 玩家 ID
   * @returns {Promise<boolean>} - 是否已被該玩家掃描
   */
  static async isQRHashScanned(qrHash, playerId) {
    return db.isQRScanned(qrHash, playerId)
  }

  /**
   * 記錄 QR 掃描
   * @param {string} playerId - 玩家 ID
   * @param {string} qrHash - QR 雜湊值
   * @returns {Promise<void>}
   */
  static async recordQRScan(playerId, qrHash) {
    return db.recordQRScan(playerId, qrHash)
  }

  /**
   * 更新怪獸資料
   * @param {string} id - 怪獸 ID
   * @param {object} updates - 要更新的欄位
   * @returns {Promise<object>} - 更新後的怪獸
   */
  static async update(id, updates) {
    return db.updateMonster(id, updates)
  }
}
