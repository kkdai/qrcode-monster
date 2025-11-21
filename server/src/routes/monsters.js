import express from 'express'
import {
  getAllMonsters,
  getMonsterById,
  updateMonster,
  deleteMonster,
  toggleFavorite,
} from '../controllers/monsterController.js'

const router = express.Router()

// GET /api/monsters - 获取所有怪物
router.get('/', getAllMonsters)

// GET /api/monsters/:id - 获取单个怪物
router.get('/:id', getMonsterById)

// PUT /api/monsters/:id - 更新怪物
router.put('/:id', updateMonster)

// DELETE /api/monsters/:id - 删除怪物
router.delete('/:id', deleteMonster)

// POST /api/monsters/:id/favorite - 切换收藏状态
router.post('/:id/favorite', toggleFavorite)

export default router
