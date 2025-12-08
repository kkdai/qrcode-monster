# Firebase / Firestore 設定總覽

本專案的 Firebase 整合已完成！以下是所有相關的設定文件和資源。

---

## 📚 文檔導覽

### 1️⃣ 快速開始（推薦新手）
**檔案：`FIREBASE_QUICKSTART.md`**
- ⏱️ **5-10 分鐘**快速設定
- 📝 簡化版指令，一次一步
- ✅ 包含驗證檢查清單
- 適合：想快速完成設定的使用者

### 2️⃣ 完整設定指南（詳細版）
**檔案：`FIREBASE_SETUP_GUIDE.md`**
- 📖 **完整詳細**的設定步驟
- 🔐 包含安全規則和 IAM 權限
- 💾 Firestore 資料結構規劃
- 🧪 測試和驗證方法
- ⚠️ 常見問題和解決方案
- 適合：想深入了解每個步驟的使用者

### 3️⃣ 整合技術文檔
**檔案：`FIREBASE_INTEGRATION.md`**
- 🏗️ 資料庫抽象層架構設計
- 🔄 環境自動切換機制（SQLite ↔ Firestore）
- 📊 效能比較和最佳實踐
- 📝 更新歷史（含 v1.1.0 Per-Player QR Scanning）
- 適合：開發者了解技術實作細節

---

## 🛠️ 設定工具和腳本

### 配置檔案（已準備好）

```
server/
├── firestore.rules          # Firestore 安全規則範本
├── firestore.indexes.json   # 複合索引定義
└── scripts/
    ├── init-firestore-data.js      # 初始化技能和怪獸名稱
    ├── reset-test-data.js          # 重置本地測試資料
    └── test-per-player-scan.js     # 測試每個玩家掃描邏輯
```

### 使用方式

#### 初始化 Firestore 資料
```bash
cd server
export GOOGLE_APPLICATION_CREDENTIALS="path/to/service-account-key.json"
export USE_FIRESTORE=true
node scripts/init-firestore-data.js
```

#### 重置本地測試資料
```bash
cd server
npm run db:reset
```

#### 測試每個玩家掃描邏輯
```bash
cd server
node scripts/test-per-player-scan.js
```

---

## 🎯 建議的設定流程

### 新手推薦流程

1. **閱讀快速開始**
   - 開啟 `FIREBASE_QUICKSTART.md`
   - 按照 5 個步驟執行

2. **啟用 Firestore**
   ```bash
   gcloud firestore databases create --location=asia-east1
   ```

3. **設定權限**
   ```bash
   gcloud projects add-iam-policy-binding YOUR_PROJECT_ID \
     --member="serviceAccount:YOUR_SERVICE_ACCOUNT" \
     --role="roles/datastore.user"
   ```

4. **部署安全規則**（開發模式）
   - 在 Firebase Console 中設定允許所有讀寫的規則

5. **部署索引**
   ```bash
   firebase deploy --only firestore:indexes
   ```

6. **初始化資料**
   ```bash
   node scripts/init-firestore-data.js
   ```

7. **測試連接**
   ```bash
   npm run dev
   # 應該看到：📡 Using Firestore (Cloud Database)
   ```

### 進階使用者流程

1. 閱讀 `FIREBASE_SETUP_GUIDE.md` 了解完整架構
2. 閱讀 `FIREBASE_INTEGRATION.md` 了解實作細節
3. 自訂 `firestore.rules` 安全規則
4. 根據需求修改 `firestore.indexes.json`
5. 自訂 `init-firestore-data.js` 初始化更多資料

---

## 🗂️ Firestore 資料結構

### Collections 概覽

```
firestore/
├── players/              # 玩家資料
├── monsters/             # 怪獸資料
│   └── skills/          # (subcollection) 怪獸技能
├── scanned_qrs/          # QR Code 掃描記錄
├── skills/               # 技能主表
│   └── translations/    # (subcollection) 技能翻譯
└── monster_names/        # 怪獸名稱翻譯
```

### 複合索引需求

1. **monsters**: `player_id` + `element` + `created_at`
2. **monsters**: `player_id` + `rarity` + `created_at`
3. **monsters**: `player_id` + `is_favorite` + `created_at`

**索引檔案**：`server/firestore.indexes.json`

---

## 🔐 安全規則

### 開發階段（寬鬆）

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if true;
    }
  }
}
```

⚠️ **警告**：僅用於開發測試，不適合生產環境！

### 生產階段（嚴格）

使用 `server/firestore.rules` 中的範本，包含：
- ✅ Cloud Run Service Account 完全存取
- ✅ 使用者只能操作自己的資料
- ✅ 唯讀資料（技能、怪獸名稱）對所有人開放
- ✅ 防止惡意操作和資料洩露

---

## 🚀 部署流程

### 本地開發

```bash
# 使用 SQLite（預設）
cd server
npm run dev
# 輸出：💾 Using SQLite (Local Development)
```

### 本地測試 Firestore

```bash
# 強制使用 Firestore
export USE_FIRESTORE=true
export GOOGLE_APPLICATION_CREDENTIALS="path/to/key.json"
npm run dev
# 輸出：📡 Using Firestore (Cloud Database)
```

### 部署到 Cloud Run

```bash
# 推送代碼，觸發 Cloud Build
git add .
git commit -m "feat: Firebase integration complete"
git push origin main

# 查看部署日誌
gcloud run services logs read qrcode-monster --region=asia-east1
```

Cloud Run 會自動：
- ✅ 檢測 Cloud Run 環境（`K_SERVICE` 變數）
- ✅ 使用 Firestore（自動切換）
- ✅ 使用 Application Default Credentials（無需 Key）

---

## 📊 環境切換機制

系統會**自動檢測**執行環境：

| 環境 | 檢測條件 | 使用資料庫 | 日誌輸出 |
|------|---------|-----------|---------|
| 本地開發 | `K_SERVICE` 未定義 | SQLite | `💾 Using SQLite` |
| Cloud Run | `K_SERVICE` 已定義 | Firestore | `📡 Using Firestore` |
| 強制 Firestore | `USE_FIRESTORE=true` | Firestore | `📡 Using Firestore` |

**設計理念**：同一套程式碼，無需修改，自動適配環境！

---

## ✅ 設定檢查清單

### 必須完成

- [ ] Firestore Database 已啟用（位置：`asia-east1` 或 `asia-northeast1`）
- [ ] Cloud Run Service Account 有 `roles/datastore.user` 權限
- [ ] Firestore 安全規則已設定（開發或生產模式）
- [ ] 複合索引已建立（3 個索引）

### 推薦完成

- [ ] 執行 `init-firestore-data.js` 初始化技能和名稱
- [ ] 本地測試：SQLite 模式正常運作
- [ ] 本地測試：Firestore 模式正常運作
- [ ] Cloud Run 部署後日誌顯示 Firestore 已初始化
- [ ] API 端點測試通過（掃描 QR Code、查詢怪獸）

### 選用完成

- [ ] 自訂 `firestore.rules` 安全規則
- [ ] 設定 Firebase CLI 自動部署
- [ ] 配置 Cloud Build 自動部署索引和規則
- [ ] 建立資料備份策略

---

## 🆘 需要幫助？

### 常見問題

1. **Permission Denied**
   - 檢查 IAM 權限
   - 檢查 Firestore 安全規則

2. **Index Required**
   - 點擊錯誤訊息中的連結
   - 或執行 `firebase deploy --only firestore:indexes`

3. **本地無法連接**
   - 確認已設定 `GOOGLE_APPLICATION_CREDENTIALS`
   - 下載 Service Account Key JSON

### 文檔索引

- **快速設定**：`FIREBASE_QUICKSTART.md` 第 1-5 步驟
- **安全規則**：`FIREBASE_SETUP_GUIDE.md` 步驟 4
- **IAM 權限**：`FIREBASE_SETUP_GUIDE.md` 步驟 5
- **資料結構**：`FIREBASE_INTEGRATION.md` 第 106-161 行
- **技術架構**：`FIREBASE_INTEGRATION.md` 第 14-46 行

---

## 🎉 完成！

設定完成後，你的應用程式將：

- ✅ **本地開發**使用 SQLite（快速、離線）
- ✅ **Cloud Run 生產**使用 Firestore（雲端、可擴展）
- ✅ **自動環境檢測**，無需手動配置
- ✅ **統一程式碼**，不需要為不同環境寫兩套邏輯

**現在開始設定吧！建議從 `FIREBASE_QUICKSTART.md` 開始。** 🚀
