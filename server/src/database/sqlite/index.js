import Database from 'better-sqlite3'
import { DatabaseInterface } from '../interface.js'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import { v4 as uuidv4 } from 'uuid'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

/**
 * SQLite 資料庫實作
 * 適用於本地開發環境
 */
export default class SQLiteDB extends DatabaseInterface {
  constructor() {
    super()
    this.db = null
  }

  async initialize() {
    const dbPath = join(__dirname, '../../../database/game.db')
    this.db = new Database(dbPath)
    this.db.pragma('foreign_keys = ON')
    console.log(`✅ SQLite initialized: ${dbPath}`)
  }

  async close() {
    if (this.db) {
      this.db.close()
      console.log('✅ SQLite connection closed')
    }
  }

  // ===== Player 操作 =====

  async getPlayer(id) {
    const stmt = this.db.prepare('SELECT * FROM players WHERE id = ?')
    return stmt.get(id)
  }

  async createPlayer(data) {
    const id = data.id || uuidv4()

    // 先檢查玩家是否已存在
    const existing = await this.getPlayer(id)
    if (existing) {
      return existing
    }

    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO players (id, username, email, password_hash, coins, level, exp)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)

    stmt.run(
      id,
      data.username,
      data.email || null,
      data.password_hash || null,
      data.coins || 0,
      data.level || 1,
      data.exp || 0
    )

    return this.getPlayer(id)
  }

  async updatePlayer(id, data) {
    const allowedFields = ['username', 'email', 'coins', 'level', 'exp', 'password_hash']
    const fields = []
    const values = []

    for (const [key, value] of Object.entries(data)) {
      if (allowedFields.includes(key)) {
        fields.push(`${key} = ?`)
        values.push(value)
      }
    }

    if (fields.length === 0) {
      return this.getPlayer(id)
    }

    values.push(id)
    const stmt = this.db.prepare(`
      UPDATE players
      SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `)

    stmt.run(...values)
    return this.getPlayer(id)
  }

  async addCoins(playerId, amount) {
    const stmt = this.db.prepare(`
      UPDATE players
      SET coins = coins + ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `)

    stmt.run(amount, playerId)
    return this.getPlayer(playerId)
  }

  // ===== Monster 操作 =====

  async getMonster(id, language = 'zh-TW') {
    const stmt = this.db.prepare('SELECT * FROM monsters WHERE id = ?')
    const monster = stmt.get(id)

    if (monster) {
      monster.skills = await this.getSkills(id, language)
    }

    return monster
  }

  async getMonstersByPlayer(playerId, options = {}) {
    let query = 'SELECT * FROM monsters WHERE player_id = ?'
    const params = [playerId]

    // 元素篩選
    if (options.element) {
      query += ' AND element = ?'
      params.push(options.element)
    }

    // 稀有度篩選
    if (options.rarity) {
      query += ' AND rarity = ?'
      params.push(options.rarity)
    }

    // 收藏篩選
    if (options.favorite) {
      query += ' AND is_favorite = 1'
    }

    // 排序
    const sortBy = options.sortBy || 'created_at'
    const sortOrder = options.sortOrder || 'DESC'
    query += ` ORDER BY ${sortBy} ${sortOrder}`

    const stmt = this.db.prepare(query)
    const monsters = stmt.all(...params)

    // 為每個怪獸添加技能
    const language = options.language || 'zh-TW'
    for (const monster of monsters) {
      monster.skills = await this.getSkills(monster.id, language)
    }

    return monsters
  }

  async createMonster(data) {
    const id = data.id || uuidv4()

    const stmt = this.db.prepare(`
      INSERT INTO monsters (
        id, player_id, qr_hash, name, element, rarity,
        level, exp, hp, max_hp, atk, def, mp, max_mp,
        evolution_stage, is_favorite
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    stmt.run(
      id,
      data.player_id,
      data.qr_hash,
      data.name,
      data.element,
      data.rarity,
      data.level || 1,
      data.exp || 0,
      data.hp,
      data.max_hp,
      data.atk,
      data.def,
      data.mp,
      data.max_mp,
      data.evolution_stage || 0,
      data.is_favorite ? 1 : 0
    )

    return this.getMonster(id)
  }

  async updateMonster(id, data) {
    const allowedFields = [
      'name', 'level', 'exp', 'hp', 'max_hp',
      'atk', 'def', 'mp', 'max_mp',
      'evolution_stage', 'is_favorite'
    ]

    const fields = []
    const values = []

    for (const [key, value] of Object.entries(data)) {
      if (allowedFields.includes(key)) {
        fields.push(`${key} = ?`)
        values.push(value)
      }
    }

    if (fields.length === 0) {
      return this.getMonster(id)
    }

    values.push(id)
    const stmt = this.db.prepare(`
      UPDATE monsters
      SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `)

    stmt.run(...values)
    return this.getMonster(id)
  }

  // ===== QR Code 操作 =====

  async isQRScanned(qrHash, playerId) {
    const stmt = this.db.prepare('SELECT COUNT(*) as count FROM scanned_qrs WHERE qr_hash = ? AND player_id = ?')
    const result = stmt.get(qrHash, playerId)
    return result.count > 0
  }

  async recordQRScan(playerId, qrHash) {
    const stmt = this.db.prepare(`
      INSERT INTO scanned_qrs (qr_hash, player_id)
      VALUES (?, ?)
    `)

    stmt.run(qrHash, playerId)
  }

  // ===== Skill 操作 =====

  async getSkills(monsterId, language = 'zh-TW') {
    const stmt = this.db.prepare(`
      SELECT
        s.id,
        s.element,
        s.type,
        s.power,
        s.mp_cost,
        ms.skill_level,
        COALESCE(st.name, s.name) as name,
        COALESCE(st.description, s.description) as description
      FROM monster_skills ms
      JOIN skills s ON ms.skill_id = s.id
      LEFT JOIN skill_translations st ON s.id = st.skill_id AND st.language = ?
      WHERE ms.monster_id = ?
    `)

    return stmt.all(language, monsterId)
  }

  async addSkillsToMonster(monsterId, skillIds) {
    if (!skillIds || skillIds.length === 0) {
      return
    }

    const stmt = this.db.prepare(`
      INSERT INTO monster_skills (monster_id, skill_id, skill_level)
      VALUES (?, ?, 1)
    `)

    for (const skillId of skillIds) {
      if (skillId) {
        stmt.run(monsterId, skillId)
      }
    }
  }

  async getSkillTranslation(skillId, language) {
    const stmt = this.db.prepare(`
      SELECT name, description
      FROM skill_translations
      WHERE skill_id = ? AND language = ?
    `)

    return stmt.get(skillId, language)
  }

  // ===== Monster Name 操作 =====

  async getMonsterName(element, nameIndex, language) {
    const stmt = this.db.prepare(`
      SELECT name FROM monster_name_translations
      WHERE element = ? AND name_index = ? AND language = ?
    `)

    const result = stmt.get(element, nameIndex, language)
    return result ? result.name : null
  }

  // ===== 交易支援 =====

  async runTransaction(callback) {
    const transaction = this.db.transaction(callback)
    return transaction()
  }
}
