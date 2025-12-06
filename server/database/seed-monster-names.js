import Database from 'better-sqlite3'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const db = new Database(join(__dirname, 'game.db'))

console.log('🐉 Seeding monster name translations...')

// Monster name translations by element
// Each element has 10 monster names (index 0-9)
const monsterNameTranslations = {
  fire: [
    // Index 0
    { en: 'Fireball Beast', 'zh-TW': '火球獸', ja: 'ファイアボール獣' },
    // Index 1
    { en: 'Flame Dragon', 'zh-TW': '炎龍', ja: '炎龍' },
    // Index 2
    { en: 'Burning Phoenix', 'zh-TW': '焚天鳳凰', ja: '焼天鳳凰' },
    // Index 3
    { en: 'Blaze Tiger', 'zh-TW': '烈焰虎', ja: '烈炎虎' },
    // Index 4
    { en: 'Fire Spirit', 'zh-TW': '火焰精靈', ja: '炎の精霊' },
    // Index 5
    { en: 'Scorching Lion', 'zh-TW': '熾熱獅', ja: '灼熱獅子' },
    // Index 6
    { en: 'Lava Beast', 'zh-TW': '熔岩巨獸', ja: '溶岩巨獣' },
    // Index 7
    { en: 'Fire God', 'zh-TW': '火神', ja: '火神' },
    // Index 8
    { en: 'Crimson Fox', 'zh-TW': '赤炎狐', ja: '赤炎狐' },
    // Index 9
    { en: 'Flame Bird', 'zh-TW': '火焰鳥', ja: '炎鳥' },
  ],
  water: [
    // Index 0
    { en: 'Water Drop Beast', 'zh-TW': '水滴獸', ja: '水滴獣' },
    // Index 1
    { en: 'Sea Turtle', 'zh-TW': '水龜', ja: '水亀' },
    // Index 2
    { en: 'Sea Dragon King', 'zh-TW': '海龍王', ja: '海竜王' },
    // Index 3
    { en: 'Frost Whale', 'zh-TW': '冰霜鯨', ja: '氷霜鯨' },
    // Index 4
    { en: 'Water Spirit', 'zh-TW': '水精靈', ja: '水の精霊' },
    // Index 5
    { en: 'Wave Dolphin', 'zh-TW': '波浪海豚', ja: '波浪イルカ' },
    // Index 6
    { en: 'Deep Sea Beast', 'zh-TW': '深海巨獸', ja: '深海巨獣' },
    // Index 7
    { en: 'Water God', 'zh-TW': '水神', ja: '水神' },
    // Index 8
    { en: 'Blue Scale Fish', 'zh-TW': '藍鱗魚', ja: '青鱗魚' },
    // Index 9
    { en: 'Ice Bird', 'zh-TW': '寒冰鳥', ja: '氷鳥' },
  ],
  electric: [
    // Index 0
    { en: 'Thunder Bird', 'zh-TW': '雷鳥', ja: '雷鳥' },
    // Index 1
    { en: 'Lightning Beast', 'zh-TW': '閃電獸', ja: '雷獣' },
    // Index 2
    { en: 'Thunder Dragon', 'zh-TW': '雷霆龍', ja: '雷龍' },
    // Index 3
    { en: 'Electric Mouse', 'zh-TW': '電光鼠', ja: '電光鼠' },
    // Index 4
    { en: 'Lightning Spirit', 'zh-TW': '雷電精靈', ja: '雷の精霊' },
    // Index 5
    { en: 'Lightning Leopard', 'zh-TW': '閃電豹', ja: '雷豹' },
    // Index 6
    { en: 'Thunderstorm Lion', 'zh-TW': '雷暴獅', ja: '雷嵐獅子' },
    // Index 7
    { en: 'Thunder God', 'zh-TW': '雷神', ja: '雷神' },
    // Index 8
    { en: 'Electromagnetic Lizard', 'zh-TW': '電磁蜥', ja: '電磁蜥蜴' },
    // Index 9
    { en: 'Aurora Bird', 'zh-TW': '極光鳥', ja: 'オーロラ鳥' },
  ],
  wood: [
    // Index 0
    { en: 'Wood Spirit', 'zh-TW': '木精靈', ja: '木の精霊' },
    // Index 1
    { en: 'Forest Deer', 'zh-TW': '森林鹿', ja: '森の鹿' },
    // Index 2
    { en: 'Earth Tortoise', 'zh-TW': '大地巨龜', ja: '大地の亀' },
    // Index 3
    { en: 'Vine Serpent', 'zh-TW': '藤蔓蛇', ja: '蔓蛇' },
    // Index 4
    { en: 'Grass Spirit', 'zh-TW': '草木精靈', ja: '草木の精霊' },
    // Index 5
    { en: 'Emerald Tiger', 'zh-TW': '翡翠虎', ja: '翡翠虎' },
    // Index 6
    { en: 'Ancient Tree Guardian', 'zh-TW': '古樹守護者', ja: '古樹の守護者' },
    // Index 7
    { en: 'Wood God', 'zh-TW': '木神', ja: '木神' },
    // Index 8
    { en: 'Green Leaf Rabbit', 'zh-TW': '綠葉兔', ja: '緑葉兎' },
    // Index 9
    { en: 'Flower Fairy Bird', 'zh-TW': '花仙鳥', ja: '花仙鳥' },
  ],
}

const insertMonsterName = db.prepare(`
  INSERT OR REPLACE INTO monster_name_translations (element, name_index, language, name)
  VALUES (?, ?, ?, ?)
`)

let count = 0

for (const [element, names] of Object.entries(monsterNameTranslations)) {
  names.forEach((translations, index) => {
    for (const [lang, name] of Object.entries(translations)) {
      insertMonsterName.run(element, index, lang, name)
      count++
    }
  })
}

console.log(`✅ Seeded ${count} monster name translations`)

db.close()

console.log('🎉 Monster name translation seeding complete!')
