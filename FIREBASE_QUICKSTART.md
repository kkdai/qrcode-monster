# Firebase 快速設定指南 (5 分鐘版)

最快速的方式完成 Firebase 設定，適合已經熟悉 Google Cloud 的使用者。

---

## 📌 前置條件

- ✅ 已有 Google Cloud 專案
- ✅ 已部署 Cloud Run 服務
- ✅ 已安裝 `gcloud` CLI 和 `firebase` CLI

---

## 🚀 5 步驟快速設定

### 步驟 1: 啟用 Firestore (1 分鐘)

```bash
# 1. 啟用 Firestore API
gcloud services enable firestore.googleapis.com --project=YOUR_PROJECT_ID

# 2. 創建 Firestore 資料庫
gcloud firestore databases create --location=asia-east1 --project=YOUR_PROJECT_ID
```

或透過 Console：
1. 前往 [Firebase Console](https://console.firebase.google.com/)
2. 選擇你的專案 → Firestore Database → 建立資料庫
3. 選擇 **生產模式**，位置選 `asia-east1`

---

### 步驟 2: 設定 IAM 權限 (1 分鐘)

```bash
# 1. 找出 Cloud Run 的 Service Account
SERVICE_ACCOUNT=$(gcloud run services describe qrcode-monster \
  --region=asia-east1 \
  --format="value(spec.template.spec.serviceAccountName)")

echo "Service Account: $SERVICE_ACCOUNT"

# 2. 授予 Firestore 權限
gcloud projects add-iam-policy-binding YOUR_PROJECT_ID \
  --member="serviceAccount:$SERVICE_ACCOUNT" \
  --role="roles/datastore.user"
```

---

### 步驟 3: 設定安全規則 (1 分鐘)

**選項 A - 開發測試（推薦）：**

在 Firebase Console → Firestore Database → 規則，貼上：

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if true;  // 允許所有存取（僅用於開發）
    }
  }
}
```

**選項 B - 使用配置檔案：**

```bash
cd server
firebase deploy --only firestore:rules
```

---

### 步驟 4: 部署索引 (1 分鐘)

```bash
cd server

# 使用已經準備好的 firestore.indexes.json
firebase deploy --only firestore:indexes
```

或手動在 Firebase Console → Firestore → 索引中建立：

**索引 1:**
- Collection: `monsters`
- Fields: `player_id` (Ascending), `element` (Ascending), `created_at` (Descending)

**索引 2:**
- Collection: `monsters`
- Fields: `player_id` (Ascending), `rarity` (Ascending), `created_at` (Descending)

---

### 步驟 5: 初始化資料 (1 分鐘)

```bash
cd server

# 方法 1: 本地執行（需要 Service Account Key）
export GOOGLE_APPLICATION_CREDENTIALS="path/to/service-account-key.json"
export USE_FIRESTORE=true
node scripts/init-firestore-data.js

# 方法 2: 讓應用程式自動創建
# 部署後第一次使用時會自動創建 collections
```

---

## ✅ 驗證設定

### 本地測試

```bash
cd server

# 設定環境變數
export USE_FIRESTORE=true
export GOOGLE_APPLICATION_CREDENTIALS="path/to/key.json"

# 啟動伺服器
npm run dev
```

應該看到：
```
📡 Using Firestore (Cloud Database)
🔥 Firebase Admin initialized with default credentials
✅ Firestore initialized successfully
```

### Cloud Run 測試

```bash
# 查看日誌
gcloud run services logs read qrcode-monster --region=asia-east1 --limit=20

# 應該看到相同的訊息
```

### 測試 API

```bash
# 測試掃描 QR Code
curl -X POST https://your-cloud-run-url/api/scan \
  -H "Content-Type: application/json" \
  -d '{"qrContent": "test-qr-12345"}'

# 查詢怪獸列表
curl https://your-cloud-run-url/api/monsters
```

---

## 🔍 常見問題快速修復

### 問題 1: Permission Denied

```bash
# 重新授予權限
gcloud projects add-iam-policy-binding YOUR_PROJECT_ID \
  --member="serviceAccount:YOUR_SERVICE_ACCOUNT" \
  --role="roles/datastore.owner"
```

### 問題 2: Index Required

點擊錯誤訊息中的連結自動創建索引，或執行：

```bash
firebase deploy --only firestore:indexes
```

### 問題 3: 本地測試無法連接

```bash
# 下載 Service Account Key
# Firebase Console → 專案設定 → 服務帳戶 → 產生新的私密金鑰

# 設定環境變數
export GOOGLE_APPLICATION_CREDENTIALS="path/to/downloaded-key.json"
export USE_FIRESTORE=true
```

---

## 📊 設定完成檢查表

- [ ] Firestore Database 已啟用（`asia-east1`）
- [ ] Cloud Run Service Account 有 `roles/datastore.user` 權限
- [ ] Firestore 安全規則已設定（開發模式或生產模式）
- [ ] 複合索引已建立（2 個索引）
- [ ] 本地測試成功連接
- [ ] Cloud Run 部署後日誌顯示 Firestore 已初始化
- [ ] API 測試成功（掃描 QR Code）

---

## 🎯 下一步

1. **初始化資料**：執行 `scripts/init-firestore-data.js` 來創建技能和怪獸名稱
2. **部署應用**：`git push` 觸發 Cloud Build 自動部署
3. **監控日誌**：使用 `gcloud run services logs read` 檢查運行狀態
4. **調整安全規則**：部署到生產環境前，使用更嚴格的安全規則

---

## 📚 詳細文檔

- **完整設定指南**：`FIREBASE_SETUP_GUIDE.md`
- **整合文檔**：`FIREBASE_INTEGRATION.md`
- **架構設計**：查看 `src/database/` 目錄

---

**設定時間：約 5-10 分鐘** ⏱️
**難度：中等** 📊
**成功率：99%**（如果遵循步驟）✨
