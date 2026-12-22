# QR Code Monster

像素風怪獸收集 RPG。掃描生活中的 QR Code 遇見由它決定的怪獸，捕捉、培養、進化，再用房號和朋友即時對戰。同一個 QR 對所有人都是同一隻怪獸。

完整規則與協定見 [`docs/SPEC.md`](docs/SPEC.md)。目前是可試玩的 POC。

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
| `npm run sim` | 平衡模擬 |

## 架構

```
瀏覽器 Phaser 3 + TS ──REST / WebSocket──▶ Node 24 單一服務 ──▶ FileStore（本機）
          └──────── shared/ 規則引擎 ────────┘              └─▶ FirestoreStore（雲端）
```

- `shared/`：純 TypeScript 的怪獸生成、數值與戰鬥規則。
- `server/`：Express + `ws`，戰鬥由伺服器裁定。Node 直接執行 TypeScript，不需編譯。
- `client/`：Phaser 3 + Vite。QR 原文不離開瀏覽器，伺服器只收到 SHA-256。

常用環境變數：`PORT`（8080）、`DATA_DIR`（`data/`）、`FIRESTORE_DATABASE`（設定後改用 Firestore）、`NODE_ENV=production`（提供 `client/dist`，並信任前一層代理的來源 IP）。

## 部署

需要已登入且開啟計費的 `gcloud`，帳號要能管理 IAM（例如 Owner）。

```bash
scripts/deploy.sh --dry-run YOUR_PROJECT_ID   # 只印出指令
scripts/deploy.sh YOUR_PROJECT_ID             # 省略 ID 時用 gcloud config 的專案
```

腳本可重複執行，會：

1. 啟用需要的 API。
2. 建立缺少的 Artifact Registry repo、Firestore database、服務帳號（都叫 `qrcode-monster`，位於 `asia-east1`）。
3. 授權：
   - 執行服務的帳號只有 `roles/datastore.user`，並用 IAM condition 限定在 `qrcode-monster` database。
   - **Cloud Build 的預設服務帳號**會得到 `roles/cloudbuild.builds.builder`、`roles/run.admin`（整個專案），以及以上述服務帳號身分部署的權限。共用專案請先確認這點。
4. 用 `cloudbuild.yaml` 建置映像並部署到 Cloud Run，最後檢查 `/api/health`。

服務是公開的（`--allow-unauthenticated`）。之後只改程式時，重跑腳本或 `gcloud builds submit --config cloudbuild.yaml` 即可。

限制：戰鬥房間存在記憶體，所以固定 `max-instances=1`。重新部署或縮到 0 時進行中的戰鬥會消失，存檔維持戰前狀態，客戶端會重新連線。WebSocket 連線最長 1 小時，之後同樣重連。
