import Database from 'better-sqlite3'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import { existsSync } from 'fs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const dbPath = join(__dirname, 'game.db')
const isNewDatabase = !existsSync(dbPath)

const db = new Database(dbPath)

console.log('🗄️  Setting up database...')
console.log(`Database path: ${dbPath}`)
console.log(`Is new database: ${isNewDatabase}`)

// Enable foreign keys
db.pragma('foreign_keys = ON')

// ===== 1. Create base tables =====
console.log('📋 Creating base tables...')
db.exec(`
  -- Players table
  CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE,
    password_hash TEXT,
    coins INTEGER DEFAULT 0,
    level INTEGER DEFAULT 1,
    exp INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  -- Monsters table
  CREATE TABLE IF NOT EXISTS monsters (
    id TEXT PRIMARY KEY,
    player_id TEXT NOT NULL,
    qr_hash TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    element TEXT NOT NULL CHECK(element IN ('fire', 'water', 'electric', 'wood')),
    rarity TEXT NOT NULL CHECK(rarity IN ('common', 'rare', 'epic', 'legendary')),
    level INTEGER DEFAULT 1,
    exp INTEGER DEFAULT 0,
    hp INTEGER NOT NULL,
    max_hp INTEGER NOT NULL,
    atk INTEGER NOT NULL,
    def INTEGER NOT NULL,
    mp INTEGER NOT NULL,
    max_mp INTEGER NOT NULL,
    evolution_stage INTEGER DEFAULT 0,
    is_favorite BOOLEAN DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
  );

  -- Monster skills table
  CREATE TABLE IF NOT EXISTS monster_skills (
    monster_id TEXT NOT NULL,
    skill_id INTEGER NOT NULL,
    skill_level INTEGER DEFAULT 1,
    PRIMARY KEY (monster_id, skill_id),
    FOREIGN KEY (monster_id) REFERENCES monsters(id) ON DELETE CASCADE
  );

  -- Scanned QRs table (prevent duplicate scans)
  CREATE TABLE IF NOT EXISTS scanned_qrs (
    qr_hash TEXT PRIMARY KEY,
    player_id TEXT NOT NULL,
    scanned_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
  );

  -- Battles table
  CREATE TABLE IF NOT EXISTS battles (
    id TEXT PRIMARY KEY,
    player_id TEXT NOT NULL,
    opponent_type TEXT NOT NULL CHECK(opponent_type IN ('ai', 'player')),
    opponent_id TEXT,
    result TEXT NOT NULL CHECK(result IN ('win', 'lose', 'draw')),
    coins_earned INTEGER DEFAULT 0,
    exp_earned INTEGER DEFAULT 0,
    battle_data TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
  );

  -- Skills definition table
  CREATE TABLE IF NOT EXISTS skills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    element TEXT NOT NULL CHECK(element IN ('fire', 'water', 'electric', 'wood')),
    type TEXT NOT NULL CHECK(type IN ('attack', 'defend', 'heal', 'buff', 'debuff')),
    power REAL NOT NULL,
    mp_cost INTEGER NOT NULL,
    description TEXT
  );

  -- Items table
  CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('enhancer', 'evolution', 'healing')),
    price INTEGER NOT NULL,
    effect TEXT NOT NULL,
    description TEXT
  );

  -- Player inventory
  CREATE TABLE IF NOT EXISTS player_items (
    player_id TEXT NOT NULL,
    item_id INTEGER NOT NULL,
    quantity INTEGER DEFAULT 1,
    PRIMARY KEY (player_id, item_id),
    FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE,
    FOREIGN KEY (item_id) REFERENCES items(id)
  );
`)
console.log('✅ Base tables created!')

// ===== 2. Create translation tables =====
console.log('🌐 Creating translation tables...')
db.exec(`
  -- Skill translations table
  CREATE TABLE IF NOT EXISTS skill_translations (
    skill_id INTEGER NOT NULL,
    language TEXT NOT NULL CHECK(language IN ('en', 'zh-TW', 'ja')),
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    PRIMARY KEY (skill_id, language),
    FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
  );

  -- Item translations table
  CREATE TABLE IF NOT EXISTS item_translations (
    item_id INTEGER NOT NULL,
    language TEXT NOT NULL CHECK(language IN ('en', 'zh-TW', 'ja')),
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    PRIMARY KEY (item_id, language),
    FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
  );

  -- Monster name translations table
  CREATE TABLE IF NOT EXISTS monster_name_translations (
    element TEXT NOT NULL CHECK(element IN ('fire', 'water', 'electric', 'wood')),
    name_index INTEGER NOT NULL,
    language TEXT NOT NULL CHECK(language IN ('en', 'zh-TW', 'ja')),
    name TEXT NOT NULL,
    PRIMARY KEY (element, name_index, language)
  );
`)
console.log('✅ Translation tables created!')

// ===== 3. Create indexes =====
console.log('📊 Creating indexes...')
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_monsters_player_id ON monsters(player_id);
  CREATE INDEX IF NOT EXISTS idx_monsters_element ON monsters(element);
  CREATE INDEX IF NOT EXISTS idx_monsters_rarity ON monsters(rarity);
  CREATE INDEX IF NOT EXISTS idx_battles_player_id ON battles(player_id);
  CREATE INDEX IF NOT EXISTS idx_scanned_qrs_player_id ON scanned_qrs(player_id);
  CREATE INDEX IF NOT EXISTS idx_skill_translations_skill_id ON skill_translations(skill_id);
  CREATE INDEX IF NOT EXISTS idx_item_translations_item_id ON item_translations(item_id);
  CREATE INDEX IF NOT EXISTS idx_monster_name_translations_element ON monster_name_translations(element);
`)
console.log('✅ Indexes created!')

// ===== 4. Check if we need to seed data =====
const skillCount = db.prepare('SELECT COUNT(*) as count FROM skills').get().count
const itemCount = db.prepare('SELECT COUNT(*) as count FROM items').get().count

if (skillCount === 0 || itemCount === 0) {
  console.log('🌱 Seeding base data...')

  // ===== Seed Skills =====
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

  // ===== Seed Items =====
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

} else {
  console.log('ℹ️  Skills and items already exist, skipping base seed')
}

// ===== 5. Check if we need to seed translations =====
const translationCount = db.prepare('SELECT COUNT(*) as count FROM skill_translations').get().count

if (translationCount === 0) {
  console.log('🌐 Seeding translations...')

  // Seed skill translations
  const insertSkillTranslation = db.prepare(`
    INSERT OR IGNORE INTO skill_translations (skill_id, language, name, description)
    VALUES (?, ?, ?, ?)
  `)

  const skillTranslations = [
    // Fire skills (id: 1-4)
    { id: 1, en: { name: 'Flame Strike', description: 'Powerful fire attack' }, 'zh-TW': { name: '烈焰衝擊', description: '強力的火焰攻擊' }, ja: { name: '烈炎撃', description: '強力な炎の攻撃' } },
    { id: 2, en: { name: 'Burn', description: 'Deals continuous damage' }, 'zh-TW': { name: '燃燒', description: '造成持續傷害' }, ja: { name: '燃焼', description: '持続ダメージを与える' } },
    { id: 3, en: { name: 'Flame Burst', description: 'AOE area damage' }, 'zh-TW': { name: '炎爆', description: 'AOE 範圍傷害' }, ja: { name: '炎爆', description: 'AOE範囲ダメージ' } },
    { id: 4, en: { name: 'Fire Shield', description: 'Increases defense' }, 'zh-TW': { name: '火焰護盾', description: '提升防禦力' }, ja: { name: '炎の盾', description: '防御力を上昇' } },
    // Water skills (id: 5-8)
    { id: 5, en: { name: 'Healing Spring', description: 'Restores HP' }, 'zh-TW': { name: '治癒之泉', description: '恢復 HP' }, ja: { name: '癒しの泉', description: 'HPを回復' } },
    { id: 6, en: { name: 'Freeze', description: 'Reduces enemy speed' }, 'zh-TW': { name: '冰封', description: '降低敵人速度' }, ja: { name: '氷結', description: '敵の速度を低下' } },
    { id: 7, en: { name: 'Water Shield', description: 'Greatly increases defense' }, 'zh-TW': { name: '水流護盾', description: '大幅提升防禦' }, ja: { name: '水の盾', description: '防御力を大幅上昇' } },
    { id: 8, en: { name: 'Tsunami', description: 'Powerful water attack' }, 'zh-TW': { name: '海嘯', description: '強力水屬性攻擊' }, ja: { name: '津波', description: '強力な水属性攻撃' } },
    // Electric skills (id: 9-12)
    { id: 9, en: { name: 'Chain Lightning', description: 'Continuous attacks' }, 'zh-TW': { name: '連鎖閃電', description: '連續攻擊' }, ja: { name: '連鎖稲妻', description: '連続攻撃' } },
    { id: 10, en: { name: 'Paralyze', description: 'May stun enemies' }, 'zh-TW': { name: '麻痺', description: '有機率眩暈敵人' }, ja: { name: '麻痺', description: '敵をスタンさせる確率' } },
    { id: 11, en: { name: 'Charge', description: 'Increases attack power' }, 'zh-TW': { name: '充能', description: '提升攻擊力' }, ja: { name: 'チャージ', description: '攻撃力を上昇' } },
    { id: 12, en: { name: 'Thunder Strike', description: 'Super powerful lightning attack' }, 'zh-TW': { name: '雷霆萬鈞', description: '超強雷電攻擊' }, ja: { name: '雷鳴万丈', description: '超強力な雷攻撃' } },
    // Wood skills (id: 13-16)
    { id: 13, en: { name: 'Vine Wrap', description: 'Reduces enemy defense' }, 'zh-TW': { name: '藤蔓纏繞', description: '減少敵人防禦' }, ja: { name: '蔦の絡み', description: '敵の防御を低下' } },
    { id: 14, en: { name: 'Photosynthesis', description: 'Continuously restores HP' }, 'zh-TW': { name: '光合作用', description: '持續恢復 HP' }, ja: { name: '光合成', description: 'HPを持続回復' } },
    { id: 15, en: { name: 'Seed Bomb', description: 'Delayed explosion damage' }, 'zh-TW': { name: '種子爆彈', description: '延遲爆炸傷害' }, ja: { name: '種爆弾', description: '遅延爆発ダメージ' } },
    { id: 16, en: { name: 'Forest Power', description: 'Increases all stats' }, 'zh-TW': { name: '森林之力', description: '提升全屬性' }, ja: { name: '森の力', description: '全ステータス上昇' } },
  ]

  let translationInsertCount = 0
  for (const skill of skillTranslations) {
    for (const [lang, translation] of Object.entries({ en: skill.en, 'zh-TW': skill['zh-TW'], ja: skill.ja })) {
      insertSkillTranslation.run(skill.id, lang, translation.name, translation.description)
      translationInsertCount++
    }
  }
  console.log(`✅ Seeded ${translationInsertCount} skill translations`)

  // Seed item translations
  const insertItemTranslation = db.prepare(`
    INSERT OR IGNORE INTO item_translations (item_id, language, name, description)
    VALUES (?, ?, ?, ?)
  `)

  const itemTranslations = [
    { id: 1, en: { name: 'Enhancement Stone', description: 'Randomly increases one stat by +10' }, 'zh-TW': { name: '強化石', description: '隨機提升一項屬性 +10' }, ja: { name: '強化石', description: 'ランダムに1つのステータスを+10上昇' } },
    { id: 2, en: { name: 'Advanced Enhancement Stone', description: 'Randomly increases one stat by +20' }, 'zh-TW': { name: '高級強化石', description: '隨機提升一項屬性 +20' }, ja: { name: '上級強化石', description: 'ランダムに1つのステータスを+20上昇' } },
    { id: 3, en: { name: 'HP Potion', description: 'Restores 50 HP' }, 'zh-TW': { name: 'HP 藥水', description: '恢復 50 點 HP' }, ja: { name: 'HPポーション', description: 'HPを50回復' } },
    { id: 4, en: { name: 'Advanced HP Potion', description: 'Restores 150 HP' }, 'zh-TW': { name: '高級 HP 藥水', description: '恢復 150 點 HP' }, ja: { name: '上級HPポーション', description: 'HPを150回復' } },
    { id: 5, en: { name: 'MP Potion', description: 'Restores 30 MP' }, 'zh-TW': { name: 'MP 藥水', description: '恢復 30 點 MP' }, ja: { name: 'MPポーション', description: 'MPを30回復' } },
    { id: 6, en: { name: 'Evolution Stone', description: 'Evolves monster to next stage' }, 'zh-TW': { name: '進化石', description: '使怪獸進化到下一階段' }, ja: { name: '進化石', description: 'モンスターを次の段階に進化' } },
  ]

  let itemTranslationCount = 0
  for (const item of itemTranslations) {
    for (const [lang, translation] of Object.entries({ en: item.en, 'zh-TW': item['zh-TW'], ja: item.ja })) {
      insertItemTranslation.run(item.id, lang, translation.name, translation.description)
      itemTranslationCount++
    }
  }
  console.log(`✅ Seeded ${itemTranslationCount} item translations`)

} else {
  console.log('ℹ️  Translations already exist, skipping translation seed')
}

// ===== 6. Check if we need to seed monster names =====
const monsterNameCount = db.prepare('SELECT COUNT(*) as count FROM monster_name_translations').get().count

if (monsterNameCount === 0) {
  console.log('🦖 Seeding monster names...')

  const insertMonsterName = db.prepare(`
    INSERT OR IGNORE INTO monster_name_translations (element, name_index, language, name)
    VALUES (?, ?, ?, ?)
  `)

  const monsterNames = {
    fire: [
      { en: 'Fireball Beast', 'zh-TW': '火球獸', ja: 'ファイアボール獣' },
      { en: 'Flame Dragon', 'zh-TW': '炎龍', ja: '炎龍' },
      { en: 'Lava Giant', 'zh-TW': '熔岩巨人', ja: '溶岩巨人' },
      { en: 'Inferno Phoenix', 'zh-TW': '煉獄鳳凰', ja: '煉獄の不死鳥' },
      { en: 'Ember Spirit', 'zh-TW': '灰燼之靈', ja: '燃え殻の精霊' },
      { en: 'Blaze Wolf', 'zh-TW': '烈焰狼', ja: 'ブレイズウルフ' },
      { en: 'Fire Salamander', 'zh-TW': '火蜥蜴', ja: 'ファイアサラマンダー' },
      { en: 'Magma Turtle', 'zh-TW': '岩漿龜', ja: 'マグマタートル' },
      { en: 'Scorching Tiger', 'zh-TW': '灼熱虎', ja: '灼熱の虎' },
      { en: 'Volcanic Golem', 'zh-TW': '火山魔像', ja: '火山ゴーレム' },
    ],
    water: [
      { en: 'Aqua Dolphin', 'zh-TW': '水之海豚', ja: 'アクアドルフィン' },
      { en: 'Tidal Dragon', 'zh-TW': '潮汐龍', ja: '潮汐龍' },
      { en: 'Ice Kraken', 'zh-TW': '冰霜海妖', ja: 'アイスクラーケン' },
      { en: 'Ocean Guardian', 'zh-TW': '海洋守護者', ja: '海の守護者' },
      { en: 'Frost Serpent', 'zh-TW': '寒霜巨蛇', ja: 'フロストサーペント' },
      { en: 'Wave Rider', 'zh-TW': '浪潮騎士', ja: 'ウェーブライダー' },
      { en: 'Glacier Bear', 'zh-TW': '冰川熊', ja: '氷河の熊' },
      { en: 'Mist Panther', 'zh-TW': '迷霧豹', ja: 'ミストパンサー' },
      { en: 'Coral Sprite', 'zh-TW': '珊瑚精靈', ja: 'コーラルスプライト' },
      { en: 'Deep Sea Leviathan', 'zh-TW': '深海巨獸', ja: '深海のリヴァイアサン' },
    ],
    electric: [
      { en: 'Thunder Lion', 'zh-TW': '雷獅', ja: 'サンダーライオン' },
      { en: 'Volt Dragon', 'zh-TW': '電壓龍', ja: 'ボルトドラゴン' },
      { en: 'Storm Eagle', 'zh-TW': '風暴之鷹', ja: 'ストームイーグル' },
      { en: 'Lightning Striker', 'zh-TW': '閃電使者', ja: 'ライトニングストライカー' },
      { en: 'Spark Fox', 'zh-TW': '火花狐', ja: 'スパークフォックス' },
      { en: 'Plasma Beast', 'zh-TW': '電漿獸', ja: 'プラズマビースト' },
      { en: 'Static Lynx', 'zh-TW': '靜電山貓', ja: 'スタティックリンクス' },
      { en: 'Thunder Hawk', 'zh-TW': '雷霆之鷹', ja: 'サンダーホーク' },
      { en: 'Voltage Hound', 'zh-TW': '電壓獵犬', ja: 'ボルテージハウンド' },
      { en: 'Arc Wyvern', 'zh-TW': '電弧飛龍', ja: 'アークワイバーン' },
    ],
    wood: [
      { en: 'Forest Guardian', 'zh-TW': '森林守護者', ja: '森の守護者' },
      { en: 'Vine Dragon', 'zh-TW': '藤蔓龍', ja: 'つる龍' },
      { en: 'Nature Spirit', 'zh-TW': '自然之靈', ja: '自然の精霊' },
      { en: 'Leaf Warrior', 'zh-TW': '樹葉戰士', ja: 'リーフウォーリアー' },
      { en: 'Moss Golem', 'zh-TW': '苔蘚魔像', ja: 'モスゴーレム' },
      { en: 'Bamboo Panda', 'zh-TW': '竹林熊貓', ja: 'バンブーパンダ' },
      { en: 'Blossom Fairy', 'zh-TW': '花精靈', ja: 'ブロッサムフェアリー' },
      { en: 'Root Behemoth', 'zh-TW': '樹根巨獸', ja: 'ルートベヒモス' },
      { en: 'Seed Shooter', 'zh-TW': '種子射手', ja: 'シードシューター' },
      { en: 'Ancient Treant', 'zh-TW': '遠古樹人', ja: '古代トレント' },
    ],
  }

  let monsterNameInsertCount = 0
  for (const [element, names] of Object.entries(monsterNames)) {
    names.forEach((nameSet, index) => {
      for (const [lang, name] of Object.entries(nameSet)) {
        insertMonsterName.run(element, index, lang, name)
        monsterNameInsertCount++
      }
    })
  }
  console.log(`✅ Seeded ${monsterNameInsertCount} monster names`)

} else {
  console.log('ℹ️  Monster names already exist, skipping monster name seed')
}

db.close()
console.log('🎉 Database setup complete!')
