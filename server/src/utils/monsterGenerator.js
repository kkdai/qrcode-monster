import { hashToRandom, hashToIndex } from './qrHash.js'
import db from './database.js'

// 元素类型
const ELEMENTS = ['fire', 'water', 'electric', 'wood']

// 稀有度配置
const RARITY_CONFIG = {
  common: {
    probability: 0.60,
    statRange: [50, 100],
    growth: 1.0,
    skillCount: 1,
    name: 'common'
  },
  rare: {
    probability: 0.30,
    statRange: [80, 150],
    growth: 1.2,
    skillCount: 2,
    name: 'rare'
  },
  epic: {
    probability: 0.08,
    statRange: [120, 200],
    growth: 1.5,
    skillCount: 3,
    name: 'epic'
  },
  legendary: {
    probability: 0.02,
    statRange: [180, 300],
    growth: 2.0,
    skillCount: 4,
    name: 'legendary'
  },
}

// 怪物名称库（按元素分类）
const MONSTER_NAMES = {
  fire: [
    '火球兽', '炎龙', '焚天凤凰', '烈焰虎', '火焰精灵',
    '炽热狮', '熔岩巨兽', '火神', '赤炎狐', '火焰鸟'
  ],
  water: [
    '水滴兽', '水龟', '海龙王', '冰霜鲸', '水精灵',
    '波浪海豚', '深海巨兽', '水神', '蓝鳞鱼', '寒冰鸟'
  ],
  electric: [
    '雷鸟', '闪电兽', '雷霆龙', '电光鼠', '雷电精灵',
    '闪电豹', '雷暴狮', '雷神', '电磁蜥', '极光鸟'
  ],
  wood: [
    '木精灵', '森林鹿', '大地巨龟', '藤蔓蛇', '草木精灵',
    '翡翠虎', '古树守护者', '木神', '绿叶兔', '花仙鸟'
  ],
}

/**
 * 根据概率计算稀有度
 * @param {number} random - 随机数 (0-1)
 * @returns {string} - 稀有度名称
 */
function calculateRarity(random) {
  let cumulative = 0

  for (const [rarity, config] of Object.entries(RARITY_CONFIG)) {
    cumulative += config.probability
    if (random <= cumulative) {
      return rarity
    }
  }

  return 'common' // 默认返回普通
}

/**
 * 生成属性值
 * @param {number} min - 最小值
 * @param {number} max - 最大值
 * @param {number} random - 随机数 (0-1)
 * @returns {number} - 属性值
 */
function generateStat(min, max, random) {
  return Math.floor(min + random * (max - min))
}

/**
 * 根据元素和名称索引获取怪物名称（支持多语言）
 * @param {string} element - 元素类型
 * @param {number} nameIndex - 名称索引
 * @param {string} language - 语言代码 (en, zh-TW, ja)
 * @returns {string} - 怪物名称
 */
function getMonsterName(element, nameIndex, language = 'zh-TW') {
  try {
    const stmt = db.prepare(`
      SELECT name FROM monster_name_translations
      WHERE element = ? AND name_index = ? AND language = ?
    `)

    const result = stmt.get(element, nameIndex, language)

    // 如果找不到翻译，返回默认中文名称
    if (!result) {
      return MONSTER_NAMES[element][nameIndex]
    }

    return result.name
  } catch (error) {
    console.error('Error fetching monster name:', error)
    return MONSTER_NAMES[element][nameIndex]
  }
}

/**
 * 根据 QR 哈希生成怪物数据
 * @param {string} qrHash - QR Code 的哈希值
 * @param {string} language - 语言代码 (en, zh-TW, ja)
 * @returns {object} - 怪物数据
 */
export function generateMonster(qrHash, language = 'zh-TW') {
  // 使用哈希的不同部分生成不同属性
  const elementIndex = hashToIndex(qrHash, ELEMENTS.length, 0)
  const element = ELEMENTS[elementIndex]

  // 计算稀有度
  const rarityRandom = hashToRandom(qrHash, 1)
  const rarity = calculateRarity(rarityRandom)
  const rarityConfig = RARITY_CONFIG[rarity]

  // 生成属性值
  const [minStat, maxStat] = rarityConfig.statRange
  const hpRandom = hashToRandom(qrHash, 2)
  const atkRandom = hashToRandom(qrHash, 3)
  const defRandom = hashToRandom(qrHash, 4)
  const mpRandom = hashToRandom(qrHash, 5)

  const hp = generateStat(minStat, maxStat, hpRandom)
  const atk = generateStat(minStat * 0.6, maxStat * 0.6, atkRandom)
  const def = generateStat(minStat * 0.4, maxStat * 0.4, defRandom)
  const mp = generateStat(minStat * 0.5, maxStat * 0.5, mpRandom)

  // 生成怪物名称（支持多语言）
  const nameIndex = hashToIndex(qrHash, MONSTER_NAMES[element].length, 6)
  const name = getMonsterName(element, nameIndex, language)

  // 生成技能（稍后从数据库获取）
  const skillCount = rarityConfig.skillCount

  return {
    qr_hash: qrHash,
    name,
    element,
    rarity,
    level: 1,
    exp: 0,
    hp,
    max_hp: hp,
    atk: Math.floor(atk),
    def: Math.floor(def),
    mp,
    max_mp: mp,
    evolution_stage: 0,
    is_favorite: false,
    skillCount, // 技能数量，用于后续分配
  }
}

/**
 * 根据元素类型获取可用技能 ID 列表
 * @param {string} element - 元素类型
 * @param {number} count - 需要的技能数量
 * @param {string} hash - 用于随机选择的哈希值
 * @returns {Array} - 技能 ID 数组
 */
export function assignSkills(element, count, hash) {
  // 技能 ID 映射（与数据库中的技能对应）
  const SKILL_IDS = {
    fire: [1, 2, 3, 4],       // 烈焰冲击, 燃烧, 炎爆, 火焰护盾
    water: [5, 6, 7, 8],      // 治愈之泉, 冰封, 水流护盾, 海啸
    electric: [9, 10, 11, 12], // 连锁闪电, 麻痹, 充能, 雷霆万钧
    wood: [13, 14, 15, 16],   // 藤蔓缠绕, 光合作用, 种子爆弹, 森林之力
  }

  const availableSkills = SKILL_IDS[element] || []
  const selectedSkills = []

  // 根据稀有度选择技能
  for (let i = 0; i < Math.min(count, availableSkills.length); i++) {
    const skillIndex = hashToIndex(hash, availableSkills.length, 7 + i)
    const skillId = availableSkills[skillIndex]

    // 避免重复
    if (!selectedSkills.includes(skillId)) {
      selectedSkills.push(skillId)
    }
  }

  // 如果因为去重导致技能不够，从剩余技能中补充
  while (selectedSkills.length < count && selectedSkills.length < availableSkills.length) {
    for (const skillId of availableSkills) {
      if (!selectedSkills.includes(skillId)) {
        selectedSkills.push(skillId)
        break
      }
    }
  }

  return selectedSkills
}

/**
 * 获取元素对应的 emoji 图标
 * @param {string} element - 元素类型
 * @returns {string} - Emoji
 */
export function getElementEmoji(element) {
  const emojiMap = {
    fire: '🔥',
    water: '💧',
    electric: '⚡',
    wood: '🌿',
  }
  return emojiMap[element] || '❓'
}

/**
 * 获取稀有度对应的 emoji 图标
 * @param {string} rarity - 稀有度
 * @returns {string} - Emoji
 */
export function getRarityEmoji(rarity) {
  const emojiMap = {
    common: '⚪',
    rare: '🔵',
    epic: '🟣',
    legendary: '🟠',
  }
  return emojiMap[rarity] || '⚪'
}
