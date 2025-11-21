import Database from 'better-sqlite3'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import dotenv from 'dotenv'

dotenv.config()

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// 获取数据库路径
const dbPath = process.env.DATABASE_PATH || join(__dirname, '../../database/game.db')

// 创建数据库连接
let db = null

export function getDatabase() {
  if (!db) {
    db = new Database(dbPath)
    db.pragma('foreign_keys = ON')
    console.log(`📦 Database connected: ${dbPath}`)
  }
  return db
}

export function closeDatabase() {
  if (db) {
    db.close()
    db = null
    console.log('📦 Database connection closed')
  }
}

// 导出默认数据库实例
export default getDatabase()
