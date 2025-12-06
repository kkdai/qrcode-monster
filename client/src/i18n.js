import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import LanguageDetector from 'i18next-browser-languagedetector'

import enTranslation from './locales/en/translation.json'
import zhTWTranslation from './locales/zh-TW/translation.json'
import jaTranslation from './locales/ja/translation.json'

// 語言資源
const resources = {
  en: {
    translation: enTranslation,
  },
  'zh-TW': {
    translation: zhTWTranslation,
  },
  ja: {
    translation: jaTranslation,
  },
}

// 初始化 i18next
i18n
  // 偵測用戶語言
  .use(LanguageDetector)
  // 將 i18n 傳給 react-i18next
  .use(initReactI18next)
  // 初始化配置
  .init({
    resources,
    fallbackLng: 'zh-TW', // 預設語言
    debug: true, // 開啟 debug 模式以查看翻譯載入狀態

    // 語言偵測順序
    detection: {
      order: ['localStorage', 'navigator', 'htmlTag'],
      caches: ['localStorage'], // 將語言選擇儲存在 localStorage
      lookupLocalStorage: 'i18nextLng',
    },

    interpolation: {
      escapeValue: false, // React 已經處理了 XSS
    },

    // 支援的語言
    supportedLngs: ['en', 'zh-TW', 'ja'],

    // 載入語言失敗時的行為
    load: 'currentOnly',

    // 關鍵設定：當翻譯鍵值找不到時的行為
    returnEmptyString: false,
    returnNull: false,
    saveMissing: false,

    // React specific
    react: {
      useSuspense: false,
    },
  })

// 確保初始化完成後記錄當前語言
i18n.on('initialized', (options) => {
  console.log('i18n initialized with language:', i18n.language)
  console.log('Available resources:', Object.keys(i18n.options.resources))
})

// 監聽語言變更
i18n.on('languageChanged', (lng) => {
  console.log('Language changed to:', lng)
})

export default i18n
