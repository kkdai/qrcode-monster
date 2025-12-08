import { Player } from '../models/Player.js'
import { Monster } from '../models/Monster.js'
import { generateQRHash } from '../utils/qrHash.js'
import { generateMonster, assignSkills } from '../utils/monsterGenerator.js'
import { t, getRarityTranslation } from '../utils/i18n.js'

/**
 * 扫描 QR Code 并生成怪物
 * POST /api/scan
 * Body: { qrContent: string }
 */
export async function scanQRCode(req, res) {
  try {
    const { qrContent } = req.body
    const lng = req.language || 'zh-TW'

    if (!qrContent) {
      return res.status(400).json({
        error: 'QR content is required',
        message: t('scan.invalid', {}, lng),
      })
    }

    // 取得或建立預設玩家（實際應用中應該從認證中取得）
    const player = await Player.getOrCreateDefault()

    // 生成 QR 雜湊值
    const qrHash = generateQRHash(qrContent)

    // 檢查是否已經被該玩家掃描過
    const isScanned = await Monster.isQRHashScanned(qrHash, player.id)
    if (isScanned) {
      return res.status(409).json({
        error: 'QR Code already scanned',
        message: t('scan.duplicate', {}, lng),
        qrHash,
      })
    }

    // 生成怪獸資料（使用用戶的語言）
    const monsterData = await generateMonster(qrHash, lng)

    // 建立怪獸
    const monster = await Monster.create(player.id, monsterData)

    // 分配技能
    const skillIds = assignSkills(
      monsterData.element,
      monsterData.skillCount,
      qrHash
    )
    await Monster.addSkills(monster.id, skillIds)

    // 記錄 QR 掃描
    await Monster.recordQRScan(player.id, qrHash)

    // 重新取得怪獸（包含技能，使用用戶的語言）
    const completeMonster = await Monster.findById(monster.id, lng)

    // 獎勵金幣
    const coinReward = {
      common: 50,
      rare: 100,
      epic: 200,
      legendary: 500,
    }[monsterData.rarity]

    await Player.addCoins(player.id, coinReward)

    // 取得稀有度翻譯
    const rarityName = getRarityTranslation(monsterData.rarity, lng)

    res.status(201).json({
      success: true,
      message: t('scan.success', { rarity: rarityName, name: monsterData.name }, lng),
      monster: completeMonster,
      rewards: {
        coins: coinReward,
      },
    })
  } catch (error) {
    console.error('Scan error:', error)
    res.status(500).json({
      error: 'Internal server error',
      message: t('scan.failed', {}, req.language || 'zh-TW'),
    })
  }
}

/**
 * 生成专属 QR Code
 * POST /api/qr/generate
 * Body: { monsterId: string }
 */
export async function generateMonsterQR(req, res) {
  try {
    const { monsterId } = req.body
    const lng = req.language || 'zh-TW'

    if (!monsterId) {
      return res.status(400).json({
        error: 'Monster ID is required',
        message: t('qr.invalidMonsterId', {}, lng),
      })
    }

    const monster = await Monster.findById(monsterId)

    if (!monster) {
      return res.status(404).json({
        error: 'Monster not found',
        message: t('monster.notFound', {}, lng),
      })
    }

    // 生成專屬 QR 內容
    const qrContent = `MONSTER:${monster.id}:${monster.name}:${Date.now()}`
    const qrHash = generateQRHash(qrContent)

    res.json({
      success: true,
      qrContent,
      qrHash,
      monster: {
        id: monster.id,
        name: monster.name,
        element: monster.element,
        rarity: monster.rarity,
        level: monster.level,
      },
    })
  } catch (error) {
    console.error('Generate QR error:', error)
    res.status(500).json({
      error: 'Internal server error',
      message: t('qr.generateFailed', {}, req.language || 'zh-TW'),
    })
  }
}
