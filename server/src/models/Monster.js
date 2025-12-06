import db from '../utils/database.js'
import { v4 as uuidv4 } from 'uuid'

export class Monster {
  /**
   * 创建新怪物
   * @param {string} playerId - 玩家 ID
   * @param {object} monsterData - 怪物数据
   * @returns {object} - 创建的怪物
   */
  static create(playerId, monsterData) {
    const id = uuidv4()

    const stmt = db.prepare(`
      INSERT INTO monsters (
        id, player_id, qr_hash, name, element, rarity,
        level, exp, hp, max_hp, atk, def, mp, max_mp,
        evolution_stage, is_favorite
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    stmt.run(
      id,
      playerId,
      monsterData.qr_hash,
      monsterData.name,
      monsterData.element,
      monsterData.rarity,
      monsterData.level || 1,
      monsterData.exp || 0,
      monsterData.hp,
      monsterData.max_hp,
      monsterData.atk,
      monsterData.def,
      monsterData.mp,
      monsterData.max_mp,
      monsterData.evolution_stage || 0,
      monsterData.is_favorite ? 1 : 0
    )

    return Monster.findById(id)
  }

  /**
   * 为怪物添加技能
   * @param {string} monsterId - 怪物 ID
   * @param {Array<number>} skillIds - 技能 ID 数组
   */
  static addSkills(monsterId, skillIds) {
    if (!skillIds || skillIds.length === 0) {
      return
    }

    const stmt = db.prepare(`
      INSERT INTO monster_skills (monster_id, skill_id, skill_level)
      VALUES (?, ?, 1)
    `)

    for (const skillId of skillIds) {
      if (skillId) {
        stmt.run(monsterId, skillId)
      }
    }
  }

  /**
   * 根据 ID 查找怪物
   * @param {string} id - 怪物 ID
   * @param {string} language - 语言代码 (en, zh-TW, ja)
   * @returns {object|null} - 怪物对象（包含技能）
   */
  static findById(id, language = 'zh-TW') {
    const stmt = db.prepare('SELECT * FROM monsters WHERE id = ?')
    const monster = stmt.get(id)

    if (monster) {
      monster.skills = Monster.getSkills(id, language)
    }

    return monster
  }

  /**
   * 获取怪物的技能列表
   * @param {string} monsterId - 怪物 ID
   * @param {string} language - 语言代码 (en, zh-TW, ja)
   * @returns {Array} - 技能数组
   */
  static getSkills(monsterId, language = 'zh-TW') {
    const stmt = db.prepare(`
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

  /**
   * 根据玩家 ID 获取所有怪物
   * @param {string} playerId - 玩家 ID
   * @param {object} options - 查询选项（排序、筛选等）
   * @returns {Array} - 怪物数组
   */
  static findByPlayerId(playerId, options = {}) {
    let query = 'SELECT * FROM monsters WHERE player_id = ?'
    const params = [playerId]

    // 元素筛选
    if (options.element) {
      query += ' AND element = ?'
      params.push(options.element)
    }

    // 稀有度筛选
    if (options.rarity) {
      query += ' AND rarity = ?'
      params.push(options.rarity)
    }

    // 收藏筛选
    if (options.favorite) {
      query += ' AND is_favorite = 1'
    }

    // 排序
    const sortBy = options.sortBy || 'created_at'
    const sortOrder = options.sortOrder || 'DESC'
    query += ` ORDER BY ${sortBy} ${sortOrder}`

    const stmt = db.prepare(query)
    const monsters = stmt.all(...params)

    // 为每个怪物添加技能
    const language = options.language || 'zh-TW'
    for (const monster of monsters) {
      monster.skills = Monster.getSkills(monster.id, language)
    }

    return monsters
  }

  /**
   * 检查 QR 哈希是否已被扫描
   * @param {string} qrHash - QR 哈希值
   * @returns {boolean} - 是否已存在
   */
  static isQRHashScanned(qrHash) {
    const stmt = db.prepare('SELECT COUNT(*) as count FROM scanned_qrs WHERE qr_hash = ?')
    const result = stmt.get(qrHash)
    return result.count > 0
  }

  /**
   * 记录 QR 扫描
   * @param {string} playerId - 玩家 ID
   * @param {string} qrHash - QR 哈希值
   */
  static recordQRScan(playerId, qrHash) {
    const stmt = db.prepare(`
      INSERT INTO scanned_qrs (qr_hash, player_id)
      VALUES (?, ?)
    `)

    stmt.run(qrHash, playerId)
  }

  /**
   * 更新怪物数据
   * @param {string} id - 怪物 ID
   * @param {object} updates - 要更新的字段
   * @returns {object} - 更新后的怪物
   */
  static update(id, updates) {
    const allowedFields = [
      'name', 'level', 'exp', 'hp', 'max_hp',
      'atk', 'def', 'mp', 'max_mp',
      'evolution_stage', 'is_favorite'
    ]

    const fields = []
    const values = []

    for (const [key, value] of Object.entries(updates)) {
      if (allowedFields.includes(key)) {
        fields.push(`${key} = ?`)
        values.push(value)
      }
    }

    if (fields.length === 0) {
      return Monster.findById(id)
    }

    values.push(id)
    const stmt = db.prepare(`
      UPDATE monsters
      SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `)

    stmt.run(...values)
    return Monster.findById(id)
  }

  /**
   * 删除怪物
   * @param {string} id - 怪物 ID
   * @returns {boolean} - 是否删除成功
   */
  static delete(id) {
    const stmt = db.prepare('DELETE FROM monsters WHERE id = ?')
    const result = stmt.run(id)
    return result.changes > 0
  }

  /**
   * 获取玩家怪物总数
   * @param {string} playerId - 玩家 ID
   * @returns {number} - 怪物数量
   */
  static countByPlayerId(playerId) {
    const stmt = db.prepare('SELECT COUNT(*) as count FROM monsters WHERE player_id = ?')
    const result = stmt.get(playerId)
    return result.count
  }

  /**
   * 获取玩家按稀有度统计的怪物数量
   * @param {string} playerId - 玩家 ID
   * @returns {object} - 稀有度统计
   */
  static getStatsByRarity(playerId) {
    const stmt = db.prepare(`
      SELECT rarity, COUNT(*) as count
      FROM monsters
      WHERE player_id = ?
      GROUP BY rarity
    `)

    const results = stmt.all(playerId)
    const stats = {
      common: 0,
      rare: 0,
      epic: 0,
      legendary: 0,
    }

    for (const result of results) {
      stats[result.rarity] = result.count
    }

    return stats
  }
}
