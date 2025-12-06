import { useTranslation } from 'react-i18next'

function BattlePage() {
  const { t } = useTranslation()

  return (
    <div className="p-4 pb-24">
      <h1 className="text-2xl font-bold mb-4">{t('battle.title')}</h1>
      <div className="card">
        <p className="text-gray-600">{t('battle.comingSoon')}</p>
        <p className="text-sm text-gray-500 mt-2">
          {t('battle.description')}
        </p>
      </div>
    </div>
  )
}

export default BattlePage
