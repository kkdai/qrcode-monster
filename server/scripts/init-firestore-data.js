#!/usr/bin/env node
/**
 * Firestore 資料初始化腳本
 * 初始化技能資料和怪獸名稱翻譯
 *
 * 使用方式：
 *   export GOOGLE_APPLICATION_CREDENTIALS="path/to/service-account-key.json"
 *   export USE_FIRESTORE=true
 *   node scripts/init-firestore-data.js
 */

import { initFirestore } from '../src/database/firebase/config.js'
import { FieldValue } from 'firebase-admin/firestore'

const db = initFirestore()

async function initializeFirestoreData() {
  console.log('🔥 初始化 Firestore 資料...\n')

  try {
    // ===== 1. 初始化技能資料 =====
    console.log('📝 步驟 1/3: 創建技能資料...')

    const skills = [
      // 火系技能 (1-4)
      {
        id: 1, element: 'fire', type: 'attack', power: 40, mp_cost: 10,
        translations: {
          'zh-TW': { name: '烈焰衝擊', description: '發射火球攻擊敵人，造成火焰傷害' },
          'en': { name: 'Flame Strike', description: 'Launch a fireball to attack the enemy' },
          'ja': { name: '烈炎衝撃', description: '火の玉を発射して敵を攻撃する' }
        }
      },
      {
        id: 2, element: 'fire', type: 'debuff', power: 0, mp_cost: 15,
        translations: {
          'zh-TW': { name: '燃燒', description: '使敵人持續受到火焰傷害' },
          'en': { name: 'Burn', description: 'Inflict continuous fire damage on the enemy' },
          'ja': { name: '燃焼', description: '敵に継続的な炎ダメージを与える' }
        }
      },
      {
        id: 3, element: 'fire', type: 'attack', power: 80, mp_cost: 25,
        translations: {
          'zh-TW': { name: '炎爆', description: '強大的火焰爆炸攻擊' },
          'en': { name: 'Inferno', description: 'Powerful flame explosion attack' },
          'ja': { name: '炎爆', description: '強力な炎の爆発攻撃' }
        }
      },
      {
        id: 4, element: 'fire', type: 'buff', power: 0, mp_cost: 20,
        translations: {
          'zh-TW': { name: '火焰護盾', description: '提升防禦力並反彈傷害' },
          'en': { name: 'Flame Shield', description: 'Increase defense and reflect damage' },
          'ja': { name: '炎の盾', description: '防御力を上げてダメージを反射' }
        }
      },

      // 水系技能 (5-8)
      {
        id: 5, element: 'water', type: 'heal', power: 50, mp_cost: 20,
        translations: {
          'zh-TW': { name: '治癒之泉', description: '恢復自身生命值' },
          'en': { name: 'Healing Spring', description: 'Restore own HP' },
          'ja': { name: '癒しの泉', description: '自分のHPを回復する' }
        }
      },
      {
        id: 6, element: 'water', type: 'debuff', power: 20, mp_cost: 15,
        translations: {
          'zh-TW': { name: '冰封', description: '凍結敵人，降低速度' },
          'en': { name: 'Ice Seal', description: 'Freeze enemy and reduce speed' },
          'ja': { name: '氷結', description: '敵を凍らせて速度を下げる' }
        }
      },
      {
        id: 7, element: 'water', type: 'buff', power: 0, mp_cost: 18,
        translations: {
          'zh-TW': { name: '水流護盾', description: '形成水盾，吸收傷害' },
          'en': { name: 'Water Shield', description: 'Create water shield to absorb damage' },
          'ja': { name: '水流の盾', description: '水の盾を作りダメージを吸収' }
        }
      },
      {
        id: 8, element: 'water', type: 'attack', power: 75, mp_cost: 30,
        translations: {
          'zh-TW': { name: '海嘯', description: '召喚巨浪攻擊所有敵人' },
          'en': { name: 'Tsunami', description: 'Summon giant wave to attack all enemies' },
          'ja': { name: '津波', description: '巨大な波を呼び出してすべての敵を攻撃' }
        }
      },

      // 電系技能 (9-12)
      {
        id: 9, element: 'electric', type: 'attack', power: 45, mp_cost: 12,
        translations: {
          'zh-TW': { name: '連鎖閃電', description: '電擊敵人，可能麻痺' },
          'en': { name: 'Chain Lightning', description: 'Shock enemy, may paralyze' },
          'ja': { name: '連鎖雷', description: '敵に電撃を与え、麻痺させることがある' }
        }
      },
      {
        id: 10, element: 'electric', type: 'debuff', power: 0, mp_cost: 10,
        translations: {
          'zh-TW': { name: '麻痺', description: '使敵人無法行動' },
          'en': { name: 'Paralyze', description: 'Prevent enemy from acting' },
          'ja': { name: '麻痺', description: '敵の行動を封じる' }
        }
      },
      {
        id: 11, element: 'electric', type: 'buff', power: 0, mp_cost: 15,
        translations: {
          'zh-TW': { name: '充能', description: '提升攻擊力和速度' },
          'en': { name: 'Charge Up', description: 'Increase attack and speed' },
          'ja': { name: 'チャージ', description: '攻撃力と速度を上げる' }
        }
      },
      {
        id: 12, element: 'electric', type: 'attack', power: 90, mp_cost: 35,
        translations: {
          'zh-TW': { name: '雷霆萬鈞', description: '召喚雷電風暴造成大量傷害' },
          'en': { name: 'Thunderstorm', description: 'Summon thunderstorm to deal massive damage' },
          'ja': { name: '雷神の怒り', description: '雷の嵐を呼び出して大ダメージを与える' }
        }
      },

      // 木系技能 (13-16)
      {
        id: 13, element: 'wood', type: 'debuff', power: 30, mp_cost: 12,
        translations: {
          'zh-TW': { name: '藤蔓纏繞', description: '束縛敵人，造成傷害' },
          'en': { name: 'Vine Bind', description: 'Bind enemy and deal damage' },
          'ja': { name: '蔦縛り', description: '敵を縛ってダメージを与える' }
        }
      },
      {
        id: 14, element: 'wood', type: 'heal', power: 40, mp_cost: 15,
        translations: {
          'zh-TW': { name: '光合作用', description: '吸收陽光恢復生命' },
          'en': { name: 'Photosynthesis', description: 'Absorb sunlight to restore HP' },
          'ja': { name: '光合成', description: '日光を吸収してHPを回復' }
        }
      },
      {
        id: 15, element: 'wood', type: 'attack', power: 55, mp_cost: 18,
        translations: {
          'zh-TW': { name: '種子爆彈', description: '發射爆炸種子攻擊敵人' },
          'en': { name: 'Seed Bomb', description: 'Launch explosive seeds to attack' },
          'ja': { name: '種爆弾', description: '爆発する種を発射して攻撃' }
        }
      },
      {
        id: 16, element: 'wood', type: 'buff', power: 0, mp_cost: 22,
        translations: {
          'zh-TW': { name: '森林之力', description: '大幅提升防禦和恢復能力' },
          'en': { name: 'Forest Power', description: 'Greatly increase defense and recovery' },
          'ja': { name: '森の力', description: '防御と回復力を大幅に上げる' }
        }
      },
    ]

    let skillCount = 0
    for (const skill of skills) {
      const { id, translations, ...skillData } = skill

      // 創建技能主文檔
      await db.collection('skills').doc(String(id)).set(skillData)

      // 創建翻譯子集合
      for (const [lang, trans] of Object.entries(translations)) {
        await db.collection('skills').doc(String(id))
          .collection('translations').doc(lang).set(trans)
      }

      skillCount++
      console.log(`  ✅ [${skillCount}/${skills.length}] 技能 ${id}: ${translations['zh-TW'].name}`)
    }

    console.log(`✨ 已創建 ${skillCount} 個技能\n`)

    // ===== 2. 初始化怪獸名稱翻譯 =====
    console.log('📝 步驟 2/3: 創建怪獸名稱翻譯...')

    const monsterNames = {
      fire: [
        { 'zh-TW': '火球獸', 'en': 'Fireball Beast', 'ja': '火球獣' },
        { 'zh-TW': '炎龍', 'en': 'Flame Dragon', 'ja': '炎竜' },
        { 'zh-TW': '焚天鳳凰', 'en': 'Burning Phoenix', 'ja': '焚天鳳凰' },
        { 'zh-TW': '烈焰虎', 'en': 'Blaze Tiger', 'ja': '烈炎虎' },
        { 'zh-TW': '火焰精靈', 'en': 'Fire Spirit', 'ja': '炎の精霊' },
        { 'zh-TW': '熾熱獅', 'en': 'Blazing Lion', 'ja': '灼熱獅子' },
        { 'zh-TW': '熔岩巨獸', 'en': 'Lava Beast', 'ja': '溶岩巨獣' },
        { 'zh-TW': '火神', 'en': 'Fire God', 'ja': '火神' },
        { 'zh-TW': '赤炎狐', 'en': 'Crimson Fox', 'ja': '赤炎狐' },
        { 'zh-TW': '火焰鳥', 'en': 'Flame Bird', 'ja': '炎鳥' }
      ],
      water: [
        { 'zh-TW': '水滴獸', 'en': 'Water Drop Beast', 'ja': '水滴獣' },
        { 'zh-TW': '水龜', 'en': 'Water Turtle', 'ja': '水亀' },
        { 'zh-TW': '海龍王', 'en': 'Sea Dragon King', 'ja': '海竜王' },
        { 'zh-TW': '冰霜鯨', 'en': 'Frost Whale', 'ja': '氷霜鯨' },
        { 'zh-TW': '水精靈', 'en': 'Water Spirit', 'ja': '水の精霊' },
        { 'zh-TW': '波浪海豚', 'en': 'Wave Dolphin', 'ja': '波浪海豚' },
        { 'zh-TW': '深海巨獸', 'en': 'Deep Sea Beast', 'ja': '深海巨獣' },
        { 'zh-TW': '水神', 'en': 'Water God', 'ja': '水神' },
        { 'zh-TW': '藍鱗魚', 'en': 'Blue Scale Fish', 'ja': '青鱗魚' },
        { 'zh-TW': '寒冰鳥', 'en': 'Ice Bird', 'ja': '氷鳥' }
      ],
      electric: [
        { 'zh-TW': '雷鳥', 'en': 'Thunder Bird', 'ja': '雷鳥' },
        { 'zh-TW': '閃電獸', 'en': 'Lightning Beast', 'ja': '雷獣' },
        { 'zh-TW': '雷霆龍', 'en': 'Thunder Dragon', 'ja': '雷竜' },
        { 'zh-TW': '電光鼠', 'en': 'Lightning Mouse', 'ja': '電光鼠' },
        { 'zh-TW': '雷電精靈', 'en': 'Thunder Spirit', 'ja': '雷の精霊' },
        { 'zh-TW': '閃電豹', 'en': 'Lightning Leopard', 'ja': '雷豹' },
        { 'zh-TW': '雷暴獅', 'en': 'Thunder Lion', 'ja': '雷獅' },
        { 'zh-TW': '雷神', 'en': 'Thunder God', 'ja': '雷神' },
        { 'zh-TW': '電磁蜥', 'en': 'Electric Lizard', 'ja': '電磁蜥蜴' },
        { 'zh-TW': '極光鳥', 'en': 'Aurora Bird', 'ja': '極光鳥' }
      ],
      wood: [
        { 'zh-TW': '木精靈', 'en': 'Wood Spirit', 'ja': '木の精霊' },
        { 'zh-TW': '森林鹿', 'en': 'Forest Deer', 'ja': '森の鹿' },
        { 'zh-TW': '大地巨龜', 'en': 'Earth Turtle', 'ja': '大地巨亀' },
        { 'zh-TW': '藤蔓蛇', 'en': 'Vine Snake', 'ja': '蔦蛇' },
        { 'zh-TW': '草木精靈', 'en': 'Plant Spirit', 'ja': '草木の精霊' },
        { 'zh-TW': '翡翠虎', 'en': 'Jade Tiger', 'ja': '翡翠虎' },
        { 'zh-TW': '古樹守護者', 'en': 'Ancient Tree Guardian', 'ja': '古木守護者' },
        { 'zh-TW': '木神', 'en': 'Wood God', 'ja': '木神' },
        { 'zh-TW': '綠葉兔', 'en': 'Green Leaf Rabbit', 'ja': '緑葉兎' },
        { 'zh-TW': '花仙鳥', 'en': 'Flower Fairy Bird', 'ja': '花仙鳥' }
      ]
    }

    let nameCount = 0
    let totalNames = 0
    for (const element in monsterNames) {
      totalNames += monsterNames[element].length * 3 // 每個名字有 3 種語言
    }

    for (const [element, names] of Object.entries(monsterNames)) {
      for (let index = 0; index < names.length; index++) {
        const translations = names[index]

        for (const [lang, name] of Object.entries(translations)) {
          const docId = `${element}_${index}_${lang}`
          await db.collection('monster_names').doc(docId).set({
            element,
            name_index: index,
            language: lang,
            name
          })
          nameCount++

          if (nameCount % 10 === 0 || nameCount === totalNames) {
            console.log(`  ⏳ 進度: ${nameCount}/${totalNames}`)
          }
        }
      }
    }

    console.log(`✨ 已創建 ${nameCount} 個怪獸名稱翻譯\n`)

    // ===== 3. 驗證資料 =====
    console.log('📝 步驟 3/3: 驗證資料...')

    const skillsSnapshot = await db.collection('skills').get()
    const namesSnapshot = await db.collection('monster_names').get()

    console.log(`  ✅ Skills collection: ${skillsSnapshot.size} 個文檔`)
    console.log(`  ✅ Monster_names collection: ${namesSnapshot.size} 個文檔`)

    console.log('\n✨ Firestore 資料初始化完成！')
    console.log('\n📊 資料摘要:')
    console.log(`   - 技能: ${skills.length} 個 (每個包含 3 種語言翻譯)`)
    console.log(`   - 怪獸名稱: ${nameCount} 個翻譯`)
    console.log(`   - 語言支援: 繁體中文 (zh-TW), English (en), 日本語 (ja)`)

    process.exit(0)

  } catch (error) {
    console.error('\n❌ 初始化失敗:', error)
    console.error('\n可能的原因:')
    console.error('  1. 未設定 GOOGLE_APPLICATION_CREDENTIALS 環境變數')
    console.error('  2. Service Account 沒有 Firestore 寫入權限')
    console.error('  3. Firestore 安全規則過於嚴格')
    console.error('\n請檢查 FIREBASE_SETUP_GUIDE.md 的設定步驟')
    process.exit(1)
  }
}

// 執行初始化
initializeFirestoreData()
