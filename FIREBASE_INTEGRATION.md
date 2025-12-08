# Firebase / Firestore 整合文檔

## 📋 概述

本專案已成功整合 **Firebase Firestore**，並採用**資料庫抽象層**設計，實現：

- ✅ **本地開發**使用 SQLite（快速、離線）
- ✅ **Cloud Run 生產環境**使用 Firestore（雲端、可擴展）
- ✅ **自動環境檢測**，無需手動配置
- ✅ **統一程式碼**，不需要為不同環境寫兩套邏輯

---

## 🏗️ 架構設計

### 資料庫抽象層

```
Application Layer (Controllers, Models)
           ↓
    Database Interface
           ↓
   ┌───────────────┬────────────────┐
   ↓               ↓                ↓
SQLite         Firestore     (未來可擴展)
(本地開發)      (生產環境)
```

### 檔案結構

```
server/
├── src/
│   ├── database/
│   │   ├── index.js          # 環境檢測 & 資料庫工廠
│   │   ├── interface.js      # 資料庫介面定義
│   │   ├── sqlite/
│   │   │   └── index.js      # SQLite 實作
│   │   └── firebase/
│   │       ├── config.js     # Firebase 初始化
│   │       └── index.js      # Firestore 實作
│   └── models/
│       ├── Player.js         # 使用抽象層的統一模型
│       └── Monster.js        # 使用抽象層的統一模型
```

---

## 🔍 環境檢測機制

系統會自動檢測執行環境：

### 檢測邏輯 (`src/database/index.js`)

```javascript
function detectEnvironment() {
  const isCloudRun = process.env.K_SERVICE !== undefined  // Cloud Run 特有變數
  const useFirestore = process.env.USE_FIRESTORE === 'true'
  const isProduction = process.env.NODE_ENV === 'production'
  
  if (isCloudRun || useFirestore || isProduction) {
    return 'firestore'  // 使用 Firestore
  }
  
  return 'sqlite'  // 使用 SQLite
}
```

### 環境對應

| 環境 | 檢測條件 | 使用資料庫 | 日誌輸出 |
|------|---------|-----------|---------|
| 本地開發 | `K_SERVICE` 未定義 | SQLite | `💾 Using SQLite (Local Development)` |
| Cloud Run | `K_SERVICE` 已定義 | Firestore | `📡 Using Firestore (Cloud Database)` |
| 強制 Firestore | `USE_FIRESTORE=true` | Firestore | `📡 Using Firestore (Cloud Database)` |

---

## 🔐 Cloud Run 權限設定

### 不使用 Service Account Key

Cloud Run 環境中，Firebase Admin SDK 會自動使用 **Application Default Credentials (ADC)**：

```javascript
// src/database/firebase/config.js
initializeApp()  // 不需要提供 credentials
```

### Cloud Run IAM 設定

確保你的 Cloud Run 服務帳號有以下權限：

```bash
# 查看服務帳號
gcloud run services describe qrcode-monster --region=asia-east1 --format="value(spec.template.spec.serviceAccountName)"

# 授予 Firestore 權限
gcloud projects add-iam-policy-binding YOUR_PROJECT_ID \
  --member="serviceAccount:YOUR_SERVICE_ACCOUNT@YOUR_PROJECT_ID.iam.gserviceaccount.com" \
  --role="roles/datastore.user"
```

---

## 💾 Firestore 資料結構

### Collections

```
firestore/
├── players/
│   └── {playerId}
│       ├── username: string
│       ├── email: string
│       ├── coins: number
│       ├── level: number
│       ├── exp: number
│       ├── created_at: timestamp
│       └── updated_at: timestamp
│
├── monsters/
│   └── {monsterId}
│       ├── player_id: string (indexed)
│       ├── qr_hash: string
│       ├── name: string
│       ├── element: string (indexed)
│       ├── rarity: string (indexed)
│       ├── level: number
│       ├── hp, max_hp, atk, def, mp, max_mp: number
│       ├── evolution_stage: number
│       ├── is_favorite: boolean
│       ├── created_at: timestamp
│       ├── updated_at: timestamp
│       └── skills/ (subcollection)
│           └── {skillId}
│               ├── skill_id: number
│               └── skill_level: number
│
├── scanned_qrs/
│   └── {qrHash}
│       ├── player_id: string
│       └── scanned_at: timestamp
│
├── skills/
│   └── {skillId}
│       ├── element: string
│       ├── type: string
│       ├── power: number
│       ├── mp_cost: number
│       └── translations/ (subcollection)
│           ├── zh-TW/
│           │   ├── name: string
│           │   └── description: string
│           ├── en/
│           └── ja/
│
└── monster_names/
    └── {element}_{nameIndex}_{language}
        └── name: string
```

### 索引需求

在 Firebase Console 中建立以下複合索引：

```
Collection: monsters
- player_id (Ascending)
- element (Ascending)
- created_at (Descending)

Collection: monsters
- player_id (Ascending)
- rarity (Ascending)
- created_at (Descending)
```

---

## 🧪 本地測試

### 測試 SQLite 模式（預設）

```bash
# 啟動開發伺服器
cd server
npm run dev

# 應該看到：
# 💾 Using SQLite (Local Development)
# ✅ SQLite initialized: .../database/game.db
```

### 重置測試資料

在開發測試時，如果遇到「QR Code 已被掃描」的問題，可以使用重置腳本清除測試資料：

```bash
# 方法 1: 使用 npm 腳本（推薦）
cd server
npm run db:reset

# 方法 2: 手動執行 SQL
sqlite3 database/game.db "DELETE FROM scanned_qrs"
```

**重置腳本會清除：**
- ✅ 所有 QR Code 掃描記錄
- ✅ 非預設玩家的怪獸資料
- ✅ 保留預設玩家（用於測試）

**執行結果範例：**
```
🗑️  重置測試資料...

✅ 已清除 13 筆 QR Code 掃描記錄
✅ 已清除 14 筆非預設玩家的怪獸

📊 目前資料庫狀態：
   玩家數量: 1
   怪獸數量: 0
   掃描記錄: 0

✨ 測試資料重置完成！
```

### 測試 Firestore 模式（本地）

如果要在本地測試 Firestore：

1. 設定環境變數：
```bash
export USE_FIRESTORE=true
export GOOGLE_APPLICATION_CREDENTIALS="/path/to/service-account-key.json"
```

2. 啟動伺服器：
```bash
npm run dev

# 應該看到：
# 📡 Using Firestore (Cloud Database)
# ✅ Firestore initialized successfully
```

---

## 🚀 部署到 Cloud Run

### 自動部署

```bash
git add .
git commit -m "feat: Firebase integration complete"
git push origin main
```

Cloud Build 會自動：
1. 建構 Docker 映像
2. 部署到 Cloud Run
3. **自動使用 Firestore**（因為檢測到 `K_SERVICE` 環境變數）

### 驗證部署

```bash
# 檢查日誌
gcloud run services logs read qrcode-monster --region asia-east1 --limit 20

# 應該看到：
# 📡 Using Firestore (Cloud Database)
# ✅ Firestore initialized successfully
```

---

## 📝 程式碼使用範例

### 模型層（統一介面）

```javascript
// src/models/Player.js
import db from '../database/index.js'  // 自動選擇資料庫

export class Player {
  static async create({ username, email, password_hash }) {
    return db.createPlayer({
      username,
      email,
      password_hash,
      coins: 0,
      level: 1,
      exp: 0
    })
  }

  static async findById(id) {
    return db.getPlayer(id)
  }
}
```

### Controller 層

```javascript
// src/controllers/scanController.js
import { Player } from '../models/Player.js'
import { Monster } from '../models/Monster.js'

export async function scanQRCode(req, res) {
  const player = await Player.getOrCreateDefault()  // 自動使用對應資料庫
  const monster = await Monster.create(player.id, monsterData)
  // ...
}
```

**重點**：程式碼完全相同，不需要判斷環境！

---

## 🔄 資料遷移（SQLite → Firestore）

如果需要將本地 SQLite 資料遷移到 Firestore：

```bash
# 執行遷移腳本（未來實作）
node scripts/migrate-to-firestore.js
```

---

## ⚠️ 注意事項

### SQLite vs Firestore 差異

| 特性 | SQLite | Firestore |
|------|--------|-----------|
| 查詢語法 | SQL | NoSQL |
| 交易 | `db.transaction()` | `db.runTransaction()` |
| 自動 ID | `INTEGER PRIMARY KEY` | 自動產生文件 ID |
| 時間戳 | `CURRENT_TIMESTAMP` | `FieldValue.serverTimestamp()` |
| Join | 支援 | 需手動實作 |

### 抽象層已處理的差異

✅ 時間戳處理
✅ ID 生成
✅ 查詢語法
✅ 交易機制
✅ 關聯資料載入

---

## 📊 效能比較

| 操作 | SQLite (本地) | Firestore (雲端) |
|------|--------------|-----------------|
| 讀取單筆資料 | < 1ms | 50-100ms |
| 批次查詢 | < 5ms | 100-200ms |
| 寫入資料 | < 1ms | 50-150ms |
| 離線可用 | ✅ | ❌ |
| 多用戶同步 | ❌ | ✅ |

---

## 🎯 未來擴展

資料庫抽象層設計允許輕鬆新增其他資料庫：

```javascript
// 未來可新增
import PostgreSQLDB from './database/postgresql/index.js'
import MongoDBDatabase from './database/mongodb/index.js'

function getDatabaseInstance() {
  if (usePostgreSQL) return new PostgreSQLDB()
  if (useMongoDB) return new MongoDBDatabase()
  // ...
}
```

---

## ✅ 整合完成清單

- [x] 安裝 Firebase Admin SDK
- [x] 創建資料庫抽象層架構
- [x] 實作 SQLite 適配器
- [x] 實作 Firestore 適配器
- [x] 更新所有模型使用抽象層
- [x] 環境自動檢測
- [x] 本地測試通過
- [x] Cloud Run IAM 文檔

---

---

## 📝 更新歷史

### v1.1.0 (2025-12-08) - Per-Player QR Code Scanning

**重要變更：QR Code 掃描邏輯改為「每個使用者」獨立**

**問題背景：**
- 舊版：QR Code 一旦被掃描過，就無法再被其他人掃描（全域鎖定）
- 新版：每個使用者可以掃描相同的 QR Code，只限制「同一使用者不能重複掃描」

**修改項目：**

1. **資料庫結構變更** (`scanned_qrs` 表)
   - 舊：`PRIMARY KEY (qr_hash)` - 單一主鍵
   - 新：`PRIMARY KEY (qr_hash, player_id)` - 複合主鍵
   - 遷移腳本：`database/migrate-scanned-qrs.sql`

2. **資料庫介面更新** (`src/database/interface.js`)
   ```javascript
   // 舊：async isQRScanned(qrHash)
   // 新：async isQRScanned(qrHash, playerId)
   ```

3. **SQLite 實作** (`src/database/sqlite/index.js`)
   - WHERE 條件從 `qr_hash = ?` 改為 `qr_hash = ? AND player_id = ?`

4. **Firestore 實作** (`src/database/firebase/index.js`)
   - 文檔 ID 從 `qrHash` 改為複合 ID `${qrHash}_${playerId}`

5. **模型層更新** (`src/models/Monster.js`)
   - `isQRHashScanned(qrHash, playerId)` - 新增 playerId 參數

6. **Controller 修正** (`src/controllers/scanController.js`)
   - ✅ 加入所有缺少的 `await` 關鍵字（共 8 處）
   - ✅ 傳入 `playerId` 參數到 `isQRHashScanned()`

**測試驗證：**
- 測試腳本：`scripts/test-per-player-scan.js`
- 測試場景：
  - Player A 掃描 QR Code X → ✅ 成功
  - Player A 再次掃描 QR Code X → ✅ 正確阻止重複
  - Player B 掃描 QR Code X → ✅ 成功（不同玩家）

**向後相容性：**
- ⚠️ **Breaking Change** - 需要執行資料庫遷移腳本
- 舊的 `scanned_qrs` 資料會在遷移時保留

---

### v1.0.0 (2025-12-08) - Firebase Integration Complete

初始版本：完成 Firebase/Firestore 整合

**最後更新**: 2025-12-08
**版本**: 1.1.0 (Per-Player QR Code Scanning)
