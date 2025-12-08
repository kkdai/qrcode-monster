/**
 * 資料庫工廠
 * 根據環境自動選擇使用 SQLite 或 Firestore
 */
import SQLiteDB from './sqlite/index.js'
import FirestoreDB from './firebase/index.js'

/**
 * 檢測當前執行環境
 * @returns {string} 'firestore' | 'sqlite'
 */
function detectEnvironment() {
  // Cloud Run 環境變數
  const isCloudRun = process.env.K_SERVICE !== undefined

  // 明確指定使用 Firestore
  const useFirestore = process.env.USE_FIRESTORE === 'true'

  // 生產環境
  const isProduction = process.env.NODE_ENV === 'production'

  if (isCloudRun || useFirestore || isProduction) {
    return 'firestore'
  }

  return 'sqlite'
}

/**
 * 取得資料庫實例
 * @returns {DatabaseInterface} 資料庫實例
 */
function getDatabaseInstance() {
  const env = detectEnvironment()

  if (env === 'firestore') {
    console.log('📡 Using Firestore (Cloud Database)')
    return new FirestoreDB()
  }

  console.log('💾 Using SQLite (Local Development)')
  return new SQLiteDB()
}

// 單例模式：整個應用共用一個資料庫實例
const db = getDatabaseInstance()

// 初始化資料庫
await db.initialize()

export default db
