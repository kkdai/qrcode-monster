#!/usr/bin/env node
/**
 * 測試腳本：驗證「每個使用者可以掃描相同 QR Code」的邏輯
 *
 * 測試場景：
 * 1. Player A 掃描 QR Code X → 成功
 * 2. Player A 再次掃描 QR Code X → 失敗（重複）
 * 3. Player B 掃描 QR Code X → 成功（不同玩家）
 */

import Database from 'better-sqlite3'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import { v4 as uuidv4 } from 'uuid'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const dbPath = join(__dirname, '../database/game.db')
const db = new Database(dbPath)

console.log('🧪 測試：每個使用者可以掃描相同的 QR Code\n')

// 測試資料
const qrHash = 'test-qr-hash-' + Date.now()
const playerA = uuidv4()
const playerB = uuidv4()

try {
  // 創建測試玩家
  console.log('📝 步驟 1: 創建測試玩家')
  db.prepare('INSERT INTO players (id, username, email) VALUES (?, ?, ?)').run(
    playerA, 'Player A', 'player-a@test.com'
  )
  db.prepare('INSERT INTO players (id, username, email) VALUES (?, ?, ?)').run(
    playerB, 'Player B', 'player-b@test.com'
  )
  console.log(`✅ Player A: ${playerA}`)
  console.log(`✅ Player B: ${playerB}`)
  console.log(`✅ QR Hash: ${qrHash}\n`)

  // 測試 1: Player A 掃描 QR Code X
  console.log('📝 步驟 2: Player A 掃描 QR Code')
  const checkA1 = db.prepare('SELECT COUNT(*) as count FROM scanned_qrs WHERE qr_hash = ? AND player_id = ?').get(qrHash, playerA)
  console.log(`   檢查 Player A 是否已掃描: ${checkA1.count > 0 ? '是' : '否'}`)

  if (checkA1.count === 0) {
    db.prepare('INSERT INTO scanned_qrs (qr_hash, player_id) VALUES (?, ?)').run(qrHash, playerA)
    console.log('   ✅ Player A 掃描成功\n')
  } else {
    console.log('   ❌ Player A 已掃描過（測試失敗）\n')
    process.exit(1)
  }

  // 測試 2: Player A 再次掃描相同 QR Code
  console.log('📝 步驟 3: Player A 再次掃描相同 QR Code')
  const checkA2 = db.prepare('SELECT COUNT(*) as count FROM scanned_qrs WHERE qr_hash = ? AND player_id = ?').get(qrHash, playerA)
  console.log(`   檢查 Player A 是否已掃描: ${checkA2.count > 0 ? '是' : '否'}`)

  if (checkA2.count > 0) {
    console.log('   ✅ 正確阻止 Player A 重複掃描\n')
  } else {
    console.log('   ❌ 錯誤：應該阻止重複掃描（測試失敗）\n')
    process.exit(1)
  }

  // 測試 3: Player B 掃描相同 QR Code
  console.log('📝 步驟 4: Player B 掃描相同 QR Code')
  const checkB1 = db.prepare('SELECT COUNT(*) as count FROM scanned_qrs WHERE qr_hash = ? AND player_id = ?').get(qrHash, playerB)
  console.log(`   檢查 Player B 是否已掃描: ${checkB1.count > 0 ? '是' : '否'}`)

  if (checkB1.count === 0) {
    db.prepare('INSERT INTO scanned_qrs (qr_hash, player_id) VALUES (?, ?)').run(qrHash, playerB)
    console.log('   ✅ Player B 掃描成功（不同玩家可掃描相同 QR Code）\n')
  } else {
    console.log('   ❌ Player B 不應該被阻止（測試失敗）\n')
    process.exit(1)
  }

  // 驗證資料庫狀態
  console.log('📊 驗證資料庫狀態:')
  const records = db.prepare('SELECT * FROM scanned_qrs WHERE qr_hash = ?').all(qrHash)
  console.log(`   該 QR Code 的掃描記錄數量: ${records.length}`)
  records.forEach((record, index) => {
    const playerName = record.player_id === playerA ? 'Player A' : 'Player B'
    console.log(`   記錄 ${index + 1}: ${playerName} (${record.player_id})`)
  })

  // 清理測試資料
  console.log('\n🧹 清理測試資料...')
  db.prepare('DELETE FROM scanned_qrs WHERE qr_hash = ?').run(qrHash)
  db.prepare('DELETE FROM players WHERE id IN (?, ?)').run(playerA, playerB)
  console.log('✅ 測試資料已清理')

  console.log('\n✨ 所有測試通過！每個使用者可以掃描相同的 QR Code。')
  db.close()
  process.exit(0)

} catch (error) {
  console.error('\n❌ 測試失敗:', error.message)

  // 清理測試資料
  try {
    db.prepare('DELETE FROM scanned_qrs WHERE qr_hash = ?').run(qrHash)
    db.prepare('DELETE FROM players WHERE id IN (?, ?)').run(playerA, playerB)
  } catch (cleanupError) {
    console.error('清理失敗:', cleanupError.message)
  }

  db.close()
  process.exit(1)
}
