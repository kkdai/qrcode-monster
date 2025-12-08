#!/usr/bin/env node
/**
 * 重置測試資料腳本
 * 清除本地 SQLite 資料庫中的測試資料，用於開發測試
 *
 * 使用方式：
 *   node scripts/reset-test-data.js
 *   或
 *   npm run reset-db
 */

import Database from 'better-sqlite3'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const dbPath = join(__dirname, '../database/game.db')

console.log('🗑️  重置測試資料...\n')

try {
  const db = new Database(dbPath)

  // 清除掃描記錄
  const scannedQRs = db.prepare('DELETE FROM scanned_qrs').run()
  console.log(`✅ 已清除 ${scannedQRs.changes} 筆 QR Code 掃描記錄`)

  // 清除怪獸（可選）
  const monsters = db.prepare("DELETE FROM monsters WHERE player_id != 'default-player'").run()
  console.log(`✅ 已清除 ${monsters.changes} 筆非預設玩家的怪獸`)

  // 顯示統計
  const stats = {
    players: db.prepare('SELECT COUNT(*) as count FROM players').get().count,
    monsters: db.prepare('SELECT COUNT(*) as count FROM monsters').get().count,
    scannedQRs: db.prepare('SELECT COUNT(*) as count FROM scanned_qrs').get().count,
  }

  console.log('\n📊 目前資料庫狀態：')
  console.log(`   玩家數量: ${stats.players}`)
  console.log(`   怪獸數量: ${stats.monsters}`)
  console.log(`   掃描記錄: ${stats.scannedQRs}`)

  db.close()
  console.log('\n✨ 測試資料重置完成！')
} catch (error) {
  console.error('❌ 重置失敗:', error.message)
  process.exit(1)
}
