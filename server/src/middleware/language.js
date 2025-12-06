import { getLanguageFromRequest } from '../utils/i18n.js'

/**
 * 語言偵測中間件
 * 從請求中偵測語言並設置到 req.language
 */
export function languageMiddleware(req, res, next) {
  // 從請求中取得語言
  const language = getLanguageFromRequest(req)

  // 將語言設置到請求物件中，供後續使用
  req.language = language

  next()
}

export default languageMiddleware
