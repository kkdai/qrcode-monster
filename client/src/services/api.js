import axios from 'axios'

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
})

// 扫描 QR Code
export const scanQRCode = async (qrContent) => {
  const response = await api.post('/scan', { qrContent })
  return response.data
}

// 生成专属 QR Code
export const generateMonsterQR = async (monsterId) => {
  const response = await api.post('/scan/generate', { monsterId })
  return response.data
}

// 获取所有怪物
export const getAllMonsters = async (filters = {}) => {
  const params = new URLSearchParams()

  if (filters.element) params.append('element', filters.element)
  if (filters.rarity) params.append('rarity', filters.rarity)
  if (filters.sortBy) params.append('sortBy', filters.sortBy)
  if (filters.sortOrder) params.append('sortOrder', filters.sortOrder)
  if (filters.favorite) params.append('favorite', 'true')

  const response = await api.get(`/monsters?${params.toString()}`)
  return response.data
}

// 获取单个怪物
export const getMonsterById = async (id) => {
  const response = await api.get(`/monsters/${id}`)
  return response.data
}

// 更新怪物
export const updateMonster = async (id, updates) => {
  const response = await api.put(`/monsters/${id}`, updates)
  return response.data
}

// 删除怪物
export const deleteMonster = async (id) => {
  const response = await api.delete(`/monsters/${id}`)
  return response.data
}

// 切换收藏
export const toggleFavorite = async (id) => {
  const response = await api.post(`/monsters/${id}/favorite`)
  return response.data
}

export default api
