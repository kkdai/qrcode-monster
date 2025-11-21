import { create } from 'zustand'
import { getAllMonsters, scanQRCode as apiScanQR } from '../services/api'

const useMonsterStore = create((set, get) => ({
  // State
  monsters: [],
  player: null,
  stats: {
    common: 0,
    rare: 0,
    epic: 0,
    legendary: 0,
  },
  loading: false,
  error: null,
  filters: {
    element: null,
    rarity: null,
    sortBy: 'created_at',
    sortOrder: 'DESC',
    favorite: false,
  },

  // Actions
  setFilters: (newFilters) => {
    set((state) => ({
      filters: { ...state.filters, ...newFilters },
    }))
    // 应用新筛选后重新获取怪物
    get().fetchMonsters()
  },

  fetchMonsters: async () => {
    set({ loading: true, error: null })
    try {
      const data = await getAllMonsters(get().filters)
      set({
        monsters: data.monsters || [],
        player: data.player || null,
        stats: data.stats || {},
        loading: false,
      })
    } catch (error) {
      set({ error: error.message, loading: false })
      console.error('Failed to fetch monsters:', error)
    }
  },

  scanQRCode: async (qrContent) => {
    set({ loading: true, error: null })
    try {
      const data = await apiScanQR(qrContent)

      // 添加新怪物到列表
      set((state) => ({
        monsters: [data.monster, ...state.monsters],
        player: state.player
          ? { ...state.player, coins: state.player.coins + data.rewards.coins }
          : null,
        loading: false,
      }))

      // 刷新统计数据
      await get().fetchMonsters()

      return data
    } catch (error) {
      set({ error: error.response?.data?.message || error.message, loading: false })
      throw error
    }
  },

  addMonster: (monster) => {
    set((state) => ({
      monsters: [monster, ...state.monsters],
    }))
  },

  updateMonster: (id, updates) => {
    set((state) => ({
      monsters: state.monsters.map((m) => (m.id === id ? { ...m, ...updates } : m)),
    }))
  },

  removeMonster: (id) => {
    set((state) => ({
      monsters: state.monsters.filter((m) => m.id !== id),
    }))
  },

  clearError: () => set({ error: null }),
}))

export default useMonsterStore
