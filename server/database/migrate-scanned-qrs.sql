-- 遷移腳本：修改 scanned_qrs 資料表結構
-- 允許不同玩家掃描相同的 QR Code
-- 複合主鍵：(qr_hash, player_id)

-- 1. 創建新表結構
CREATE TABLE scanned_qrs_new (
    qr_hash TEXT NOT NULL,
    player_id TEXT NOT NULL,
    scanned_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (qr_hash, player_id),
    FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
);

-- 2. 複製舊資料（如果有的話）
INSERT INTO scanned_qrs_new (qr_hash, player_id, scanned_at)
SELECT qr_hash, player_id, scanned_at FROM scanned_qrs;

-- 3. 刪除舊表
DROP TABLE scanned_qrs;

-- 4. 重命名新表
ALTER TABLE scanned_qrs_new RENAME TO scanned_qrs;

-- 5. 創建索引
CREATE INDEX idx_scanned_qrs_player_id ON scanned_qrs(player_id);
CREATE INDEX idx_scanned_qrs_hash ON scanned_qrs(qr_hash);
