# Firebase / Firestore 設定指南

完整的 Firebase 專案設定步驟，包含 Firestore 資料庫、索引、安全規則、和 Cloud Run 權限。

---

## 📋 前置準備

1. Google Cloud 專案（應該已經有了，用於 Cloud Run）
2. Firebase CLI（選用）

```bash
npm install -g firebase-tools
firebase login
```

---

## 🔥 步驟 1: 啟用 Firebase

### 1.1 在 Google Cloud Console 中啟用 Firebase

1. 前往 [Firebase Console](https://console.firebase.google.com/)
2. 點擊「新增專案」或「Add project」
3. 選擇你現有的 Google Cloud 專案（qrcode-monster）
4. 確認 Firebase 服務條款
5. 點擊「繼續」

### 1.2 啟用 Firestore Database

1. 在 Firebase Console 左側選單，點擊「Firestore Database」
2. 點擊「建立資料庫」
3. 選擇模式：
   - **生產模式（Production mode）** - 推薦
   - 位置：選擇 `asia-east1` (台灣) 或 `asia-northeast1` (日本)
4. 點擊「啟用」

---

## 💾 步驟 2: 建立 Firestore Collections

Firestore 是 NoSQL 資料庫，**不需要預先建立 collection**，但建議先了解結構。

### 2.1 資料結構規劃

```
firestore/
├── players/                    # 玩家資料
│   └── {playerId} (document)
│       ├── username: string
│       ├── email: string
│       ├── password_hash: string
│       ├── coins: number
│       ├── level: number
│       ├── exp: number
│       ├── created_at: timestamp
│       └── updated_at: timestamp
│
├── monsters/                   # 怪獸資料
│   └── {monsterId} (document)
│       ├── player_id: string (indexed)
│       ├── qr_hash: string
│       ├── name: string
│       ├── element: string (indexed)
│       ├── rarity: string (indexed)
│       ├── level: number
│       ├── hp, max_hp: number
│       ├── atk, def: number
│       ├── mp, max_mp: number
│       ├── exp: number
│       ├── evolution_stage: number
│       ├── is_favorite: boolean
│       ├── created_at: timestamp
│       ├── updated_at: timestamp
│       └── skills/ (subcollection)
│           └── {skillId} (document)
│               ├── skill_id: number
│               └── skill_level: number
│
├── scanned_qrs/                # QR Code 掃描記錄
│   └── {qrHash}_{playerId} (document)  # 複合 ID
│       ├── qr_hash: string
│       ├── player_id: string
│       └── scanned_at: timestamp
│
├── skills/                     # 技能主表
│   └── {skillId} (document)
│       ├── element: string
│       ├── type: string (attack/heal/buff/debuff)
│       ├── power: number
│       ├── mp_cost: number
│       └── translations/ (subcollection)
│           ├── zh-TW/ (document)
│           │   ├── name: string
│           │   └── description: string
│           ├── en/ (document)
│           └── ja/ (document)
│
└── monster_names/              # 怪獸名稱翻譯
    └── {element}_{nameIndex}_{language} (document)
        └── name: string
```

### 2.2 自動建立 Collections

當你的應用程式第一次寫入資料時，Firestore 會自動建立 collections。

**選項 A：讓應用程式自動建立**
- 部署 Cloud Run 後，第一次使用時會自動建立

**選項 B：手動建立測試資料**
- 在 Firebase Console 中手動新增測試文檔

---

## 🔐 步驟 3: 設定 Firestore 索引

### 3.1 為什麼需要索引？

Firestore 需要索引來支援複雜查詢（多個 WHERE 條件 + ORDER BY）。

### 3.2 建立索引（方法 1：Firebase Console）

1. 前往 Firebase Console → Firestore Database → 索引（Indexes）
2. 點擊「新增索引」
3. 建立以下索引：

#### 索引 1: monsters - player_id + element + created_at
```
Collection ID: monsters
Fields indexed:
  - player_id (Ascending)
  - element (Ascending)
  - created_at (Descending)
Query scope: Collection
```

#### 索引 2: monsters - player_id + rarity + created_at
```
Collection ID: monsters
Fields indexed:
  - player_id (Ascending)
  - rarity (Ascending)
  - created_at (Descending)
Query scope: Collection
```

### 3.3 建立索引（方法 2：使用 firestore.indexes.json）

創建 `firestore.indexes.json` 檔案：

```json
{
  "indexes": [
    {
      "collectionGroup": "monsters",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "player_id", "order": "ASCENDING" },
        { "fieldPath": "element", "order": "ASCENDING" },
        { "fieldPath": "created_at", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "monsters",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "player_id", "order": "ASCENDING" },
        { "fieldPath": "rarity", "order": "ASCENDING" },
        { "fieldPath": "created_at", "order": "DESCENDING" }
      ]
    }
  ],
  "fieldOverrides": []
}
```

部署索引：
```bash
firebase deploy --only firestore:indexes
```

### 3.4 自動索引建議

當應用程式執行需要索引的查詢時，Firestore 會在錯誤訊息中提供索引建立連結，點擊即可自動建立。

---

## 🔒 步驟 4: 設定 Firestore 安全規則

### 4.1 開發階段（寬鬆規則）

在 Firebase Console → Firestore Database → 規則（Rules）：

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // 允許所有讀寫（僅用於開發測試）
    match /{document=**} {
      allow read, write: if true;
    }
  }
}
```

⚠️ **警告**：這個規則允許任何人讀寫你的資料庫，**僅用於開發測試**！

### 4.2 生產階段（建議規則）

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // 玩家資料：只能讀取和修改自己的資料
    match /players/{playerId} {
      allow read: if request.auth != null && request.auth.uid == playerId;
      allow create: if request.auth != null && request.auth.uid == playerId;
      allow update: if request.auth != null && request.auth.uid == playerId;
      allow delete: if false; // 不允許刪除玩家
    }

    // 怪獸資料：只能操作自己的怪獸
    match /monsters/{monsterId} {
      allow read: if request.auth != null &&
                     resource.data.player_id == request.auth.uid;
      allow create: if request.auth != null &&
                       request.resource.data.player_id == request.auth.uid;
      allow update: if request.auth != null &&
                       resource.data.player_id == request.auth.uid;
      allow delete: if request.auth != null &&
                       resource.data.player_id == request.auth.uid;

      // 怪獸的技能子集合
      match /skills/{skillId} {
        allow read, write: if request.auth != null;
      }
    }

    // QR 掃描記錄：只能讀取自己的記錄
    match /scanned_qrs/{scanId} {
      allow read: if request.auth != null;
      allow create: if request.auth != null;
      allow update, delete: if false;
    }

    // 技能資料：所有人可讀，但不能寫
    match /skills/{skillId} {
      allow read: if true;
      allow write: if false;

      match /translations/{language} {
        allow read: if true;
        allow write: if false;
      }
    }

    // 怪獸名稱：所有人可讀，但不能寫
    match /monster_names/{nameId} {
      allow read: if true;
      allow write: if false;
    }
  }
}
```

### 4.3 Cloud Run 專用規則（推薦）

由於你的應用程式部署在 Cloud Run，可以使用 Service Account 驗證：

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // 允許 Cloud Run Service Account 完全存取
    match /{document=**} {
      allow read, write: if request.auth.token.email.matches('.*@.*\\.iam\\.gserviceaccount\\.com');
    }

    // 如果有客戶端直接存取，可以加上額外規則
    match /players/{playerId} {
      allow read: if request.auth != null && request.auth.uid == playerId;
    }

    match /monsters/{monsterId} {
      allow read: if request.auth != null &&
                     resource.data.player_id == request.auth.uid;
    }
  }
}
```

---

## ⚙️ 步驟 5: Cloud Run IAM 權限設定

### 5.1 找出 Cloud Run 的 Service Account

```bash
gcloud run services describe qrcode-monster \
  --region=asia-east1 \
  --format="value(spec.template.spec.serviceAccountName)"
```

輸出範例：
```
123456789-compute@developer.gserviceaccount.com
```

### 5.2 授予 Firestore 權限

```bash
# 方法 1: 使用專案編號
PROJECT_ID="your-project-id"
SERVICE_ACCOUNT="123456789-compute@developer.gserviceaccount.com"

gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$SERVICE_ACCOUNT" \
  --role="roles/datastore.user"
```

```bash
# 方法 2: 如果需要完整權限（包括管理索引）
gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$SERVICE_ACCOUNT" \
  --role="roles/datastore.owner"
```

### 5.3 驗證權限

```bash
gcloud projects get-iam-policy $PROJECT_ID \
  --flatten="bindings[].members" \
  --format="table(bindings.role)" \
  --filter="bindings.members:$SERVICE_ACCOUNT"
```

---

## 📊 步驟 6: 初始化資料（選用）

### 6.1 建立初始化腳本

創建 `server/scripts/init-firestore-data.js`：

```javascript
import { initFirestore } from '../src/database/firebase/config.js'
import { FieldValue } from 'firebase-admin/firestore'

const db = initFirestore()

async function initializeFirestoreData() {
  console.log('🔥 初始化 Firestore 資料...\n')

  try {
    // 1. 初始化技能資料（繁體中文）
    console.log('📝 創建技能資料...')

    const skills = [
      // 火系技能
      { id: 1, element: 'fire', type: 'attack', power: 40, mp_cost: 10,
        translations: { 'zh-TW': { name: '烈焰衝擊', description: '發射火球攻擊敵人' } } },
      { id: 2, element: 'fire', type: 'debuff', power: 0, mp_cost: 15,
        translations: { 'zh-TW': { name: '燃燒', description: '使敵人持續受到火焰傷害' } } },

      // 水系技能
      { id: 5, element: 'water', type: 'heal', power: 50, mp_cost: 20,
        translations: { 'zh-TW': { name: '治癒之泉', description: '恢復自身生命值' } } },
      { id: 6, element: 'water', type: 'debuff', power: 20, mp_cost: 15,
        translations: { 'zh-TW': { name: '冰封', description: '凍結敵人，降低速度' } } },

      // 電系技能
      { id: 9, element: 'electric', type: 'attack', power: 45, mp_cost: 12,
        translations: { 'zh-TW': { name: '連鎖閃電', description: '電擊敵人，可能麻痺' } } },
      { id: 10, element: 'electric', type: 'debuff', power: 0, mp_cost: 10,
        translations: { 'zh-TW': { name: '麻痺', description: '使敵人無法行動' } } },

      // 木系技能
      { id: 13, element: 'wood', type: 'debuff', power: 30, mp_cost: 12,
        translations: { 'zh-TW': { name: '藤蔓纏繞', description: '束縛敵人，造成傷害' } } },
      { id: 14, element: 'wood', type: 'heal', power: 40, mp_cost: 15,
        translations: { 'zh-TW': { name: '光合作用', description: '吸收陽光恢復生命' } } },
    ]

    for (const skill of skills) {
      const { id, translations, ...skillData } = skill

      // 創建技能主文檔
      await db.collection('skills').doc(String(id)).set(skillData)

      // 創建翻譯子集合
      for (const [lang, trans] of Object.entries(translations)) {
        await db.collection('skills').doc(String(id))
          .collection('translations').doc(lang).set(trans)
      }

      console.log(`  ✅ 技能 ${id}: ${translations['zh-TW'].name}`)
    }

    // 2. 初始化怪獸名稱翻譯（範例）
    console.log('\n📝 創建怪獸名稱翻譯...')

    const monsterNames = [
      { element: 'fire', index: 0, lang: 'zh-TW', name: '火球獸' },
      { element: 'fire', index: 1, lang: 'zh-TW', name: '炎龍' },
      { element: 'water', index: 0, lang: 'zh-TW', name: '水滴獸' },
      { element: 'water', index: 1, lang: 'zh-TW', name: '水龜' },
      { element: 'electric', index: 0, lang: 'zh-TW', name: '雷鳥' },
      { element: 'electric', index: 1, lang: 'zh-TW', name: '閃電獸' },
      { element: 'wood', index: 0, lang: 'zh-TW', name: '木精靈' },
      { element: 'wood', index: 1, lang: 'zh-TW', name: '森林鹿' },
    ]

    for (const { element, index, lang, name } of monsterNames) {
      const docId = `${element}_${index}_${lang}`
      await db.collection('monster_names').doc(docId).set({ name })
      console.log(`  ✅ ${docId}: ${name}`)
    }

    console.log('\n✨ Firestore 資料初始化完成！')
    process.exit(0)

  } catch (error) {
    console.error('❌ 初始化失敗:', error)
    process.exit(1)
  }
}

initializeFirestoreData()
```

### 6.2 執行初始化

```bash
# 設定 Service Account 金鑰（僅用於本地初始化）
export GOOGLE_APPLICATION_CREDENTIALS="path/to/service-account-key.json"
export USE_FIRESTORE=true

node scripts/init-firestore-data.js
```

---

## 🧪 步驟 7: 測試連線

### 7.1 本地測試

```bash
cd server

# 設定環境變數
export USE_FIRESTORE=true
export GOOGLE_APPLICATION_CREDENTIALS="path/to/service-account-key.json"

# 啟動伺服器
npm run dev

# 應該看到：
# 📡 Using Firestore (Cloud Database)
# 🔥 Firebase Admin initialized with default credentials
# ✅ Firestore initialized successfully
```

### 7.2 Cloud Run 測試

部署後查看日誌：

```bash
gcloud run services logs read qrcode-monster \
  --region=asia-east1 \
  --limit=50

# 應該看到：
# 📡 Using Firestore (Cloud Database)
# ✅ Firestore initialized successfully
```

---

## ⚠️ 常見問題

### Q1: Permission denied 錯誤

**錯誤訊息：**
```
Error: 7 PERMISSION_DENIED: Missing or insufficient permissions
```

**解決方法：**
1. 確認 Cloud Run Service Account 有 `roles/datastore.user` 權限
2. 檢查 Firestore 安全規則是否過於嚴格
3. 在開發階段，可以暫時使用開放的安全規則

### Q2: Index required 錯誤

**錯誤訊息：**
```
Error: The query requires an index. You can create it here: https://...
```

**解決方法：**
- 點擊錯誤訊息中的連結，自動建立索引
- 或手動在 Firebase Console 中建立索引

### Q3: 本地測試需要 Service Account Key

**問題：** 本地開發時無法自動使用 ADC

**解決方法：**
1. 在 Firebase Console → 專案設定 → 服務帳戶
2. 點擊「產生新的私密金鑰」
3. 下載 JSON 檔案
4. 設定環境變數：
   ```bash
   export GOOGLE_APPLICATION_CREDENTIALS="path/to/key.json"
   ```

⚠️ **注意：** 切勿將 Service Account Key 提交到 Git！

---

## 📝 設定檢查清單

- [ ] 在 Firebase Console 建立/啟用專案
- [ ] 啟用 Firestore Database（選擇 asia-east1 或 asia-northeast1）
- [ ] 設定 Firestore 安全規則（開發階段使用開放規則）
- [ ] 建立複合索引（monsters collection）
- [ ] 授予 Cloud Run Service Account Firestore 權限
- [ ] 本地測試：設定 Service Account Key 和環境變數
- [ ] 部署 Cloud Run 並驗證日誌
- [ ] （選用）執行資料初始化腳本
- [ ] 測試 API 端點（掃描 QR Code、查詢怪獸）

---

**設定完成後，你的應用程式就可以在 Cloud Run 上使用 Firestore 了！** 🎉
