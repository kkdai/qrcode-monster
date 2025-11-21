import { Player } from '../models/Player.js'
import { Monster } from '../models/Monster.js'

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
      message: '获取怪物列表失败',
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

    const monster = Monster.findById(id)

    if (!monster) {
      return res.status(404).json({
        error: 'Monster not found',
        message: '怪物不存在',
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
      message: '获取怪物详情失败',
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

    const monster = Monster.findById(id)

    if (!monster) {
      return res.status(404).json({
        error: 'Monster not found',
        message: '怪物不存在',
      })
    }

    // 更新怪物
    const updatedMonster = Monster.update(id, updates)

    res.json({
      success: true,
      message: '怪物更新成功',
      monster: updatedMonster,
    })
  } catch (error) {
    console.error('Update monster error:', error)
    res.status(500).json({
      error: 'Internal server error',
      message: '更新怪物失败',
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

    const monster = Monster.findById(id)

    if (!monster) {
      return res.status(404).json({
        error: 'Monster not found',
        message: '怪物不存在',
      })
    }

    // 获取玩家
    const player = Player.findById(monster.player_id)

    // 删除怪物
    const deleted = Monster.delete(id)

    if (!deleted) {
      return res.status(500).json({
        error: 'Delete failed',
        message: '释放怪物失败',
      })
    }

    // 奖励少量金币
    const coinReward = Math.floor(monster.level * 10)
    Player.addCoins(player.id, coinReward)

    res.json({
      success: true,
      message: `释放了 ${monster.name}，获得 ${coinReward} 金币`,
      rewards: {
        coins: coinReward,
      },
    })
  } catch (error) {
    console.error('Delete monster error:', error)
    res.status(500).json({
      error: 'Internal server error',
      message: '释放怪物失败',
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

    const monster = Monster.findById(id)

    if (!monster) {
      return res.status(404).json({
        error: 'Monster not found',
        message: '怪物不存在',
      })
    }

    const updatedMonster = Monster.update(id, {
      is_favorite: monster.is_favorite ? 0 : 1,
    })

    res.json({
      success: true,
      message: updatedMonster.is_favorite ? '已添加到收藏' : '已取消收藏',
      monster: updatedMonster,
    })
  } catch (error) {
    console.error('Toggle favorite error:', error)
    res.status(500).json({
      error: 'Internal server error',
      message: '操作失败',
    })
  }
}
