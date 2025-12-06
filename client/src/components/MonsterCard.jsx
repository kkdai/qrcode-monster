import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Heart, Sparkles } from 'lucide-react'

function MonsterCard({ monster }) {
  const navigate = useNavigate()
  const { t } = useTranslation()

  const elementColors = {
    fire: 'from-orange-400 to-red-500',
    water: 'from-blue-400 to-blue-600',
    electric: 'from-yellow-400 to-yellow-600',
    wood: 'from-green-400 to-green-600',
  }

  const rarityColors = {
    common: 'border-gray-400',
    rare: 'border-blue-500',
    epic: 'border-purple-500',
    legendary: 'border-orange-500',
  }

  const rarityBgColors = {
    common: 'bg-gray-100',
    rare: 'bg-blue-100',
    epic: 'bg-purple-100',
    legendary: 'bg-orange-100',
  }

  const rarityTextColors = {
    common: 'text-gray-700',
    rare: 'text-blue-700',
    epic: 'text-purple-700',
    legendary: 'text-orange-700',
  }

  const elementEmojis = {
    fire: '🔥',
    water: '💧',
    electric: '⚡',
    wood: '🌿',
  }

  return (
    <div
      onClick={() => navigate(`/monster/${monster.id}`)}
      className={`bg-white rounded-lg shadow-md overflow-hidden cursor-pointer hover:shadow-xl transition-all active:scale-95 border-2 ${
        rarityColors[monster.rarity]
      }`}
    >
      {/* 头部背景 */}
      <div className={`bg-gradient-to-br ${elementColors[monster.element]} p-4 relative`}>
        {monster.is_favorite ? (
          <Heart className="absolute top-2 right-2 text-red-500 fill-current" size={20} />
        ) : null}

        {/* 怪物图标 */}
        <div className="text-6xl text-center">
          {elementEmojis[monster.element]}
        </div>

        {/* 等级显示 */}
        <div className="absolute bottom-2 left-2 bg-black bg-opacity-50 text-white px-2 py-1 rounded text-xs font-bold">
          Lv.{monster.level}
        </div>

        {/* 稀有度显示 */}
        {monster.rarity === 'legendary' && (
          <Sparkles className="absolute top-2 left-2 text-yellow-300" size={20} />
        )}
      </div>

      {/* 怪物信息 */}
      <div className="p-3">
        <h3 className="font-bold text-lg mb-1 truncate">{monster.name}</h3>

        {/* 稀有度标签 */}
        <div
          className={`inline-block px-2 py-1 rounded text-xs font-bold mb-2 ${rarityBgColors[monster.rarity]} ${rarityTextColors[monster.rarity]}`}
        >
          {t(`rarity.${monster.rarity}`)}
        </div>

        {/* 属性条 */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-gray-600">{t('monsterDetail.hp')}</span>
            <span className="font-bold">{monster.hp}/{monster.max_hp}</span>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-1.5">
            <div
              className="bg-red-500 h-1.5 rounded-full"
              style={{ width: `${(monster.hp / monster.max_hp) * 100}%` }}
            ></div>
          </div>

          <div className="flex justify-between text-xs mt-2">
            <div>
              <span className="text-gray-600">{t('monsterDetail.attack')}:</span>
              <span className="font-bold ml-1">{monster.atk}</span>
            </div>
            <div>
              <span className="text-gray-600">{t('monsterDetail.defense')}:</span>
              <span className="font-bold ml-1">{monster.def}</span>
            </div>
            <div>
              <span className="text-gray-600">{t('monsterDetail.mp')}:</span>
              <span className="font-bold ml-1">{monster.mp}</span>
            </div>
          </div>
        </div>

        {/* 技能數量 */}
        {monster.skills && monster.skills.length > 0 && (
          <div className="mt-2 text-xs text-gray-500">
            {t('monsterDetail.skillsCount', { count: monster.skills.length })}
          </div>
        )}
      </div>
    </div>
  )
}

export default MonsterCard
