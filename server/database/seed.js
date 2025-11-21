import Database from 'better-sqlite3'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const db = new Database(join(__dirname, 'game.db'))

console.log('🌱 Seeding database...')

// Seed skills
const insertSkill = db.prepare(`
  INSERT OR IGNORE INTO skills (name, element, type, power, mp_cost, description)
  VALUES (?, ?, ?, ?, ?, ?)
`)

const skills = [
  // Fire skills
  ['烈焰冲击', 'fire', 'attack', 1.5, 20, '强力的火焰攻击'],
  ['燃烧', 'fire', 'attack', 1.2, 15, '造成持续伤害'],
  ['炎爆', 'fire', 'attack', 1.8, 30, 'AOE范围伤害'],
  ['火焰护盾', 'fire', 'defend', 0.5, 15, '提升防御力'],

  // Water skills
  ['治愈之泉', 'water', 'heal', 0.8, 25, '恢复HP'],
  ['冰封', 'water', 'debuff', 0.7, 20, '降低敌人速度'],
  ['水流护盾', 'water', 'defend', 1.0, 20, '大幅提升防御'],
  ['海啸', 'water', 'attack', 1.6, 28, '强力水属性攻击'],

  // Electric skills
  ['连锁闪电', 'electric', 'attack', 1.4, 22, '连续攻击'],
  ['麻痹', 'electric', 'debuff', 0.6, 18, '有概率眩晕敌人'],
  ['充能', 'electric', 'buff', 0.8, 15, '提升攻击力'],
  ['雷霆万钧', 'electric', 'attack', 2.0, 35, '超强雷电攻击'],

  // Wood skills
  ['藤蔓缠绕', 'wood', 'debuff', 0.7, 18, '减少敌人防御'],
  ['光合作用', 'wood', 'heal', 0.6, 10, '持续恢复HP'],
  ['种子爆弹', 'wood', 'attack', 1.5, 25, '延迟爆炸伤害'],
  ['森林之力', 'wood', 'buff', 1.0, 20, '提升全属性'],
]

for (const skill of skills) {
  insertSkill.run(...skill)
}

console.log(`✅ Seeded ${skills.length} skills`)

// Seed items
const insertItem = db.prepare(`
  INSERT OR IGNORE INTO items (name, type, price, effect, description)
  VALUES (?, ?, ?, ?, ?)
`)

const items = [
  ['强化石', 'enhancer', 100, '+10 random stat', '随机提升一项属性 +10'],
  ['高级强化石', 'enhancer', 500, '+20 random stat', '随机提升一项属性 +20'],
  ['HP药水', 'healing', 50, 'restore 50 HP', '恢复50点HP'],
  ['高级HP药水', 'healing', 150, 'restore 150 HP', '恢复150点HP'],
  ['MP药水', 'healing', 50, 'restore 30 MP', '恢复30点MP'],
  ['进化石', 'evolution', 1000, 'evolve monster', '使怪物进化到下一阶段'],
]

for (const item of items) {
  insertItem.run(...item)
}

console.log(`✅ Seeded ${items.length} items`)

db.close()

console.log('🎉 Database seeding complete!')
