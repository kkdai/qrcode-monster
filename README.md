# QR Code Monster

像素風怪獸收集 RPG。掃描生活中的 QR Code 遇見由它決定的怪獸，捕捉、培養、進化，再用房號和朋友即時對戰。同一個 QR 對所有人都是同一隻怪獸。

**立即試玩：<https://qrcode-monster-7kgjeae4ka-de.a.run.app>**（手機瀏覽器即可，免安裝、免註冊）

宣傳與教學頁在同網址的 `/about/`，附 12 張範例 QR Code 和新夥伴圖鑑；最近改了什麼看[更新事項](https://qrcode-monster-7kgjeae4ka-de.a.run.app/about/#updates)。完整規則與協定見 [`docs/SPEC.md`](docs/SPEC.md)。目前是可試玩的 POC。

## 遊戲玩法

核心循環：掃 QR Code → 戰鬥收服 → 升級進化 → 和朋友對戰。

### QR Code 的角色

QR Code 是怪獸的 DNA。瀏覽器把 QR 文字換算成固定編碼（SHA-256），由它決定屬性、稀有度、家族、能力、招式和外觀。

- 同一個 QR 對所有人都是同一隻怪獸，只有等級會跟著玩家的隊伍調整。
- 原文不會離開手機，掃到 Wi-Fi 密碼也不會送出。
- 每天最多 30 個新的 QR，同一個 QR 每天只能挑戰一次（還沒收服過怪獸、隊伍未滿 Lv.10 時可以重掃）。

### 取得夥伴

| 來源 | 內容 |
|---|---|
| 開局 | 火、水、木三選一，Lv.5 |
| 掃 QR Code | 普通 60%、稀有 30%、史詩 8%、傳說 2% |
| 草叢 | 隨機 Lv.2–6，最高到稀有 |

### 收服

**第一次玩**：按「掃描」掃一張 QR（沒有的話用畫面上的範例），進戰鬥後按「收服」。第一隻一定抓得到。

之後的怪獸要先削弱比較好抓：

1. 用「招式」削弱對方，怕一擊打倒時改丟「小石頭」（20 金幣，扣對手 15% 最大 HP、永遠至少留 1 HP，不會打倒）。
2. 對方打人太痛或想提高機率時，餵「香香餅乾」（120 金幣）：對手低頭吃 3 回合不攻擊、捕捉率 ×1.3（每場最多 2 個；玩家出招會立刻打斷）。
3. 按「收服」丟出封印框，按鈕上會顯示現在好不好抓（也可在「道具」裡選擇）。失敗會消耗一個，並輪到對方行動。

| 稀有度 | 滿血 | 剩一半 | 快倒下 |
|---|---|---|---|
| 普通 | 24% | 52% | 約 80% |
| 稀有 | 17% | 36% | 約 55% |
| 史詩 | 11% | 23% | 約 35% |
| 傳說 | 6% | 13% | 約 20% |

對方灼燒或麻痺時 ×1.3、吃香香餅乾時再 ×1.3、高級封印框 ×1.5，最高 95%。打倒對方就不能收服。每個 QR 只能收服一次，之後成為訓練對手；同一張 QR 戰鬥中丟過封印框卻沒收服累計 3 次後，下次遇見必定抓得到（沒有封印框會先借一個）。

### 培養與對戰

- 4 屬性（火剋木、木剋電、電剋水、水剋火）、64 個家族，各有 3 個進化階段，共 192 種外型。完整名單見規格的「家族」一節。
- 等級上限 50。Lv.6、Lv.14 學新招，Lv.10、Lv.25 進化。Lv.35 學會第五招，出戰自己挑 4 招（撞擊必帶）。Lv.50 拿稱號「滿格大師」。
- 隊伍最多 3 隻，總共可收藏 120 隻。
- 內建原創小鎮與戰鬥配樂（可隨時靜音），攻擊命中依力道呈現畫面晃動與受擊回饋，打中屬性弱點有四屬性專屬特效、音效與「弱點！」提示。
- 線上對戰用房號或快速配對，雙方統一為 Lv.25；特性有效，裝備和第五招不生效。

### 特性、裝備與倉庫

- Lv.20 覺醒特性，是哪一種由怪獸的 QR 決定，戰鬥中自動發動。
- 放生怪獸會拿到同屬性的像素碎片。在倉庫點碎片列可以做 10 種裝備，一隻帶一件，可隨時拆下換人；放生時自動回背包。
- 倉庫可篩選、排序、鎖定、批次放生，並可儲存 3 組隊伍組合。
- **夥伴與回憶**：選一隻怪獸在小鎮跟隨同行，親密度只有動作和裝飾，不加戰力；回憶簿會記下相遇來歷和重要時刻。

### 一起玩

- **名片**：公開名字、稱號、外框、圖鑑數、隊伍怪獸與等級；不公開玩家 ID、金幣、其他存檔。朋友掃了可以挑戰你的分身。
- **好友**：雙方都在對方名片按「加為好友」才成立，上限 100。可挑戰分身、邀請即時對戰。對戰中有 8 個表情貼，沒有文字聊天。
- **每週巨獸**：全部玩家共用血量，每天 3 次、每次 8 回合，參加者獎勵相同。
- **對戰季**：四週一季，只算「季賽配對」的即時對戰。第一季限普通與稀有，同一對手每天前 3 場計分，季末給稱號與名片外框。

### 活動

- **官方活動 QR**：限時、限收服次數的相遇，是 32 個活動限定家族的來源。一般 QR 掃不到活動家族；沒參加不影響原本的 64 家族圖鑑。
- **集章路線**：5–10 個活動 QR 站點，掃到就蓋章，走完得永久稱號與一次指定相遇。不收集 GPS。
- **節日活動**：春節、中元、中秋、耶誕各約兩週，小鎮換裝、3 個限定委託、短故事與當季怪獸。2026 年耶誕活動到 12/31。

### 冒險篇

- 五個區域：小鎮、夜市街、舊港口、電器街、後山。後面四區依序開放，各有訓練家、機關、治療站和一位守護者；去過的區域可用告示牌快速前往。
- 四枚定位印：打贏一區守護者拿一枚，集滿四枚才能進訊號塔。
- 守護者規則（雙方適用）：爐火（每 3 回合非火屬性扣血）、海霧（每 3 回合首擊減半）、過載（每 3 回合多回 1 能量）、藤蔓（換上場獲得再生）。
- 道具：小石頭（扣 15% HP 不打倒，20 金幣）、香香餅乾（吃 3 回合不攻擊、捕捉率 ×1.3，120 金幣）、大藥水（80% HP）、清醒劑（解除異常）、高級封印框（捕捉率 1.5 倍）。大藥水與高級封印框在拿到第一枚定位印後上架。
- 訊號塔五連戰：照順序打五層，層間不回血、可用道具；落敗、投降或使用治療站會回到第 1 層，只是離開塔則保留進度。

### 每日委託

- 每天（台北時間午夜更新）依玩家給 3 個不重複的小目標：掃描新 QR 2 次、收服 1 隻、贏 3 場、打贏訓練家 1 場、升級 1 次（Lv.50 勝場也算）、用剋制招式命中 5 次。
- 完成時自動發獎，不必手動領取：每項 60 金幣，3 項全完成再送 150 金幣與 2 個封印框。
- 漏掉一天沒有處罰，不做連續登入。

### 家族圖鑑

- 圖鑑分為「家族」（預設，四屬性各 16 格，共 64 個家族）與「QR 紀錄」兩個分頁；點開家族可看三個進化階段。
- 收集滿 8、16、32、48、64 個家族可領里程碑獎勵，依序為 200 金幣＋2 封印框、400＋4、800＋6、1200＋8、2000＋10，並依收集數顯示稱號（見習收藏家、街角觀察員、城市圖鑑師、定位大師、全碼博士）。

### 備份卡

- 進度仍綁在目前的瀏覽器，但可在小鎮左上角點名字面板開啟選單，製作一張「備份卡」（含 QR 的圖片）存起來；換裝置時在標題畫面選「用備份卡找回進度」即可還原。
- 遊戲中誤觸瀏覽器上一頁會先跳出離開確認，對戰中也會說明斷線規則；想離開時再按一次即可。
- 一張卡只能用一次；做新卡後舊卡立即失效；還原後舊裝置會登出；拿到備份卡的人就能取得進度，請勿公開分享。沒做卡就清除網站資料，進度救不回來。

## 在本機試玩

需要 Node.js 24 以上。

```bash
npm ci
npm run dev
```

打開 Vite 印出的網址（預設 <http://localhost:5173>）。`/api` 和 `/ws` 會轉給 8080 port 的伺服器。存檔寫在 `data/`。

用 production 模式跑（單一服務，和雲端一樣）：

```bash
npm run build
npm start -w server   # http://localhost:8080
```

## 用手機試玩

相機和 `crypto.subtle`（把 QR 內容轉成 genome）只在 **HTTPS 或 localhost** 可用。手機直接開 `http://192.168.x.x:8080` 這類區網 IP 會失效。擇一解決：

- **部署到 Cloud Run**（見下方），網址本身就是 HTTPS。
- **開 HTTPS 通道**：先用 production 模式啟動，再執行 `cloudflared tunnel --url http://localhost:8080`，手機開它給的 `https://` 網址。任何拿到網址的人都能連進來，玩完請關掉。
- **Android + USB**：電腦 Chrome 開 `chrome://inspect/#devices`，在 Port forwarding 加上 `8080 → localhost:8080`，手機 Chrome 開 `http://localhost:8080`。

通道請接 8080，不要接 Vite 的 dev server（它預設拒絕陌生的主機名稱）。

## 指令

| 指令 | 用途 |
|---|---|
| `npm run dev` | 同時啟動伺服器與 Vite |
| `npm run build` | 建置 client 到 `client/dist` |
| `npm start -w server` | production 模式啟動（需先 build） |
| `npm test` | 行為測試 |
| `npm run typecheck` | 型別檢查 |
| `npm run smoke` | 啟動真實伺服器，機器人跑完整流程與 PvP |
| `npm run stats` | 從 Store 讀取最近 14 天的匿名每日統計並印成表格（含隔日回訪率） |
| `npm run e2e` | 建置後用真實瀏覽器跑完整情境，截圖在 `e2e/screenshots` |
| `npm run sim` | 平衡模擬 |
| `npm run load` | 本機壓力測試（只打 localhost；`-- --steps 400,800` 自訂連線數） |
| `npm run admin` | 開本機的活動管理頁（見下節） |
| `npm run about:qr` | 依 `client/src/about/samples.ts` 重新產生宣傳頁的範例 QR |
| `npm run about:og` | 重新產生社群分享預覽圖 |

## 辦活動（管理頁）

管理頁只在你自己的電腦開，不會放到網路上。先用 `npm run event -- keygen --out ~/qrm-event.key` 產生一次簽章金鑰（檔案要放在 repo 外面），把印出的公鑰設到遊戲服務的 `EVENT_PUBLIC_KEYS`。

```sh
npm run admin -- --key ~/qrm-event.key            # 本機測試：只改這台電腦的資料
gcloud auth application-default login             # 線上要先登入一次
npm run admin -- --key ~/qrm-event.key --project <專案 ID> --origin https://<正式網址>
```

終端機會印出一個網址，用它開瀏覽器（連結只到按 Ctrl-C 為止有效）。頁面上可以：

- **活動**：新增、複製、停用；看掃描人次、參加人數、收服數。活動開始後只能停用或延長時間。
- **QR**：下載 PNG／SVG、列印 A4；輪替活動開「現場畫面」按全螢幕。
- **檢查**：辦活動前確認 QR 掃得出來、是正式網址、遊戲服務認得公鑰、時間正確。
- **路線**：挑 5 到 10 個活動排成集章路線，整條一次列印。
- **操作紀錄**：什麼時候做了什麼（動作和編號）。

## 架構

```
瀏覽器 Phaser 3 + TS ──REST / WebSocket──▶ Node 24 單一服務 ──▶ FileStore（本機）
          └──────── shared/ 規則引擎 ────────┘              └─▶ FirestoreStore（雲端）
```

- `shared/`：純 TypeScript 的怪獸生成、數值與戰鬥規則。
- `server/`：Express + `ws`，戰鬥由伺服器裁定。Node 直接執行 TypeScript，不需編譯。
- `client/`：Phaser 3 + Vite。QR 原文不離開瀏覽器，伺服器只收到 SHA-256。

常用環境變數：`PORT`（8080）、`DATA_DIR`（`data/`）、`FIRESTORE_DATABASE`（設定後改用 Firestore）、`NODE_ENV=production`（提供 `client/dist`，並信任前一層代理的來源 IP）。

怪獸家族分成兩個世代，每個屬性每世代 8 個。世代由編碼中另外幾個位元決定，挑選時確保初始怪獸、已公開的範例 QR 和玩家當時持有的怪獸都不變。之後要再加家族，請新增世代並用同樣的方式挑選位元；**不要改動既有家族的順序或數量**，否則既有 QR 和玩家手上的怪獸會變成別的種類。看全部外觀：`node e2e/gallery-shot.ts <fire|water|electric|wood> 0 out.png`，或開 `/gallery.html`。

## 發行活動 QR

`npm run event -- <指令>` 建立活動與集章路線。預設寫本機 `data/`，加 `--project PROJECT_ID` 才寫 Firestore。

```bash
npm run event -- keygen --out ~/qrm-event-key        # 私鑰寫到 repo 外的檔案，畫面只印公鑰
npm run event -- create --zh 燈會 --en "Lantern Fair" --ja 灯籠まつり \
  --start 2027-02-01T10:00 --end 2027-02-14T22:00 --spawn fire:16 [--limit 1] [--rotate]
EVENT_SIGNING_KEY="$(cat ~/qrm-event-key)" npm run event -- qr 活動ID --origin https://你的網址 --out qr/
npm run event -- list
npm run event -- disable 活動ID

# 路線：--stop 重複 5–10 次，每站是一個已建立的活動
npm run event -- route create --zh 老街散步 --en "Old Street" --ja 旧街さんぽ \
  --title-zh 散步家 --title-en Walker --title-ja さんぽ人 \
  --start 2027-02-01T00:00 --end 2027-03-01T00:00 \
  --stop "活動ID|站名|Stop|駅" ... --reward wood:17
npm run event -- route list
EVENT_SIGNING_KEY="$(cat ~/qrm-event-key)" npm run event -- route qr 路線ID --origin https://你的網址 --out qr/
```

伺服器只需要公鑰 `EVENT_PUBLIC_KEYS`（`keygen` 印出的那一行）。私鑰只給發行工具用：不要放進 repo、不要設在遊戲服務上。服務有兩個網址時，把另一個設在 `OFFICIAL_ORIGINS`。

## 部署

正式環境只有一個：Cloud Run `asia-east1` 的 `qrcode-monster`。push 或合併到 `main` **不會**自動部署，更新時要手動執行下面的腳本。

需要已登入且開啟計費的 `gcloud`，帳號要能管理 IAM（例如 Owner）。

```bash
scripts/deploy.sh --dry-run YOUR_PROJECT_ID   # 只印出指令
scripts/deploy.sh YOUR_PROJECT_ID             # 省略 ID 時用 gcloud config 的專案
```

腳本可重複執行，會：

1. 啟用需要的 API。
2. 建立缺少的 Artifact Registry repo、Firestore database、服務帳號（都叫 `qrcode-monster`，位於 `asia-east1`）。
3. 授權：執行服務的帳號只有 `roles/datastore.user`，並用 IAM condition 限定在 `qrcode-monster` database。
4. 用 `cloudbuild.yaml` 建置並推送映像。
5. 用**你自己的 gcloud 權限**部署到 Cloud Run，最後檢查 `/api/health`。

腳本不會給 Cloud Build 服務帳號任何權限。若它沒有推送映像的權限，建置會失敗並印出說明，請專案管理員在 `qrcode-monster` repo 上授予 `roles/artifactregistry.writer`。

服務是公開的（`--allow-unauthenticated`）。之後只改程式時，重跑 `scripts/deploy.sh` 即可。想手動做的話（Cloud Run 會沿用上次的設定）：

```bash
TAG=$(date -u +%Y%m%d-%H%M%S)
gcloud builds submit --config cloudbuild.yaml --substitutions=_TAG=$TAG .
gcloud run deploy qrcode-monster --region asia-east1 \
  --image asia-east1-docker.pkg.dev/YOUR_PROJECT_ID/qrcode-monster/server:$TAG
```

限制：戰鬥房間存在記憶體，所以固定 `max-instances=1`。重新部署或縮到 0 時進行中的戰鬥會消失，存檔維持戰前狀態，客戶端會重新連線。WebSocket 連線最長 1 小時，之後同樣重連。

### 費用與安全

- 沒有使用任何 API key 或付費的第三方服務，費用只來自 Google Cloud：Cloud Run、Firestore、網路流量、映像檔和 log。
- 沒有連線時服務會縮到 0。有人開著遊戲就會維持連線並計費，最多一個執行個體。
- 流量和 Firestore 用量沒有上限。預算警示 `qrcode-monster` 設為每月 NT$300（約 10 美元），達到 50%、90%、100% 時寄信給帳單管理員。它只會通知，**不會停止服務**。
- 警示只計算有 `app=qrcode-monster` 標籤的費用，也就是 Cloud Run 運算和流量（`scripts/deploy.sh` 會加標籤）。Firestore 等其他費用不在內。
- 原始碼是公開的，防作弊不靠隱藏程式，而是靠伺服器：戰鬥、獎勵、捕捉和每日上限都由伺服器裁定。
- 玩家可以自製 QR 來尋找傳說怪，目前只用每日上限減緩。
- 訪客進度仍綁在目前的瀏覽器，可先在小鎮左上名字面板開啟選單製作「備份卡」，之後在新裝置的標題畫面還原。一張卡只能用一次、重做新卡會讓舊卡失效、還原後舊裝置會登出；拿到卡的人就能取得進度，請勿公開分享。沒做卡就清除網站資料，進度救不回來。
- `npm run stats` 提供的匿名每日統計只記總數，不含玩家 ID、名字、IP 或 QR 內容，也不對外開放 API。
  直接執行會讀本機資料；要看線上的，先用有權限的帳號執行 `gcloud auth application-default login`，再執行 `GOOGLE_CLOUD_PROJECT=<專案 ID> FIRESTORE_DATABASE=qrcode-monster npm run stats`。

## 授權

程式碼以 [MIT License](LICENSE) 開源。`client/public/fonts/` 的縫合像素字體（Fusion Pixel）另依 [SIL Open Font License 1.1](client/public/fonts/OFL.txt) 授權。
