import { Player } from '../models/Player.js'
import { Monster } from '../models/Monster.js'
import { generateQRHash } from '../utils/qrHash.js'
import { generateMonster, assignSkills } from '../utils/monsterGenerator.js'

/**
 * 扫描 QR Code 并生成怪物
 * POST /api/scan
 * Body: { qrContent: string }
 */
export async function scanQRCode(req, res) {
  try {
    const { qrContent } = req.body

    if (!qrContent) {
      return res.status(400).json({
        error: 'QR content is required',
        message: '请提供 QR Code 内容',
      })
    }

    // 获取或创建默认玩家（实际应用中应该从认证中获取）
    const player = Player.getOrCreateDefault()

    // 生成 QR 哈希
    const qrHash = generateQRHash(qrContent)

    // 检查是否已经扫描过
    if (Monster.isQRHashScanned(qrHash)) {
      return res.status(409).json({
        error: 'QR Code already scanned',
        message: '这个 QR Code 已经被扫描过了',
        qrHash,
      })
    }

    // 生成怪物数据
    const monsterData = generateMonster(qrHash)

    // 创建怪物
    const monster = Monster.create(player.id, monsterData)

    // 分配技能
    const skillIds = assignSkills(
      monsterData.element,
      monsterData.skillCount,
      qrHash
    )
    Monster.addSkills(monster.id, skillIds)

    // 记录 QR 扫描
    Monster.recordQRScan(player.id, qrHash)

    // 重新获取怪物（包含技能）
    const completeMonster = Monster.findById(monster.id)

    // 奖励金币
    const coinReward = {
      common: 50,
      rare: 100,
      epic: 200,
      legendary: 500,
    }[monsterData.rarity]

    Player.addCoins(player.id, coinReward)

    res.status(201).json({
      success: true,
      message: `获得了 ${monsterData.rarity} 级别的 ${monsterData.name}！`,
      monster: completeMonster,
      rewards: {
        coins: coinReward,
      },
    })
  } catch (error) {
    console.error('Scan error:', error)
    res.status(500).json({
      error: 'Internal server error',
      message: '扫描失败，请稍后重试',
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

    if (!monsterId) {
      return res.status(400).json({
        error: 'Monster ID is required',
        message: '请提供怪物 ID',
      })
    }

    const monster = Monster.findById(monsterId)

    if (!monster) {
      return res.status(404).json({
        error: 'Monster not found',
        message: '怪物不存在',
      })
    }

    // 生成专属 QR 内容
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
      message: '生成失败，请稍后重试',
    })
  }
}
