import db from '../utils/database.js'
import { v4 as uuidv4 } from 'uuid'

export class Player {
  /**
   * 创建新玩家
   * @param {object} playerData - 玩家数据
   * @returns {object} - 创建的玩家
   */
  static create({ username, email, password_hash }) {
    const id = uuidv4()
    const stmt = db.prepare(`
      INSERT INTO players (id, username, email, password_hash, coins, level, exp)
      VALUES (?, ?, ?, ?, 0, 1, 0)
    `)

    stmt.run(id, username, email, password_hash)

    return Player.findById(id)
  }

  /**
   * 根据 ID 查找玩家
   * @param {string} id - 玩家 ID
   * @returns {object|null} - 玩家对象
   */
  static findById(id) {
    const stmt = db.prepare('SELECT * FROM players WHERE id = ?')
    return stmt.get(id)
  }

  /**
   * 根据用户名查找玩家
   * @param {string} username - 用户名
   * @returns {object|null} - 玩家对象
   */
  static findByUsername(username) {
    const stmt = db.prepare('SELECT * FROM players WHERE username = ?')
    return stmt.get(username)
  }

  /**
   * 根据邮箱查找玩家
   * @param {string} email - 邮箱
   * @returns {object|null} - 玩家对象
   */
  static findByEmail(email) {
    const stmt = db.prepare('SELECT * FROM players WHERE email = ?')
    return stmt.get(email)
  }

  /**
   * 更新玩家数据
   * @param {string} id - 玩家 ID
   * @param {object} updates - 要更新的字段
   * @returns {object} - 更新后的玩家
   */
  static update(id, updates) {
    const allowedFields = ['username', 'email', 'coins', 'level', 'exp']
    const fields = []
    const values = []

    for (const [key, value] of Object.entries(updates)) {
      if (allowedFields.includes(key)) {
        fields.push(`${key} = ?`)
        values.push(value)
      }
    }

    if (fields.length === 0) {
      return Player.findById(id)
    }

    values.push(id)
    const stmt = db.prepare(`
      UPDATE players
      SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `)

    stmt.run(...values)
    return Player.findById(id)
  }

  /**
   * 增加玩家金币
   * @param {string} id - 玩家 ID
   * @param {number} amount - 金币数量
   * @returns {object} - 更新后的玩家
   */
  static addCoins(id, amount) {
    const stmt = db.prepare(`
      UPDATE players
      SET coins = coins + ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `)

    stmt.run(amount, id)
    return Player.findById(id)
  }

  /**
   * 创建或获取默认玩家（用于开发测试）
   * @returns {object} - 玩家对象
   */
  static getOrCreateDefault() {
    const defaultUsername = 'demo_player'
    let player = Player.findByUsername(defaultUsername)

    if (!player) {
      player = Player.create({
        username: defaultUsername,
        email: 'demo@qrmonster.com',
        password_hash: 'demo', // 实际应用中应该使用加密
      })
      console.log('✨ Created default player:', defaultUsername)
    }

    return player
  }
}
