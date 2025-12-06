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
    debug: process.env.NODE_ENV === 'development', // 開發模式顯示 debug 訊息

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

    // 非嚴格模式，允許 fallback
    nonExplicitSupportedLngs: true,
  })

export default i18n
