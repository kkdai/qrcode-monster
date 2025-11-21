# 🎮 QR Code Monster - 二維碼怪獸收集遊戲

一款基於 QR Code 掃描的 Web 遊戲，通過掃描不同的二維碼來收集獨特的怪獸，每個 QR Code 都會生成擁有不同屬性和技能的專屬怪獸。

## 📖 項目簡介

QR Code Monster 是一款創新的怪獸收集遊戲，將現實世界的 QR Code 與虛擬遊戲結合。玩家可以：
- 🔍 掃描任意 QR Code 生成獨特怪獸
- 🎲 每個 QR Code 對應唯一的怪獸（不可重複掃描）
- ⚔️ 收集、培養、進化你的怪獸團隊
- 🌟 探索稀有度系統，尋找傳說級怪獸

## ✨ 核心特色

### 🎯 元素系統
遊戲包含 4 種元素類型，形成相剋關係：
- 🔥 **火系** → 剋制木系
- 💧 **水系** → 剋制火系
- ⚡ **電系** → 剋制水系
- 🌿 **木系** → 剋制電系

屬性相剋時造成 **1.5倍** 傷害，被剋時僅造成 **0.7倍** 傷害

### 🌈 稀有度系統
- **普通 (Common)** - 60% 機率 - 灰色
- **稀有 (Rare)** - 30% 機率 - 藍色
- **史詩 (Epic)** - 8% 機率 - 紫色
- **傳說 (Legendary)** - 2% 機率 - 橙色

稀有度越高，怪獸的基礎屬性越強，可學習的技能也越多！

## 🛠️ 技術棧

### 前端
- ⚛️ **React 18** - 使用者界面框架
- 🎨 **Tailwind CSS** - 樣式設計
- 🚀 **Vite** - 構建工具
- 🗄️ **Zustand** - 狀態管理
- 📱 **html5-qrcode** - QR Code 掃描
- 🧭 **React Router v6** - 路由管理
- 🎭 **Lucide React** - 圖標庫
- 📡 **Axios** - HTTP 客戶端

### 後端
- 🟢 **Node.js** - 運行環境
- 🚂 **Express** - Web 框架
- 🗃️ **SQLite3** (better-sqlite3) - 數據庫
- 🔐 **JWT** - 身份驗證（待實現）
- 🔒 **bcryptjs** - 密碼加密（待實現）
- 🛡️ **Helmet** - 安全中間件
- 📝 **Morgan** - 日誌記錄

### 算法與設計
- 🧮 **SHA-256** - QR Code 雜湊生成
- 🎲 **確定性隨機** - 保證相同 QR Code 生成相同怪獸
- 🏗️ **MVC 架構** - 代碼結構清晰
- 🔄 **RESTful API** - 標準化接口設計

## ✅ 已完成功能

### Phase 0 - 項目初始化
- [x] 前端項目搭建（React + Vite + Tailwind）
- [x] 後端項目搭建（Express + SQLite）
- [x] 數據庫設計（8 張表）
- [x] 初始數據填入（16 個技能 + 6 個道具）

### Phase 1 - 後端核心功能
- [x] QR Code 雜湊算法實現
- [x] 怪獸生成邏輯（元素、稀有度、屬性）
- [x] 技能分配系統（1-4 個技能基於稀有度）
- [x] 數據庫模型（Player, Monster）
- [x] API 端點實現
  - [x] `POST /api/scan` - 掃描 QR Code
  - [x] `GET /api/monsters` - 獲取怪獸列表（支援篩選和排序）
  - [x] `GET /api/monsters/:id` - 獲取怪獸詳情
  - [x] `PUT /api/monsters/:id` - 更新怪獸
  - [x] `POST /api/monsters/:id/favorite` - 切換收藏狀態
  - [x] `DELETE /api/monsters/:id` - 刪除怪獸
- [x] 防重複掃描機制

### Phase 2 - 前端核心頁面
- [x] API 服務層封裝
- [x] Zustand 狀態管理
- [x] QR Code 掃描頁面
  - [x] 相機掃描功能
  - [x] 測試模式（輸入文字生成）
  - [x] 成功動畫展示
  - [x] 自動跳轉
- [x] 怪獸列表頁面
  - [x] 玩家信息展示（使用者名、金幣）
  - [x] 統計數據（各稀有度數量）
  - [x] 元素篩選功能
  - [x] 稀有度篩選功能
  - [x] 排序功能（等級/血量/攻擊力/獲得時間）
  - [x] 響應式網格佈局
- [x] 怪獸詳情頁面
  - [x] 完整屬性展示（HP/MP/ATK/DEF）
  - [x] 進度條可視化
  - [x] 技能列表（含威力、消耗、描述）
  - [x] 收藏功能
  - [x] 進化階段和經驗值顯示

### Phase 3 - UI/UX 優化
- [x] MonsterCard 組件（可重用怪獸卡片）
- [x] 元素配色系統（漸變背景）
- [x] 稀有度配色系統（邊框和標籤）
- [x] 載入動畫
- [x] 空狀態提示
- [x] 底部導航欄

## 🚧 計劃中功能

### Phase 4 - 戰鬥系統
- [ ] PvE 戰鬥機制
  - [ ] 自動戰鬥邏輯（回合制）
  - [ ] 傷害計算（考慮元素相剋）
  - [ ] 技能使用策略
  - [ ] 戰鬥動畫效果
- [ ] 戰鬥結果展示
  - [ ] 勝利/失敗畫面
  - [ ] 經驗值獲得
  - [ ] 金幣獎勵
- [ ] 野生怪獸系統
  - [ ] 隨機遭遇戰
  - [ ] 不同難度的敵人

### Phase 5 - 成長系統
- [ ] 升級系統
  - [ ] 經驗值累積
  - [ ] 等級提升時屬性增長
  - [ ] 升級特效
- [ ] 強化系統
  - [ ] 消耗金幣提升屬性
  - [ ] 強化成功率機制
  - [ ] 強化動畫
- [ ] 進化系統
  - [ ] 多階段進化（1-3 階）
  - [ ] 進化條件檢查
  - [ ] 進化後外觀變化
  - [ ] 屬性大幅提升
- [ ] 技能升級
  - [ ] 技能等級提升
  - [ ] 威力和效果增強
  - [ ] 學習新技能

### Phase 6 - 道具系統
- [ ] 道具商店
  - [ ] 購買治療藥水
  - [ ] 購買強化材料
  - [ ] 購買進化石
- [ ] 道具使用
  - [ ] 恢復 HP/MP
  - [ ] 提升屬性
  - [ ] 輔助進化
- [ ] 背包系統
  - [ ] 道具列表展示
  - [ ] 道具數量管理
  - [ ] 道具排序和篩選

### Phase 7 - 使用者系統
- [ ] 註冊與登錄
  - [ ] 使用者註冊（郵箱/使用者名）
  - [ ] 密碼加密存儲
  - [ ] JWT 身份驗證
  - [ ] 登出功能
- [ ] 個人中心
  - [ ] 使用者資料展示
  - [ ] 修改使用者名
  - [ ] 修改密碼
  - [ ] 遊戲統計數據
- [ ] 成就系統
  - [ ] 收集成就（首次獲得傳說怪獸等）
  - [ ] 戰鬥成就（連勝記錄等）
  - [ ] 成就獎勵

### Phase 8 - 社交功能
- [ ] 好友系統
  - [ ] 添加好友
  - [ ] 好友列表
  - [ ] 檢視好友怪獸
- [ ] PvP 戰鬥
  - [ ] 挑戰好友
  - [ ] 排名系統
  - [ ] 賽季獎勵
- [ ] 交易系統
  - [ ] 怪獸交換
  - [ ] 道具交易
  - [ ] 交易記錄

### Phase 9 - 進階功能
- [ ] 圖鑑系統
  - [ ] 已收集怪獸檢視
  - [ ] 未收集怪獸剪影
  - [ ] 完成度統計
- [ ] 每日任務
  - [ ] 每日簽到
  - [ ] 任務列表
  - [ ] 任務獎勵
- [ ] 活動系統
  - [ ] 限時活動
  - [ ] 稀有怪獸出現率提升
  - [ ] 特殊獎勵
- [ ] 音效與音樂
  - [ ] 背景音樂
  - [ ] 戰鬥音效
  - [ ] UI 互動音效

### Phase 10 - 優化與上線
- [ ] 性能優化
  - [ ] 圖片懶加載
  - [ ] 虛擬滾動
  - [ ] 代碼分割
- [ ] PWA 支援
  - [ ] 離線緩存
  - [ ] 安裝到主螢幕
  - [ ] 推送通知
- [ ] 數據庫遷移
  - [ ] 從 SQLite 遷移到 PostgreSQL/MySQL
  - [ ] 數據備份機制
- [ ] 部署上線
  - [ ] 前端部署（Vercel/Netlify）
  - [ ] 後端部署（Railway/Render）
  - [ ] 域名配置
  - [ ] HTTPS 證書

## 🚀 快速開始

### 環境要求
- Node.js >= 16.0.0
- npm >= 8.0.0

### 安裝步驟

1. **複製項目**
```bash
git clone <repository-url>
cd qrcode-monster
```

2. **安裝後端依賴**
```bash
cd server
npm install
```

3. **安裝前端依賴**
```bash
cd ../client
npm install
```

4. **初始化數據庫**
```bash
cd ../server
npm run init-db
npm run seed
```

### 運行項目

1. **啟動後端服務器**（端口 3001）
```bash
cd server
npm run dev
```

2. **啟動前端開發服務器**（端口 3000）
```bash
cd client
npm run dev
```

3. **訪問應用**
打開瀏覽器訪問：http://localhost:3000

## 📖 使用指南

### 1. 掃描 QR Code 生成怪獸
- 進入「掃描」頁面
- 方式一：點擊「開啟相機掃描」使用攝像頭掃描真實的 QR Code
- 方式二：使用「測試模式」輸入任意文字（如 `test-monster-1`）快速生成

### 2. 檢視怪獸列表
- 進入「怪獸」頁面檢視所有收集的怪獸
- 使用篩選功能：點擊元素圖標或稀有度標籤
- 使用排序功能：選擇不同的排序方式（等級/血量/攻擊力/獲得時間）

### 3. 檢視怪獸詳情
- 點擊任意怪獸卡片進入詳情頁面
- 檢視完整的屬性、技能、進化階段等信息
- 點擊右上角心型圖標可以收藏/取消收藏怪獸

### 4. 測試不同稀有度
嘗試以下測試輸入來生成不同的怪獸：
```
test-fire-dragon
test-water-beast
test-electric-tiger
test-wood-fairy
legendary-monster-001
epic-monster-002
rare-monster-003
common-monster-004
```

## 📁 項目結構

```
qrcode-monster/
├── client/                 # 前端項目
│   ├── public/            # 靜態資源
│   ├── src/
│   │   ├── components/    # React 組件
│   │   │   ├── Layout.jsx
│   │   │   ├── BottomNav.jsx
│   │   │   └── MonsterCard.jsx
│   │   ├── pages/         # 頁面組件
│   │   │   ├── HomePage.jsx
│   │   │   ├── ScanPage.jsx
│   │   │   ├── MonstersPage.jsx
│   │   │   ├── MonsterDetailPage.jsx
│   │   │   └── BattlePage.jsx
│   │   ├── services/      # API 服務
│   │   │   └── api.js
│   │   ├── stores/        # Zustand 狀態管理
│   │   │   └── useMonsterStore.js
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── package.json
│   ├── vite.config.js
│   └── tailwind.config.js
│
├── server/                 # 後端項目
│   ├── src/
│   │   ├── controllers/   # 控制器
│   │   │   ├── scanController.js
│   │   │   └── monsterController.js
│   │   ├── models/        # 數據模型
│   │   │   ├── Player.js
│   │   │   └── Monster.js
│   │   ├── routes/        # 路由
│   │   │   ├── scan.js
│   │   │   └── monsters.js
│   │   ├── utils/         # 工具函數
│   │   │   ├── qrHash.js
│   │   │   └── monsterGenerator.js
│   │   ├── middleware/    # 中間件
│   │   │   └── errorHandler.js
│   │   ├── config/        # 配置
│   │   │   └── database.js
│   │   └── index.js       # 入口檔案
│   ├── database/          # 數據庫
│   │   ├── init.js        # 初始化腳本
│   │   ├── seed.js        # 種子數據
│   │   └── game.db        # SQLite 數據庫檔案
│   └── package.json
│
└── README.md              # 本檔案
```

## 🗄️ 數據庫設計

### 主要數據表

#### players（玩家）
- `id` - 玩家 ID
- `username` - 使用者名
- `email` - 郵箱
- `password` - 密碼（加密）
- `coins` - 金幣
- `level` - 等級
- `exp` - 經驗值

#### monsters（怪獸）
- `id` - 怪獸 ID
- `player_id` - 所屬玩家
- `qr_hash` - QR Code 雜湊值
- `name` - 名稱
- `element` - 元素（fire/water/electric/wood）
- `rarity` - 稀有度（common/rare/epic/legendary）
- `level` - 等級
- `hp` / `max_hp` - 生命值
- `mp` / `max_mp` - 魔力值
- `atk` - 攻擊力
- `def` - 防禦力
- `exp` - 經驗值
- `evolution_stage` - 進化階段
- `is_favorite` - 是否收藏

#### skills（技能）
- `id` - 技能 ID
- `name` - 名稱
- `element` - 元素
- `type` - 類型（attack/defend/heal/buff/debuff）
- `power` - 威力
- `mp_cost` - MP 消耗
- `description` - 描述

#### monster_skills（怪獸技能關聯表）
- 關聯怪獸與技能
- 記錄技能等級

#### scanned_qrs（已掃描 QR）
- 記錄所有已掃描的 QR Code
- 防止重複掃描

## 🔌 API 文檔

### 掃描 QR Code
```http
POST /api/scan
Content-Type: application/json

{
  "qrContent": "test-monster-123"
}

Response:
{
  "success": true,
  "message": "成功捕獲新怪獸！",
  "monster": { ... },
  "rewards": { "coins": 50 }
}
```

### 獲取怪獸列表
```http
GET /api/monsters?element=fire&rarity=rare&sortBy=level&sortOrder=DESC

Response:
{
  "success": true,
  "count": 10,
  "monsters": [ ... ],
  "stats": {
    "common": 3,
    "rare": 5,
    "epic": 2,
    "legendary": 0
  },
  "player": { ... }
}
```

### 獲取怪獸詳情
```http
GET /api/monsters/:id

Response:
{
  "success": true,
  "monster": {
    "id": 1,
    "name": "火焰龍",
    "element": "fire",
    "rarity": "legendary",
    "skills": [ ... ],
    ...
  }
}
```

### 切換收藏狀態
```http
POST /api/monsters/:id/favorite

Response:
{
  "success": true,
  "monster": { ... }
}
```

## 🎮 遊戲機制

### 怪獸生成算法
1. 對 QR Code 內容進行 SHA-256 雜湊
2. 使用雜湊值的不同片段生成各項屬性：
   - 元素類型（4選1）
   - 稀有度（基於機率）
   - 名稱（從 40 個預設名稱中選擇）
   - 基礎屬性（HP/MP/ATK/DEF，範圍基於稀有度）
   - 技能數量（1-4個，基於稀有度）
   - 具體技能（從該元素的技能池中選擇）

### 稀有度屬性範圍
| 稀有度 | HP | MP | ATK | DEF | 技能數 |
|--------|----|----|-----|-----|--------|
| 普通   | 80-120 | 40-60 | 15-25 | 10-20 | 1 |
| 稀有   | 120-180 | 60-90 | 25-40 | 20-35 | 2 |
| 史詩   | 180-250 | 90-130 | 40-60 | 35-50 | 3 |
| 傳說   | 250-350 | 130-180 | 60-90 | 50-70 | 4 |

### 元素相剋計算
```javascript
// 攻擊傷害 = 基礎傷害 × 屬性係數
const advantageMap = {
  fire: 'wood',
  wood: 'electric',
  electric: 'water',
  water: 'fire'
}

// 相剋：1.5倍傷害
// 被剋：0.7倍傷害
// 普通：1.0倍傷害
```

## 🤝 貢獻指南

歡迎提交 Issue 和 Pull Request！

### 開發流程
1. Fork 本倉庫
2. 創建特性分支 (`git checkout -b feature/AmazingFeature`)
3. 提交更改 (`git commit -m 'Add some AmazingFeature'`)
4. 推送到分支 (`git push origin feature/AmazingFeature`)
5. 提交 Pull Request

### 代碼規範
- 使用 ESLint 進行代碼檢查
- 遵循 Airbnb JavaScript Style Guide
- 組件使用 PascalCase 命名
- 函數使用 camelCase 命名
- 提交信息使用語義化版本規範

## 📝 更新日誌

### v0.1.0 (2025-11-21) - MVP 版本
- ✨ 實現 QR Code 掃描功能
- ✨ 實現怪獸生成系統
- ✨ 實現怪獸列表展示（含篩選和排序）
- ✨ 實現怪獸詳情頁面
- ✨ 實現收藏功能
- 🎨 完成基礎 UI/UX 設計
- 🗄️ 完成數據庫設計和初始化
- 🔧 搭建前後端開發環境

## 📄 授權

本項目採用 MIT 授權 - 詳見 LICENSE 檔案

## 👥 作者

- **開發者** - QR Code Monster Team
- **AI 助手** - Claude (Anthropic)

## 🙏 致謝

- React 社區提供的優秀工具和庫
- html5-qrcode 提供的 QR Code 掃描解決方案
- Tailwind CSS 提供的快速樣式開發體驗
- 所有測試使用者的反饋和建議

## 📞 聯繫方式

如有問題或建議，請通過以下方式聯繫：
- 提交 GitHub Issue
- 發送郵件至 [your-email@example.com]

---

⭐ 如果這個項目對你有幫助，請給我們一個 Star！
