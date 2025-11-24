# QR Code Monster - Google Cloud Run 部署指南

本指南說明如何將 QR Code Monster 部署到 Google Cloud Run。

## 前置需求

1. Google Cloud Platform (GCP) 帳戶
2. 已建立 GCP 專案
3. 啟用以下 API:
   - Cloud Run API
   - Cloud Build API
   - Container Registry API (或 Artifact Registry API)

## 方法一：透過 GitHub 自動部署（推薦）

### 步驟 1: 設定 Cloud Build 的 GitHub 連接

1. 前往 [Google Cloud Console](https://console.cloud.google.com)
2. 選擇您的專案
3. 導航至 **Cloud Build > 觸發條件**
4. 點擊 **連接存放區**
5. 選擇 **GitHub**，並授權存取您的 GitHub 帳戶
6. 選擇包含此專案的存放區

### 步驟 2: 建立 Cloud Build 觸發條件

1. 在 Cloud Build > 觸發條件頁面，點擊 **建立觸發條件**
2. 設定以下選項：
   - **名稱**: `qrcode-monster-deploy`
   - **事件**: 推送到分支
   - **來源**: 選擇您的存放區
   - **分支**: `^main$` (或您的主要分支名稱)
   - **組態**: Cloud Build 組態檔案 (yaml 或 json)
   - **Cloud Build 組態檔案位置**: `cloudbuild.yaml`
3. 點擊 **建立**

### 步驟 3: 設定環境變數（重要！）

在 Cloud Run 服務中設定以下環境變數：

```bash
NODE_ENV=production
PORT=8080
JWT_SECRET=你的安全密鑰（請更改為強密碼）
JWT_EXPIRES_IN=7d
DATABASE_PATH=/app/database/game.db
```

**注意**: `JWT_SECRET` 請務必更改為複雜的隨機字串！

### 步驟 4: 觸發部署

推送程式碼到 GitHub 的 main 分支即可自動觸發部署：

```bash
git push origin main
```

## 方法二：手動部署

### 步驟 1: 安裝 gcloud CLI

如果尚未安裝，請參考 [官方文件](https://cloud.google.com/sdk/docs/install) 安裝 gcloud CLI。

### 步驟 2: 登入並設定專案

```bash
# 登入 GCP
gcloud auth login

# 設定專案 ID
gcloud config set project YOUR_PROJECT_ID

# 設定預設區域（台灣區域）
gcloud config set run/region asia-east1
```

### 步驟 3: 建構並推送 Docker 映像

```bash
# 建構映像
gcloud builds submit --tag gcr.io/YOUR_PROJECT_ID/qrcode-monster

# 或使用 Docker 建構（需先設定 Docker 認證）
docker build -t gcr.io/YOUR_PROJECT_ID/qrcode-monster .
docker push gcr.io/YOUR_PROJECT_ID/qrcode-monster
```

### 步驟 4: 部署到 Cloud Run

```bash
gcloud run deploy qrcode-monster \
  --image gcr.io/YOUR_PROJECT_ID/qrcode-monster \
  --platform managed \
  --region asia-east1 \
  --allow-unauthenticated \
  --port 8080 \
  --set-env-vars NODE_ENV=production,JWT_SECRET=你的安全密鑰
```

## 部署後設定

### 1. 取得服務 URL

```bash
gcloud run services describe qrcode-monster --region asia-east1 --format 'value(status.url)'
```

### 2. 設定自訂網域（選用）

1. 前往 Cloud Run 服務頁面
2. 選擇您的服務 `qrcode-monster`
3. 點擊 **管理自訂網域**
4. 按照指示設定 DNS 記錄

### 3. 資料庫持久化（重要！）

預設情況下，Cloud Run 的檔案系統是暫時性的。如果需要資料持久化，請考慮：

1. **使用 Cloud SQL**: 將 SQLite 改為 PostgreSQL 或 MySQL
2. **使用 Cloud Storage**: 將 SQLite 資料庫檔案儲存在 Cloud Storage
3. **使用掛載磁碟**: 使用 Cloud Run 的磁碟掛載功能（Beta）

範例：掛載 Cloud Storage（需額外設定）
```bash
gcloud run services update qrcode-monster \
  --execution-environment gen2 \
  --add-volume name=database,type=cloud-storage,bucket=YOUR_BUCKET_NAME \
  --add-volume-mount volume=database,mount-path=/app/database
```

## 監控與日誌

### 查看日誌

```bash
# 查看即時日誌
gcloud run services logs tail qrcode-monster --region asia-east1

# 查看最近日誌
gcloud run services logs read qrcode-monster --region asia-east1 --limit 50
```

### 監控面板

前往 [Cloud Console](https://console.cloud.google.com) > Cloud Run > 選擇服務，可以查看：
- 請求數量
- 回應時間
- 錯誤率
- CPU/記憶體使用量

## 成本優化建議

1. **設定最小實例數為 0**: 在低流量時自動縮減到 0，節省成本
2. **設定記憶體限制**: 依據實際需求調整（預設 256Mi 可能不夠）
3. **設定 CPU 配置**: 選擇 "僅在處理請求時分配 CPU"

```bash
gcloud run services update qrcode-monster \
  --region asia-east1 \
  --min-instances 0 \
  --max-instances 10 \
  --memory 512Mi \
  --cpu 1 \
  --cpu-throttling
```

## 疑難排解

### 容器啟動失敗

檢查日誌：
```bash
gcloud run services logs read qrcode-monster --region asia-east1
```

常見問題：
- 環境變數未設定
- PORT 環境變數未正確使用（應使用 `process.env.PORT || 8080`）
- 資料庫初始化失敗

### 502/503 錯誤

可能原因：
- 容器啟動時間過長（超過 4 分鐘）
- 記憶體不足
- 應用程式崩潰

解決方法：
- 增加記憶體配置
- 優化容器啟動時間
- 檢查應用程式錯誤日誌

## 安全建議

1. **不要在程式碼中包含敏感資訊**: 使用環境變數或 Secret Manager
2. **限制存取**: 如不需公開存取，移除 `--allow-unauthenticated` 標籤
3. **啟用 HTTPS**: Cloud Run 預設提供 HTTPS，確保前端使用 HTTPS
4. **定期更新依賴**: 定期執行 `npm audit` 並更新套件

## 參考資源

- [Cloud Run 官方文件](https://cloud.google.com/run/docs)
- [Cloud Build 觸發條件文件](https://cloud.google.com/build/docs/automating-builds/create-manage-triggers)
- [Cloud Run 定價](https://cloud.google.com/run/pricing)
