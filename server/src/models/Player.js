import db from '../database/index.js'

/**
 * Player 模型
 * 使用資料庫抽象層，支援 SQLite 和 Firestore
 */
export class Player {
  /**
   * 創建新玩家
   * @param {object} playerData - 玩家資料
   * @returns {Promise<object>} - 創建的玩家
   */
  static async create({ username, email, password_hash }) {
    return db.createPlayer({
      username,
      email,
      password_hash,
      coins: 0,
      level: 1,
      exp: 0
    })
  }

  /**
   * 根據 ID 查找玩家
   * @param {string} id - 玩家 ID
   * @returns {Promise<object|null>} - 玩家對象
   */
  static async findById(id) {
    return db.getPlayer(id)
  }

  /**
   * 更新玩家資料
   * @param {string} id - 玩家 ID
   * @param {object} updates - 要更新的欄位
   * @returns {Promise<object>} - 更新後的玩家
   */
  static async update(id, updates) {
    return db.updatePlayer(id, updates)
  }

  /**
   * 增加玩家金幣
   * @param {string} id - 玩家 ID
   * @param {number} amount - 金幣數量
   * @returns {Promise<object>} - 更新後的玩家
   */
  static async addCoins(id, amount) {
    return db.addCoins(id, amount)
  }

  /**
   * 創建或獲取預設玩家（用於開發測試）
   * @returns {Promise<object>} - 玩家對象
   */
  static async getOrCreateDefault() {
    const defaultId = 'default-player'
    let player = await db.getPlayer(defaultId)

    if (!player) {
      player = await db.createPlayer({
        id: defaultId,
        username: 'demo_player',
        email: 'demo@qrmonster.com',
        password_hash: 'demo',
        coins: 0,
        level: 1,
        exp: 0
      })
      console.log('✨ Created default player:', defaultId)
    }

    return player
  }
}
