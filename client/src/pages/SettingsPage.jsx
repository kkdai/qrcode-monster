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
          <h2 className="font-bold mb-2">🏪 商店</h2>
          <p className="text-sm text-gray-600">購買強化道具、擴充背包容量</p>
        </div>

        <div className="card">
          <h2 className="font-bold mb-2">✅ 每日任務</h2>
          <p className="text-sm text-gray-600">完成任務獲得獎勵</p>
        </div>

        <div className="card">
          <h2 className="font-bold mb-2">🏆 成就系統</h2>
          <p className="text-sm text-gray-600">解鎖成就獲得特殊獎勵</p>
        </div>

        <div className="card">
          <h2 className="font-bold mb-2">⚙️ 系統設定</h2>
          <p className="text-sm text-gray-600">音效、語言、帳號管理</p>
        </div>

        <div className="card">
          <h2 className="font-bold mb-2">👤 玩家資訊</h2>
          <p className="text-sm text-gray-600">查看個人資料、遊戲統計</p>
        </div>

        <div className="card">
          <h2 className="font-bold mb-2">ℹ️ 關於遊戲</h2>
          <p className="text-sm text-gray-600">版本資訊、使用說明</p>
        </div>
      </div>
    </div>
  )
}

export default SettingsPage
