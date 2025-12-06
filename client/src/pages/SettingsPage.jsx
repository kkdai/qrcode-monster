import { useTranslation } from 'react-i18next'
import LanguageSelector from '../components/LanguageSelector'

function SettingsPage() {
  const { t } = useTranslation()

  return (
    <div className="p-4 pb-24">
      <h1 className="text-2xl font-bold mb-4">{t('settings.title')}</h1>

      <div className="space-y-4">
        {/* 語言選擇器 */}
        <LanguageSelector />

        <div className="card">
          <h2 className="font-bold mb-2">🏪 {t('settings.shop.title')}</h2>
          <p className="text-sm text-gray-600">{t('settings.shop.description')}</p>
        </div>

        <div className="card">
          <h2 className="font-bold mb-2">✅ {t('settings.dailyQuests.title')}</h2>
          <p className="text-sm text-gray-600">{t('settings.dailyQuests.description')}</p>
        </div>

        <div className="card">
          <h2 className="font-bold mb-2">🏆 {t('settings.achievements.title')}</h2>
          <p className="text-sm text-gray-600">{t('settings.achievements.description')}</p>
        </div>

        <div className="card">
          <h2 className="font-bold mb-2">⚙️ {t('settings.systemSettings.title')}</h2>
          <p className="text-sm text-gray-600">{t('settings.systemSettings.description')}</p>
        </div>

        <div className="card">
          <h2 className="font-bold mb-2">👤 {t('settings.playerInfo.title')}</h2>
          <p className="text-sm text-gray-600">{t('settings.playerInfo.description')}</p>
        </div>

        <div className="card">
          <h2 className="font-bold mb-2">ℹ️ {t('settings.about.title')}</h2>
          <p className="text-sm text-gray-600">{t('settings.about.description')}</p>
        </div>
      </div>
    </div>
  )
}

export default SettingsPage
