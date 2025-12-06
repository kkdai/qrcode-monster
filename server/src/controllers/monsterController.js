import { Player } from '../models/Player.js'
import { Monster } from '../models/Monster.js'
import { t } from '../utils/i18n.js'

/**
 * 获取所有怪物
 * GET /api/monsters
 * Query: element, rarity, sortBy, sortOrder, favorite
 */
export async function getAllMonsters(req, res) {
  try {
    // 获取默认玩家（实际应用中应该从认证中获取）
    const player = Player.getOrCreateDefault()

    const options = {
      element: req.query.element,
      rarity: req.query.rarity,
      sortBy: req.query.sortBy || 'created_at',
      sortOrder: req.query.sortOrder || 'DESC',
      favorite: req.query.favorite === 'true',
      language: req.language || 'zh-TW',
    }

    const monsters = Monster.findByPlayerId(player.id, options)
    const stats = Monster.getStatsByRarity(player.id)

    res.json({
      success: true,
      count: monsters.length,
      monsters,
      stats,
      player: {
        id: player.id,
        username: player.username,
        coins: player.coins,
        level: player.level,
      },
    })
  } catch (error) {
    console.error('Get monsters error:', error)
    res.status(500).json({
      error: 'Internal server error',
      message: t('monster.listFailed', {}, req.language || 'zh-TW'),
    })
  }
}

/**
 * 获取单个怪物详情
 * GET /api/monsters/:id
 */
export async function getMonsterById(req, res) {
  try {
    const { id } = req.params
    const lng = req.language || 'zh-TW'

    const monster = Monster.findById(id, lng)

    if (!monster) {
      return res.status(404).json({
        error: 'Monster not found',
        message: t('monster.notFound', {}, lng),
      })
    }

    res.json({
      success: true,
      monster,
    })
  } catch (error) {
    console.error('Get monster error:', error)
    res.status(500).json({
      error: 'Internal server error',
      message: t('monster.detailFailed', {}, req.language || 'zh-TW'),
    })
  }
}

/**
 * 更新怪物
 * PUT /api/monsters/:id
 * Body: { name, level, exp, hp, atk, def, mp, is_favorite, etc. }
 */
export async function updateMonster(req, res) {
  try {
    const { id } = req.params
    const updates = req.body
    const lng = req.language || 'zh-TW'

    const monster = Monster.findById(id)

    if (!monster) {
      return res.status(404).json({
        error: 'Monster not found',
        message: t('monster.notFound', {}, lng),
      })
    }

    // 更新怪獸
    const updatedMonster = Monster.update(id, updates)

    res.json({
      success: true,
      message: t('monster.updated', {}, lng),
      monster: updatedMonster,
    })
  } catch (error) {
    console.error('Update monster error:', error)
    res.status(500).json({
      error: 'Internal server error',
      message: t('monster.updateFailed', {}, req.language || 'zh-TW'),
    })
  }
}

/**
 * 删除怪物（释放）
 * DELETE /api/monsters/:id
 */
export async function deleteMonster(req, res) {
  try {
    const { id } = req.params
    const lng = req.language || 'zh-TW'

    const monster = Monster.findById(id)

    if (!monster) {
      return res.status(404).json({
        error: 'Monster not found',
        message: t('monster.notFound', {}, lng),
      })
    }

    // 取得玩家
    const player = Player.findById(monster.player_id)

    // 刪除怪獸
    const deleted = Monster.delete(id)

    if (!deleted) {
      return res.status(500).json({
        error: 'Delete failed',
        message: t('monster.deleteFailed', {}, lng),
      })
    }

    // 獎勵少量金幣
    const coinReward = Math.floor(monster.level * 10)
    Player.addCoins(player.id, coinReward)

    res.json({
      success: true,
      message: t('monster.deleted', { name: monster.name, coins: coinReward }, lng),
      rewards: {
        coins: coinReward,
      },
    })
  } catch (error) {
    console.error('Delete monster error:', error)
    res.status(500).json({
      error: 'Internal server error',
      message: t('monster.deleteFailed', {}, req.language || 'zh-TW'),
    })
  }
}

/**
 * 切换怪物收藏状态
 * POST /api/monsters/:id/favorite
 */
export async function toggleFavorite(req, res) {
  try {
    const { id } = req.params
    const lng = req.language || 'zh-TW'

    const monster = Monster.findById(id)

    if (!monster) {
      return res.status(404).json({
        error: 'Monster not found',
        message: t('monster.notFound', {}, lng),
      })
    }

    const updatedMonster = Monster.update(id, {
      is_favorite: monster.is_favorite ? 0 : 1,
    })

    res.json({
      success: true,
      message: updatedMonster.is_favorite
        ? t('monster.favoriteAdded', {}, lng)
        : t('monster.favoriteRemoved', {}, lng),
      monster: updatedMonster,
    })
  } catch (error) {
    console.error('Toggle favorite error:', error)
    res.status(500).json({
      error: 'Internal server error',
      message: t('monster.favoriteFailed', {}, req.language || 'zh-TW'),
    })
  }
}
