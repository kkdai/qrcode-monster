import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import useMonsterStore from '../stores/useMonsterStore'
import MonsterCard from '../components/MonsterCard'
import { Filter, SortAsc, Camera } from 'lucide-react'

function MonstersPage() {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { monsters, player, stats, loading, fetchMonsters, setFilters, filters } =
    useMonsterStore()
  const [showFilters, setShowFilters] = useState(false)

  useEffect(() => {
    fetchMonsters()
  }, [])

  const handleElementFilter = (element) => {
    setFilters({ element: filters.element === element ? null : element })
  }

  const handleRarityFilter = (rarity) => {
    setFilters({ rarity: filters.rarity === rarity ? null : rarity })
  }

  const handleSortChange = (sortBy) => {
    setFilters({ sortBy })
  }

  if (loading && monsters.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
          <p className="text-gray-600">{t('common.loading')}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 pb-24">
      {/* 頭部資訊 */}
      <div className="bg-gradient-to-r from-blue-500 to-purple-500 rounded-lg p-4 mb-4 text-white shadow-lg">
        <div className="flex justify-between items-center mb-2">
          <div>
            <p className="text-sm opacity-90">{t('monsters.player')}</p>
            <p className="font-bold text-lg">{player?.username || t('monsters.guest')}</p>
          </div>
          <div className="text-right">
            <p className="text-sm opacity-90">{t('monsters.coins')}</p>
            <p className="font-bold text-2xl text-yellow-300">
              {player?.coins || 0}
            </p>
          </div>
        </div>

        <div className="flex gap-4 text-sm mt-3">
          <div>
            <span className="opacity-90">{t('monsters.monstersLabel')}：</span>
            <span className="font-bold">{monsters.length}</span>
          </div>
          <div>
            <span className="opacity-90">{t('rarity.common')}：</span>
            <span className="font-bold">{stats.common || 0}</span>
          </div>
          <div>
            <span className="opacity-90">{t('rarity.rare')}：</span>
            <span className="font-bold text-blue-200">{stats.rare || 0}</span>
          </div>
          <div>
            <span className="opacity-90">{t('rarity.epic')}：</span>
            <span className="font-bold text-purple-200">{stats.epic || 0}</span>
          </div>
          <div>
            <span className="opacity-90">{t('rarity.legendary')}：</span>
            <span className="font-bold text-orange-200">
              {stats.legendary || 0}
            </span>
          </div>
        </div>
      </div>

      {/* 篩選和排序工具列 */}
      <div className="bg-white rounded-lg shadow p-3 mb-4">
        <div className="flex justify-between items-center">
          <button
            onClick={() => setShowFilters(!showFilters)}
            className="flex items-center gap-2 text-sm font-medium text-gray-700 hover:text-blue-500"
          >
            <Filter size={18} />
            {t('monsters.filter')}
            {(filters.element || filters.rarity) && (
              <span className="bg-blue-500 text-white text-xs px-2 py-0.5 rounded-full">
                ●
              </span>
            )}
          </button>

          <div className="flex items-center gap-2">
            <SortAsc size={18} className="text-gray-600" />
            <select
              value={filters.sortBy}
              onChange={(e) => handleSortChange(e.target.value)}
              className="text-sm border rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="created_at">{t('monsters.sortNewest')}</option>
              <option value="level">{t('monsters.sortLevel')}</option>
              <option value="hp">{t('monsters.sortHP')}</option>
              <option value="atk">{t('monsters.sortAttack')}</option>
            </select>
          </div>
        </div>

        {/* 篩選選項 */}
        {showFilters && (
          <div className="mt-3 pt-3 border-t space-y-3">
            <div>
              <p className="text-xs text-gray-600 mb-2">{t('monsters.elementType')}：</p>
              <div className="flex gap-2">
                {['fire', 'water', 'electric', 'wood'].map((element) => (
                  <button
                    key={element}
                    onClick={() => handleElementFilter(element)}
                    className={`px-3 py-1 rounded text-sm ${
                      filters.element === element
                        ? 'bg-blue-500 text-white'
                        : 'bg-gray-100 text-gray-700'
                    }`}
                  >
                    {getElementEmoji(element)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs text-gray-600 mb-2">{t('monsters.rarityType')}：</p>
              <div className="flex gap-2 flex-wrap">
                {['common', 'rare', 'epic', 'legendary'].map((rarity) => (
                  <button
                    key={rarity}
                    onClick={() => handleRarityFilter(rarity)}
                    className={`px-3 py-1 rounded text-sm ${
                      filters.rarity === rarity
                        ? 'bg-blue-500 text-white'
                        : 'bg-gray-100 text-gray-700'
                    }`}
                  >
                    {t(`rarity.${rarity}`)}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={() => setFilters({ element: null, rarity: null })}
              className="text-sm text-blue-500 hover:underline"
            >
              {t('monsters.clearFilter')}
            </button>
          </div>
        )}
      </div>

      {/* 怪獸列表 */}
      {monsters.length === 0 ? (
        <div className="card text-center py-12">
          <div className="text-6xl mb-4">📱</div>
          <p className="text-gray-600 mb-4">{t('monsters.noMonsters')}</p>
          <button
            onClick={() => navigate('/scan')}
            className="btn-primary inline-flex items-center gap-2"
          >
            <Camera size={20} />
            {t('monsters.scanNow')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          {monsters.map((monster) => (
            <MonsterCard key={monster.id} monster={monster} />
          ))}
        </div>
      )}
    </div>
  )
}

// 輔助函數
function getElementEmoji(element) {
  const emojiMap = {
    fire: '🔥',
    water: '💧',
    electric: '⚡',
    wood: '🌿',
  }
  return emojiMap[element] || '❓'
}

export default MonstersPage
