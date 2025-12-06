import i18next from 'i18next'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// 載入語言資源
const loadResources = () => {
  const languages = ['en', 'zh-TW', 'ja']
  const resources = {}

  for (const lng of languages) {
    try {
      const messagesPath = join(__dirname, `../locales/${lng}/messages.json`)
      const messagesData = readFileSync(messagesPath, 'utf-8')
      resources[lng] = {
        messages: JSON.parse(messagesData),
      }
    } catch (error) {
      console.error(`Failed to load language file for ${lng}:`, error.message)
    }
  }

  return resources
}

// 初始化 i18next
i18next.init({
  // 語言資源
  resources: loadResources(),

  // 預設語言
  fallbackLng: 'zh-TW',
  lng: 'zh-TW',

  // 支援的語言
  supportedLngs: ['en', 'zh-TW', 'ja'],

  // 命名空間
  ns: ['messages'],
  defaultNS: 'messages',

  // 插值設定
  interpolation: {
    escapeValue: false, // 不需要轉義
  },

  // Debug 模式
  debug: process.env.NODE_ENV === 'development',
})

export default i18next
