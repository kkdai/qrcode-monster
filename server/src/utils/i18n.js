import i18n from '../config/i18n.js'

/**
 * 取得翻譯文字
 * @param {string} key - 翻譯鍵值
 * @param {object} options - 插值選項
 * @param {string} lng - 語言代碼 (可選)
 * @returns {string} 翻譯後的文字
 */
export function t(key, options = {}, lng = null) {
  if (lng) {
    return i18n.t(key, { ...options, lng })
  }
  return i18n.t(key, options)
}

/**
 * 從 HTTP 請求中取得語言
 * @param {object} req - Express 請求物件
 * @returns {string} 語言代碼
 */
export function getLanguageFromRequest(req) {
  // 優先順序：
  // 1. Query parameter (?lang=en)
  // 2. Header (Accept-Language)
  // 3. 預設語言 (zh-TW)

  const queryLang = req.query.lang
  if (queryLang && i18n.languages.includes(queryLang)) {
    return queryLang
  }

  const headerLang = req.headers['accept-language']
  if (headerLang) {
    // 解析 Accept-Language header
    // 例如: "en-US,en;q=0.9,zh-TW;q=0.8"
    const languages = headerLang.split(',').map(lang => {
      const parts = lang.trim().split(';')
      return parts[0]
    })

    // 尋找支援的語言
    for (const lang of languages) {
      if (i18n.languages.includes(lang)) {
        return lang
      }

      // 檢查語言的主要部分（例如 'en' from 'en-US'）
      const mainLang = lang.split('-')[0]
      const matchedLang = i18n.languages.find(l => l.startsWith(mainLang))
      if (matchedLang) {
        return matchedLang
      }
    }
  }

  return i18n.options.fallbackLng[0] || 'zh-TW'
}

/**
 * 取得稀有度的翻譯
 * @param {string} rarity - 稀有度 (common/rare/epic/legendary)
 * @param {string} lng - 語言代碼
 * @returns {string} 翻譯後的稀有度
 */
export function getRarityTranslation(rarity, lng = 'zh-TW') {
  return i18n.t(`rarity.${rarity}`, { lng })
}

export default {
  t,
  getLanguageFromRequest,
  getRarityTranslation,
}
