# QR Code Monster - 部署指南

## 🚀 快速部署到 GCP

### 重要：資料庫更新說明

最近的更新新增了 i18n 多語言支援，包含以下資料庫變更：
- 新增 `skill_translations` 表 - 技能翻譯
- 新增 `item_translations` 表 - 道具翻譯  
- 新增 `monster_name_translations` 表 - 怪獸名稱翻譯

**Dockerfile 已更新**，部署時會自動執行 `database/setup.js` 來建立所有表格和填充資料。

---

## 📦 部署步驟

### 方法 1: 推送到 GitHub (推薦)

```bash
# 提交所有更改
git add .
git commit -m "feat: add i18n database support"
git push origin main
```

Cloud Build 會自動部署。部署完成後，容器啟動時會：
1. 執行 `database/setup.js` 初始化資料庫
2. 建立所有表格（包含翻譯表）
3. 填充種子資料（16 技能 + 6 道具 + 120 怪獸名稱翻譯）
4. 啟動伺服器

### 方法 2: 手動部署

```bash
# 設定專案 ID
export PROJECT_ID=your-gcp-project-id

# 建構並部署
docker build -t gcr.io/$PROJECT_ID/qrcode-monster:latest .
docker push gcr.io/$PROJECT_ID/qrcode-monster:latest

gcloud run deploy qrcode-monster \
  --image gcr.io/$PROJECT_ID/qrcode-monster:latest \
  --region asia-east1 \
  --platform managed \
  --allow-unauthenticated \
  --port 8080
```

---

## ✅ 驗證部署

### 1. 檢查日誌

```bash
gcloud run services logs read qrcode-monster --region asia-east1 --limit 50
```

應該會看到：
```
🗄️  Setting up database...
✅ Base tables created!
🌐 Creating translation tables...
✅ Translation tables created!
✅ Seeded 48 skill translations
✅ Seeded 18 item translations
✅ Seeded 120 monster names
🎉 Database setup complete!
```

### 2. 測試 API (多語言)

```bash
# 繁體中文
curl -X POST https://your-url/api/scan \
  -H "Content-Type: application/json" \
  -H "Accept-Language: zh-TW" \
  -d '{"qrContent": "test-001"}'

# English
curl -X POST https://your-url/api/scan \
  -H "Accept-Language: en" \
  -d '{"qrContent": "test-002"}'
```

---

## ⚠️ 問題排查

### "no such table: skill_translations" 錯誤

**原因**: 使用了舊版 Dockerfile（使用 `init.js` 而不是 `setup.js`）

**解決方案**:
1. 確認 Dockerfile 第 48 行使用 `database/setup.js`
2. 重新部署：`git push origin main`

---

## 📝 本地測試

```bash
# 測試 Docker 映像
docker build -t qrcode-monster-local .
docker run -p 8080:8080 qrcode-monster-local

# 測試 API
curl http://localhost:8080/api/health
```

---

最後更新: 2025-12-06
