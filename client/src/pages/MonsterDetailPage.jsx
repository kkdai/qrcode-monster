import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getMonsterById, toggleFavorite as apiToggleFavorite } from '../services/api'
import { ArrowLeft, Heart, Sparkles, Zap } from 'lucide-react'

function MonsterDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { t } = useTranslation()
  const [monster, setMonster] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    loadMonster()
  }, [id])

  const loadMonster = async () => {
    try {
      setLoading(true)
      const data = await getMonsterById(id)
      setMonster(data.monster)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleToggleFavorite = async () => {
    try {
      const data = await apiToggleFavorite(id)
      setMonster(data.monster)
    } catch (err) {
      console.error('Toggle favorite failed:', err)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500"></div>
      </div>
    )
  }

  if (error || !monster) {
    return (
      <div className="p-4">
        <button onClick={() => navigate(-1)} className="btn-secondary mb-4">
          <ArrowLeft size={20} className="inline" /> {t('common.back')}
        </button>
        <div className="card text-center py-8">
          <p className="text-red-500">{error || t('monsterDetail.notFound')}</p>
        </div>
      </div>
    )
  }

  const elementColors = {
    fire: 'from-orange-400 to-red-500',
    water: 'from-blue-400 to-blue-600',
    electric: 'from-yellow-400 to-yellow-600',
    wood: 'from-green-400 to-green-600',
  }

  const elementEmojis = {
    fire: '🔥',
    water: '💧',
    electric: '⚡',
    wood: '🌿',
  }

  const rarityColors = {
    common: 'text-gray-700',
    rare: 'text-blue-700',
    epic: 'text-purple-700',
    legendary: 'text-orange-700',
  }

  const skillTypeEmojis = {
    attack: '⚔️',
    defend: '🛡️',
    heal: '❤️',
    buff: '📈',
    debuff: '📉',
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      {/* 頭部導覽 */}
      <div className="bg-white shadow-sm p-4 flex justify-between items-center">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-gray-700 hover:text-blue-500"
        >
          <ArrowLeft size={20} />
          {t('common.back')}
        </button>
        <button
          onClick={handleToggleFavorite}
          className="flex items-center gap-2"
        >
          <Heart
            size={24}
            className={
              monster.is_favorite
                ? 'text-red-500 fill-current'
                : 'text-gray-400'
            }
          />
        </button>
      </div>

      {/* 怪獸卡片 */}
      <div
        className={`bg-gradient-to-br ${elementColors[monster.element]} p-8 text-white relative`}
      >
        {monster.rarity === 'legendary' && (
          <Sparkles
            className="absolute top-4 right-4 text-yellow-300 animate-pulse"
            size={32}
          />
        )}

        <div className="text-center">
          <div className="text-8xl mb-4">{elementEmojis[monster.element]}</div>
          <h1 className="text-3xl font-bold mb-2">{monster.name}</h1>
          <div className="flex items-center justify-center gap-2">
            <span className={`text-lg font-bold ${rarityColors[monster.rarity]}`}>
              {t(`rarity.${monster.rarity}`)}
            </span>
            <span className="text-lg">• Lv.{monster.level}</span>
          </div>
        </div>
      </div>

      {/* 屬性資訊 */}
      <div className="p-4 space-y-4">
        {/* 基礎屬性 */}
        <div className="card">
          <h3 className="font-bold text-lg mb-4">{t('monsterDetail.basicStats')}</h3>

          <div className="space-y-3">
            {/* HP */}
            <div>
              <div className="flex justify-between text-sm mb-1">
                <span className="text-gray-600">{t('monsterDetail.hp')}</span>
                <span className="font-bold">
                  {monster.hp} / {monster.max_hp}
                </span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-3">
                <div
                  className="bg-red-500 h-3 rounded-full transition-all"
                  style={{ width: `${(monster.hp / monster.max_hp) * 100}%` }}
                ></div>
              </div>
            </div>

            {/* MP */}
            <div>
              <div className="flex justify-between text-sm mb-1">
                <span className="text-gray-600">{t('monsterDetail.mp')}</span>
                <span className="font-bold">
                  {monster.mp} / {monster.max_mp}
                </span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-3">
                <div
                  className="bg-blue-500 h-3 rounded-full transition-all"
                  style={{ width: `${(monster.mp / monster.max_mp) * 100}%` }}
                ></div>
              </div>
            </div>

            {/* ATK & DEF */}
            <div className="grid grid-cols-2 gap-4 mt-4">
              <div className="bg-red-50 rounded-lg p-3 text-center">
                <p className="text-gray-600 text-sm">{t('monsterDetail.attack')}</p>
                <p className="text-2xl font-bold text-red-600">{monster.atk}</p>
              </div>
              <div className="bg-blue-50 rounded-lg p-3 text-center">
                <p className="text-gray-600 text-sm">{t('monsterDetail.defense')}</p>
                <p className="text-2xl font-bold text-blue-600">{monster.def}</p>
              </div>
            </div>
          </div>
        </div>

        {/* 技能列表 */}
        {monster.skills && monster.skills.length > 0 && (
          <div className="card">
            <h3 className="font-bold text-lg mb-4 flex items-center gap-2">
              <Zap size={20} className="text-yellow-500" />
              {t('monsterDetail.skillsList')}
            </h3>

            <div className="space-y-3">
              {monster.skills.map((skill) => (
                <div
                  key={skill.id}
                  className="bg-gray-50 rounded-lg p-3 border border-gray-200"
                >
                  <div className="flex justify-between items-start mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xl">{skillTypeEmojis[skill.type]}</span>
                      <span className="font-bold">{skill.name}</span>
                    </div>
                    <span className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded">
                      Lv.{skill.skill_level}
                    </span>
                  </div>

                  <p className="text-sm text-gray-600 mb-2">{skill.description}</p>

                  <div className="flex justify-between text-xs text-gray-500">
                    <span>{t('monsterDetail.power')}: {skill.power}</span>
                    <span>{t('monsterDetail.cost')}: {skill.mp_cost} MP</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 其他資訊 */}
        <div className="card">
          <h3 className="font-bold text-lg mb-4">{t('monsterDetail.otherInfo')}</h3>

          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-600">{t('monsterDetail.evolutionStage')}</span>
              <span className="font-medium">{monster.evolution_stage || 0} {t('monsterDetail.stage')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">{t('monsterDetail.experience')}</span>
              <span className="font-medium">{monster.exp} EXP</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">{t('monsterDetail.obtainedAt')}</span>
              <span className="font-medium">
                {new Date(monster.created_at).toLocaleDateString()}
              </span>
            </div>
          </div>
        </div>

        {/* 操作按鈕 */}
        <div className="grid grid-cols-2 gap-4">
          <button className="btn-primary">
            {t('monsterDetail.strengthen')}
          </button>
          <button className="btn-secondary">
            {t('monsterDetail.evolve')}
          </button>
        </div>
      </div>
    </div>
  )
}

export default MonsterDetailPage
