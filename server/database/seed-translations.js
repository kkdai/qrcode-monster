import Database from 'better-sqlite3'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const db = new Database(join(__dirname, 'game.db'))

console.log('🌍 Seeding translations...')

// ===========================================
// SKILLS TRANSLATIONS
// ===========================================
const skillTranslations = [
  // Fire skills
  {
    id: 1,
    translations: {
      'en': { name: 'Flame Strike', description: 'Powerful fire attack' },
      'zh-TW': { name: '烈焰衝擊', description: '強力的火焰攻擊' },
      'ja': { name: '烈炎撃', description: '強力な炎の攻撃' }
    }
  },
  {
    id: 2,
    translations: {
      'en': { name: 'Burn', description: 'Deals continuous damage' },
      'zh-TW': { name: '燃燒', description: '造成持續傷害' },
      'ja': { name: '燃焼', description: '継続的なダメージを与える' }
    }
  },
  {
    id: 3,
    translations: {
      'en': { name: 'Inferno', description: 'AOE area damage' },
      'zh-TW': { name: '炎爆', description: 'AOE範圍傷害' },
      'ja': { name: '炎爆', description: 'AOE範囲ダメージ' }
    }
  },
  {
    id: 4,
    translations: {
      'en': { name: 'Fire Shield', description: 'Increases defense' },
      'zh-TW': { name: '火焰護盾', description: '提升防禦力' },
      'ja': { name: '炎の盾', description: '防御力を向上させる' }
    }
  },
  // Water skills
  {
    id: 5,
    translations: {
      'en': { name: 'Healing Spring', description: 'Restores HP' },
      'zh-TW': { name: '治癒之泉', description: '恢復HP' },
      'ja': { name: '癒しの泉', description: 'HPを回復する' }
    }
  },
  {
    id: 6,
    translations: {
      'en': { name: 'Freeze', description: 'Reduces enemy speed' },
      'zh-TW': { name: '冰封', description: '降低敵人速度' },
      'ja': { name: '氷結', description: '敵の速度を低下させる' }
    }
  },
  {
    id: 7,
    translations: {
      'en': { name: 'Water Shield', description: 'Greatly increases defense' },
      'zh-TW': { name: '水流護盾', description: '大幅提升防禦' },
      'ja': { name: '水流の盾', description: '防御力を大幅に向上させる' }
    }
  },
  {
    id: 8,
    translations: {
      'en': { name: 'Tsunami', description: 'Powerful water attack' },
      'zh-TW': { name: '海嘯', description: '強力水屬性攻擊' },
      'ja': { name: '津波', description: '強力な水属性攻撃' }
    }
  },
  // Electric skills
  {
    id: 9,
    translations: {
      'en': { name: 'Chain Lightning', description: 'Consecutive attacks' },
      'zh-TW': { name: '連鎖閃電', description: '連續攻擊' },
      'ja': { name: '連鎖雷', description: '連続攻撃' }
    }
  },
  {
    id: 10,
    translations: {
      'en': { name: 'Paralyze', description: 'May stun enemy' },
      'zh-TW': { name: '麻痺', description: '有機率眩暈敵人' },
      'ja': { name: '麻痺', description: '敵をスタンさせる可能性' }
    }
  },
  {
    id: 11,
    translations: {
      'en': { name: 'Charge Up', description: 'Increases attack power' },
      'zh-TW': { name: '充能', description: '提升攻擊力' },
      'ja': { name: 'チャージ', description: '攻撃力を向上させる' }
    }
  },
  {
    id: 12,
    translations: {
      'en': { name: 'Thunderbolt', description: 'Super strong lightning attack' },
      'zh-TW': { name: '雷霆萬鈞', description: '超強雷電攻擊' },
      'ja': { name: '雷鳴万丈', description: '超強力な雷攻撃' }
    }
  },
  // Wood skills
  {
    id: 13,
    translations: {
      'en': { name: 'Vine Trap', description: 'Reduces enemy defense' },
      'zh-TW': { name: '藤蔓纏繞', description: '減少敵人防禦' },
      'ja': { name: '蔓の罠', description: '敵の防御力を減少させる' }
    }
  },
  {
    id: 14,
    translations: {
      'en': { name: 'Photosynthesis', description: 'Continuously restores HP' },
      'zh-TW': { name: '光合作用', description: '持續恢復HP' },
      'ja': { name: '光合成', description: 'HPを継続的に回復する' }
    }
  },
  {
    id: 15,
    translations: {
      'en': { name: 'Seed Bomb', description: 'Delayed explosion damage' },
      'zh-TW': { name: '種子爆彈', description: '延遲爆炸傷害' },
      'ja': { name: '種爆弾', description: '遅延爆発ダメージ' }
    }
  },
  {
    id: 16,
    translations: {
      'en': { name: 'Forest Power', description: 'Boosts all stats' },
      'zh-TW': { name: '森林之力', description: '提升全屬性' },
      'ja': { name: '森の力', description: '全ステータス向上' }
    }
  },
]

const insertSkillTranslation = db.prepare(`
  INSERT OR REPLACE INTO skill_translations (skill_id, language, name, description)
  VALUES (?, ?, ?, ?)
`)

let skillTranslationCount = 0
for (const skill of skillTranslations) {
  for (const [lang, translation] of Object.entries(skill.translations)) {
    insertSkillTranslation.run(skill.id, lang, translation.name, translation.description)
    skillTranslationCount++
  }
}

console.log(`✅ Seeded ${skillTranslationCount} skill translations`)

// ===========================================
// ITEMS TRANSLATIONS
// ===========================================
const itemTranslations = [
  {
    id: 1,
    translations: {
      'en': {
        name: 'Enhancement Stone',
        description: 'Randomly increases one stat by +10',
        effect: '+10 random stat'
      },
      'zh-TW': {
        name: '強化石',
        description: '隨機提升一項屬性 +10',
        effect: '+10 隨機屬性'
      },
      'ja': {
        name: '強化石',
        description: 'ランダムなステータスを+10向上',
        effect: '+10 ランダムステータス'
      }
    }
  },
  {
    id: 2,
    translations: {
      'en': {
        name: 'Advanced Enhancement Stone',
        description: 'Randomly increases one stat by +20',
        effect: '+20 random stat'
      },
      'zh-TW': {
        name: '高級強化石',
        description: '隨機提升一項屬性 +20',
        effect: '+20 隨機屬性'
      },
      'ja': {
        name: '高級強化石',
        description: 'ランダムなステータスを+20向上',
        effect: '+20 ランダムステータス'
      }
    }
  },
  {
    id: 3,
    translations: {
      'en': {
        name: 'HP Potion',
        description: 'Restores 50 HP',
        effect: 'restore 50 HP'
      },
      'zh-TW': {
        name: 'HP藥水',
        description: '恢復50點HP',
        effect: '恢復 50 HP'
      },
      'ja': {
        name: 'HPポーション',
        description: 'HPを50回復する',
        effect: 'HP 50 回復'
      }
    }
  },
  {
    id: 4,
    translations: {
      'en': {
        name: 'Advanced HP Potion',
        description: 'Restores 150 HP',
        effect: 'restore 150 HP'
      },
      'zh-TW': {
        name: '高級HP藥水',
        description: '恢復150點HP',
        effect: '恢復 150 HP'
      },
      'ja': {
        name: '高級HPポーション',
        description: 'HPを150回復する',
        effect: 'HP 150 回復'
      }
    }
  },
  {
    id: 5,
    translations: {
      'en': {
        name: 'MP Potion',
        description: 'Restores 30 MP',
        effect: 'restore 30 MP'
      },
      'zh-TW': {
        name: 'MP藥水',
        description: '恢復30點MP',
        effect: '恢復 30 MP'
      },
      'ja': {
        name: 'MPポーション',
        description: 'MPを30回復する',
        effect: 'MP 30 回復'
      }
    }
  },
  {
    id: 6,
    translations: {
      'en': {
        name: 'Evolution Stone',
        description: 'Evolves monster to next stage',
        effect: 'evolve monster'
      },
      'zh-TW': {
        name: '進化石',
        description: '使怪獸進化到下一階段',
        effect: '怪獸進化'
      },
      'ja': {
        name: '進化石',
        description: 'モンスターを次の段階に進化させる',
        effect: 'モンスター進化'
      }
    }
  },
]

const insertItemTranslation = db.prepare(`
  INSERT OR REPLACE INTO item_translations (item_id, language, name, description, effect)
  VALUES (?, ?, ?, ?, ?)
`)

let itemTranslationCount = 0
for (const item of itemTranslations) {
  for (const [lang, translation] of Object.entries(item.translations)) {
    insertItemTranslation.run(item.id, lang, translation.name, translation.description, translation.effect)
    itemTranslationCount++
  }
}

console.log(`✅ Seeded ${itemTranslationCount} item translations`)

db.close()

console.log('🎉 Translation seeding complete!')
