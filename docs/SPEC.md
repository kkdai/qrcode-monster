# QR Code Monster 規格 v2（可試玩 POC）

本文件取代 v1 的所有設計與 Firebase 文件。舊內容可從 git 歷史取得。

## 1. 目標

玩家用手機掃描生活中的 QR Code，遇見由該 QR 決定的獨特怪獸，在像素風小鎮中捕捉、培養、進化，並和朋友連線對戰。

POC 完成的條件：一位新玩家打開網址後，不需要說明就能依序完成以下流程，重新整理後進度仍在。

1. 取名並選擇初始怪獸。
2. 在小鎮走動，和 NPC 對話。
3. 掃描 QR（相機、圖片或手動輸入），進入遭遇戰。
4. 削弱並捕捉怪獸。
5. 在草叢或訓練家對戰取得經驗，升級、學會招式、進化。
6. 回治療所補血，在商店買道具，調整隊伍。
7. 用房號和另一位玩家即時對戰。

### 設計支柱

- **QR 就是寶物**：同一個 QR 對所有人都是同一隻怪獸，玩家會互相分享「哪張 QR 有好怪」。
- **三分鐘一輪**：遭遇、戰鬥、獎勵可在排隊時玩完。
- **每一級都有感**：升級顯示能力變化，並固定有招式與進化里程碑。

### 原創要求

可以採用怪獸收集 RPG 的類型慣例。不可使用寶可夢的名稱、角色、圖像、音樂、球形捕捉道具或介面素材。捕捉演出使用本作自己的「QR 定位框」收縮封印。

## 2. 技術架構

```
瀏覽器 Phaser 3 + TS ──REST──▶ Node 24 單一服務 ──▶ Store
        │                        │                 ├ FileStore（本機）
        └────WebSocket───────────┘                 └ FirestoreStore（雲端）
               共用 shared/ 純 TypeScript 規則引擎
```

| 決策 | 選擇 | 理由 |
|---|---|---|
| 渲染 | Phaser 3、Vite、TypeScript | 地圖、動畫、輸入與場景管理齊備，手機瀏覽器可用 |
| UI | 遊戲 UI 全在 Phaser。只有相機預覽、文字輸入、檔案選擇用 DOM overlay | 維持遊戲感，同時可用系統輸入法 |
| 後端 | Express + `ws`，同一個 HTTP server | 一個部署單位，不需處理 CORS |
| 戰鬥 | 伺服器權威。PvE 與 PvP 是同一種 `BattleRoom`，差別只在對手是 AI 或玩家 | 一條程式路徑 |
| 存檔 | 每位玩家一份文件，更新都經過 `store.update(id, fn)` 交易 | 避免多文件不一致 |
| 雲端 | Cloud Run `max-instances=1`、Firestore 專用 named database | 房間在記憶體中，POC 不需 Redis |

正式擴充時，房間狀態移到 Redis 或改用依房號分配的遊戲伺服器。POC 不做。

### 目錄（npm workspaces）

```
shared/src/   genome, species, stats, moves, battle, rng, protocol, i18n 名稱資料
server/src/   index, app, config, auth, http, ws, validate, limit, hub（連線與配對）, rooms（BattleRoom）,
              encounters, game（存檔規則）, store/{file,firestore}
scripts/      smoke, sim
client/src/   main, net, scenes/, sprites/, ui/, audio, i18n
```

伺服器不需編譯，由 Node 24 直接執行 TypeScript（型別剝除）。存檔預設寫入 `data/`；設定 `FIRESTORE_DATABASE` 時改用該 Firestore database。`NODE_ENV=production` 時提供 `client/dist`。

`shared/` 不可依賴 DOM、Node API 或時間。亂數由呼叫端傳入有種子的 RNG。
v1 的 React client 與 JS server 全部移除，不保留相容層，也不搬移舊資料。

## 3. 核心資料

只存無法推導的資料。種族、屬性、稀有度、外觀、能力值、招式、進化階段、特性全由 `genome` 與 `level` 推導。

```ts
type Genome = string            // 64 個小寫 hex
interface MonsterSave { id: string; genome: Genome; level: number; exp: number; hp: number; nickname?: string; locked?: boolean; caughtAt: number }
interface PartyPreset { name: string; ids: string[] }
interface PlayerSave {
  id: string; tokenHash: string; backupHash?: string; name: string; coins: number
  items: { potion: number; potionBig: number; tonic: number; capsule: number; capsulePlus: number }
  shards: Record<Element, number>         // 放生獲得的各屬性像素碎片（之後可製作裝備）
  party: string[]                         // 1 到 3 隻，首位先上場
  presets: PartyPreset[]                  // 3 組可命名的隊伍組合
  monsters: Record<string, MonsterSave>   // 上限 120
  scans: Record<Genome, { caught: boolean; lastDay: string }>
  families: Record<FamilyKey, Stage>      // 收服過的家族與最高進化階段（如 fire-0）
  dexClaimed: number                      // 已領取的家族圖鑑里程碑數
  quests: { day: string; progress: number[] }
  daily: { day: string; scans: number; pvp: number }   // pvp：今日已發獎勵場數
  lastSeenDay: string                     // 內部欄位，記錄最後活動台北日期，不回傳客戶端
  trainersBeaten: string[]
  card: PlayerCardSave                    // 名片公開編號（獨立集合 cards/{cardId} -> playerId）、暫停開關、封鎖名單與攻守每日計數
  pvp: { wins: number; losses: number }
  createdAt: number
}
```

`genome = SHA-256("qrm1:" + QR 原文)`，**在瀏覽器計算**。伺服器只收 hash，因為 QR 可能含 Wi-Fi 密碼或個資。原文不可送出、儲存或寫入 log。

## 4. 遊戲規則

### 屬性與稀有度

火剋木、木剋電、電剋水、水剋火。剋制 ×1.5，被剋 ×0.7，其他 ×1。

| 稀有度 | 機率 | 種族值加成 | 捕捉基礎率 |
|---|---|---|---|
| common | 60% | 0 | 0.80 |
| rare | 30% | +6 | 0.55 |
| epic | 8% | +12 | 0.35 |
| legendary | 2% | +20 | 0.20 |

種族值 `hp/atk/def/spd` 各為 40 到 70（由 genome 決定）加上稀有度加成。每進化一階再加 10。

### 家族

每個屬性 16 個家族，共 64 個，各有 3 個進化階段（192 種外型）。`genome` 第 7 byte 決定世代內的第幾個家族，另外 8 個 byte 的 XOR 取一個位元決定世代（見 `shared/species.ts`）。

| 屬性 | 第一世代（`names.ts`） | 第二世代（`second.ts`） |
|---|---|---|
| 火 | 火苗仔、炭球球、燈籠仔、紅絨狐、火花雛、爆栗鼠、溫泉蜥、煤角羔 | 椒殼蟹、炮仗龍、煤煙蝠、小陶壺、火星甲、小醒獅、湯泉猴、炭鱗甲 |
| 水 | 水珠寶、泡泡魚、小潮龜、雨蛙仔、冰晶兔、軟波母、獺小弟、珍珠蚌 | 墨墨章、小飛魟、海馬苗、冰滴企、噴噴鯨、鋸齒鯊、小白鷺、珍奶杯 |
| 電 | 靜電球、閃閃鼬、電芽蟲、鳴雷雀、磁力仔、插頭貓、燈泡蝸、火花蜥 | 電玩仔、電絲鰻、織電蛛、雷達鴞、靜電蝟、小雷雲、閃翅蜓、電波犬 |
| 木 | 嫩芽仔、蘑菇丁、藤小蛇、橡果熊、花苞蝶、草耳鹿、仙人球、種子龜 | 草刀螂、小捕草、鳳梨丁、竹寶熊、松果豬、草尾雉、番薯鼠、稻草仔 |

- 第一世代的家族共用 18 種體型，靠部件與王者裝飾區分。第二世代每個家族有自己的體型。
- 加入第二世代後，約一半的 QR 會遇到新家族。初始怪獸、已公開的範例 QR，以及當時玩家持有的怪獸維持原樣。
- 既有家族的順序與數量不可更動。再擴充時新增世代。

### 等級

- 等級 1 到 50。升到下一級需要 `10 + 6 × level^1.6`（取整）經驗。滿級不再累積。
- `maxHp = floor(baseHp × level / 25) + level + 10`，其他能力 `floor(base × level / 25) + 5`。
- 進化：Lv.10 第二階，Lv.25 第三階。外觀變大變複雜，名稱改變，保留原本的部件特徵與配色。
- 招式：Lv.1 有撞擊與屬性基本招，Lv.6 與 Lv.14 各學一招，所以最多 4 招。每個屬性另有 3 個進階招式，由 genome 決定學其中哪 2 個與順序。
- 擊敗對手得到 `floor(12 + 敵方等級 × 9 × 稀有度倍率 × 類型倍率)` 經驗。稀有度倍率 1/1.2/1.5/2，類型倍率野生 1、訓練家 1.5。
- 出戰者得全額，隊伍其他存活成員得 50%。PvP 不給經驗，避免洗級。

### 特性

Lv.20 覺醒，由 `genome` 第 31 byte（其他推導都沒用到）`% 12` 決定，不存檔（`shared/traits.ts`，順序不可更動，只能往後加）。區域訓練家與守護者的特性在 `regions.ts` 用 `withTrait` 指定（只改這個 byte，外觀、能力、招式不變）。每個特性只有一個條件；數值由 `npm run sim` 調整。

| 特性 | 效果 |
|---|---|
| 先手必勝 | 上場後第一次出招速度 ×1.5（改變先後順序時才提示） |
| 不倒翁 | HP 高於 11.5% 時不會被一擊打倒，留 1 HP |
| 省電模式 | 在後場待過至少 1 回合，下次上場多 1 能量 |
| 絕緣體 | 不會麻痺 |
| 防火外套 | 不會灼燒 |
| 反射膜 | 被剋制招式打中且存活後獲得護盾（一場一次） |
| 回收再利用 | 打倒對手時回復 1 能量 |
| 壓縮檔 | HP 低於 1/3 時受到的招式傷害 ×0.9 |
| 接力棒 | 下場或倒下時，接替者多 1 能量 |
| 破解者 | 攻擊無視護盾 |
| 備用電源 | 回合結束時能量為 0 就回復 1（一場一次） |
| 雜訊抗性 | 異常狀態少 1 回合；場地規則的傷害與減傷損失減半（無條件進位） |

- 特性、守護者規則與之後的裝備共用 `shared/effects.ts` 的事件掛勾（上場、下場、行動順序、受到傷害、獲得異常、打倒對手、回合結束等）。掛勾只改狀態，不會觸發其他事件，因此不會循環。
- 順序：招式傷害依序為爆擊與亂數 → 場地規則 → 壓縮檔 → 護盾（破解者可略過）→ 不倒翁；之後才是反射膜或回收再利用，再來是招式附加效果。上場時先場地規則、再上場者的特性、最後是下場者的接力棒。回合結束時依雙方順序處理灼燒、再生、狀態倒數、備用電源、能量 +1，再累積後場回合，最後是場地規則。
- 次數與累積值存在 `Fighter`（`uses`、`fresh`、`charge`），重連後不變。觸發時事件串流送出 `trait`，客戶端在該怪獸旁顯示名稱；對手的特性觸發後才顯示。AI 不刻意利用特性。
- 雙方都沒有生效中的特性時，同一 seed 的戰鬥事件與加入特性前完全相同（`client/test/lock.test.ts` 鎖定，同時鎖定既有 genome 的屬性、稀有度、家族、能力值、招式與外觀）。
- 升到 Lv.20 時結算畫面播放覺醒；舊存檔已有 Lv.20 以上怪獸者，進地圖時說明一次（只記在本機）。

### 戰鬥

- 回合制。雙方同時選擇行動，換怪與道具先結算，招式依速度排序，同速由 RNG 決定。
- 行動：招式、換怪、藥水、封印框（只限野生）、逃跑（只限野生，必定成功）。PvP 不可用道具，可以認輸。
- **能量**：上場時 2 點，每回合結束加 1，上限 5。招式消耗 0 到 4 點。撞擊消耗 0，因此永遠有可用行動。
- 傷害：`floor(((2×lv/5+2) × power × atk/def / 50 + 2) × 屬性 × 本系1.2 × 爆擊1.5 × 亂數0.85~1)`，最少 1。爆擊率 1/16。
- 狀態：灼燒（每回合損失 1/12）、麻痺（25% 無法行動）、護盾（下一次傷害減半）、再生（每回合回復 1/12）。每隻同時最多一種異常狀態與一種增益，3 回合後消失，換下場即清除。
- 倒下後該方必須選擇替換。隊伍全倒即落敗。50 回合未分勝負時，比較剩餘 HP 百分比總和。
- 每個屬性 4 種招式，沿用 v1 的 16 招名稱，加上無屬性「撞擊」。數值由 `shared/moves.ts` 的資料表定義（撞擊威力 35，屬性基本招 55）。
- 認輸立即生效，不等對手出招。回合序號 `turn` 在每次結算（含倒下後的替換）加 1；50 回合上限不計替換。
- 捕捉成功不給經驗與金幣。
- 捕捉率：`基礎率 × (1 - 0.7 × hp/maxHp)`，有異常狀態再 ×1.3，上限 0.95。

### 遭遇來源

| 來源 | 規則 |
|---|---|
| QR 掃描 | 怪獸由 QR 決定。等級為隊伍最高等級 -2 到 +1，最低 2。每天最多 30 次新 QR。 |
| 已掃過的 QR | 未捕捉可再挑戰。已捕捉則成為訓練對手，不可再捕捉。每個 QR 每天一次。 |
| 草叢 | 小鎮每步 12% 遇敵，等級 2 到 6；區域草叢依區間等級（70% 主屬性），稀有度最高 rare，可捕捉。 |
| 訓練家 | 小鎮 3 位（Lv.5／10／18）與四個區域各 3 位訓練家＋1 位守護者。區域未開放不可挑戰。首勝有獎金，守護者首勝較高。 |
| PvP | 房號或快速配對。雙方等級統一為 25，HP 全滿，戰後不影響存檔 HP。 |

全隊倒下時送回治療所並補滿，損失 10% 金幣，不會失去怪獸。
每日計數以 Asia/Taipei 日期計算，由伺服器判定。

### 每日委託與家族圖鑑

- **每日委託**：每天依玩家 ID 與台北日期決定 3 個不重複委託（掃描新 QR 2 次、收服 1 隻、贏 3 場、打贏訓練家 1 場、升級 1 次／滿級勝場亦算、剋制屬性招式命中 5 次）。進度於戰鬥結算（含 PvP 勝場與剋制命中）同一次 `store.update` 更新，台北午夜重置。完成每項自動給 60 金幣，三項全完成再給 150 金幣與 2 封印框，結果放進 `Rewards`。
- **家族圖鑑**：記錄收服過的 64 個家族與最高進化階段（`families`）；里程碑為 8／16／32／48／64 個家族，依序給予 200+2／400+4／800+6／1200+8／2000+10（金幣+封印框）與稱號（由收集數推導，不存檔），透過 `POST /api/dex/claim` 一次領取。
- **存檔升級**：FileStore 與 FirestoreStore 讀取存檔時皆經由純函式 `upgradeSave` 補齊舊存檔缺少的欄位（含 `shards`、`presets`、與 `MonsterSave.locked` 壞值修正）。
- **鎖定、像素碎片與隊伍組合**：怪獸可切換鎖定（`MonsterSave.locked`）；鎖定、在隊伍中或任何已儲存組合中的怪獸不可放生（伺服器回 `monster_locked`／`in_party`／`in_preset`／`last_monster`）。放生在同一次 `store.update` 內依稀有度（common 1／rare 3／epic 8／legendary 20）與每 10 級 +1 發放對應屬性碎片（重送不重複給），圖鑑紀錄不變；史詩與傳說放生需二次確認；支援最多 20 隻原子批次放生；碎片用途標示「之後可製作裝備」。提供 3 組可命名、儲存、清空與一鍵套用的隊伍組合，套用時自動略過不存在成員（全遺失回 `preset_empty`），戰鬥中禁止切換，PvP 使用目前隊伍。
- **訓練家名片與分身挑戰**：每位玩家可產生 144-bit 隨機公開名片編號 `cardId`（獨立集合 `cards/{cardId} -> playerId`，與玩家 ID／token／備份碼無關），可換發新卡（舊卡立即失效）與暫停被挑戰。名片 QR 為 `<網址>/#card=<cardId>`：外部相機開啟時老玩家直達名片頁、新玩家完成新手流程後顯示；遊戲內掃描本站名片進入名片頁（不變怪獸、不扣掃描次數），他站同格式仍照一般 QR 處理。名片圖（1080×1350 PNG）與公開頁會顯示過濾後的名稱（三語言資料表，不符於觀看者介面與戰鬥中依語言顯示「訓練家＋四碼」不強制改名）、稱號、圖鑑數與隊伍怪獸（為繪製外觀會傳送怪獸編碼，公開前說明他人能看到並可能藉此遇到同一隻；不公開玩家 ID、金幣或其他存檔）。分身挑戰複製守方隊伍以 PvP 規則（Lv.25、滿血、無道具裝備、特性有效）由 AI 應戰，不影響守方進行中戰鬥或存檔（僅更新防守紀錄與獎勵），不能挑戰自己；主動認輸或斷線攻方得 0 金幣且不增委託進度，平手／認輸／斷線皆計守方守住；攻守獎勵有每日上限（同對玩家每日限前 3 場計獎，守方上限 150 金幣、攻方上限 10 場），未讀防守通知（`unseen*`）跨日保留直到看過並扣除已顯示數量。支援固定原因檢舉（存 `reports` 集合，不收自由文字，唯讀 `npm run -s reports` 列出時間／原因／目前公開名稱／次數且不印檢舉人）與雙向封鎖（可確認後「解除全部封鎖」，不洩漏封鎖名單）；查無／失效／暫停／封鎖統一回 `card_unavailable` 並各自限速。備份還原保留名片所有權。
- **好友、即時邀請與對戰表情貼**：須在對方名片頁明確按下「加為好友」（單純瀏覽不自動登記），單向顯示「待對方掃你」且不打擾對方，雙方都按過才成為好友；上限 100，內部以玩家 ID 關聯，對方換發名片後關係仍在，客戶端僅拿到不透明 handle，不外洩玩家 ID、上線時間或邀請開關。好友頁（`GET /api/friends` 依分頁與頁碼只讀取該頁存檔並限速）顯示公開名片內容，可挑戰分身（`source.type='friend'`）、建立即時對戰房並送出邀請、或移除好友（若遠端移除失敗，再次加好友會自動降回 pending 重走流程）；封鎖會同時移除雙向好友。即時邀請於對方上線且位於小鎮時顯示一次（可接受或略過），對方離線／忙碌／關閉邀請統一回 `invite_unavailable`；60 秒無回應或略過後皆於逾時取消等待並通知邀請方「對方沒有回應」（不通知被拒絕），具備發送頻率限制且可關閉接收邀請。即時 PvP 支援 8 個固定原創像素表情貼（`battle.emote` 僅收固定編號 0–7、不做文字聊天），每 3 秒冷卻一次，可單向靜音對方。
- **匿名每日統計**：伺服器以台北日期累加純數字彙總（`newPlayers`、`activePlayers`、`returnedNextDay`、`battles`、`scans`、`catches`、`questsAllDone`、`pvpMatches`、`backups`、`restores`，不含任何識別資料），每 60 秒（及超過間隔後的活動與關機時）批次寫入 Store（FileStore 存 `stats/{day}.json`、Firestore 用 `FieldValue.increment` 寫 `stats/{day}`）。不開公開 API，透過 `npm run stats` 查看最近 14 天表格與隔日回訪率。

### 區域、守護者規則與進階道具

- **區域與定位印**（`shared/src/regions.ts`）：夜市街（火，野生 12–18，守護者最高 Lv.22，打敗 rookie 開放）、舊港口（水，18–25，Lv.28）、電器街（電，25–32，Lv.35）、後山（木，32–38，Lv.42）；定位印由 `trainersBeaten` 推導（`marksOf`），不另存欄位。
- **訊號塔五連戰**：集滿 4 枚定位印後開放（`regionOpen(player, 'tower')`）。共 5 層（`tower1`–`tower4` 屬性各異，最高 Lv.44／45／46／48；第 5 層為混合屬性頭目「雜訊之主」`towerGuardian`，最高 Lv.50）。存檔新增 `towerFloor`（0–4，公開給客戶端，`upgradeSave` 補 0 並修正壞值），須依序挑戰第 `towerFloor + 1` 層（否則回 `floor_locked`）；層間不自動回復 HP、可用道具；打贏第 5 層、落敗、投降或使用治療所（`/api/heal` 與全滅回治療所）皆歸 0。塔外戰鬥（未全滅）不影響 `towerFloor`。訓練家對戰支援投降（`forfeit`）；區域／塔訓練家 `expScale` 僅首勝生效。
- **守護者規則**（`BattleState.rule` 資料表 hook，`rule=null` 不影響一般戰鬥）：夜市街「爐火」（每第 3 回合結束非火扣 1/16 最大 HP，至少留 1）、舊港口「海霧」（每第 3 回合首擊減半）、電器街「過載」（每第 3 回合結束雙方多回 1 能量）、後山「藤蔓」（雙方換上場即獲再生）、訊號塔「雜訊」（`noise`，每第 3 回合依序輪替觸發爐火→海霧→過載循環，重用前三者實作，`BattleView` 透過 `ruleNext` 與 `ruleIn` 顯示下一條與倒數）。
- **道具**：藥水（40% HP，50 金幣）、大藥水（80% HP，150 金幣，取得首枚定位印後上架）、清醒劑（解除異常狀態，60 金幣）、封印框（80 金幣）、高級封印框（捕捉率 ×1.5，上限 0.95，220 金幣，取得首枚定位印後上架）。PvP 仍禁用所有道具。

### 經濟

新玩家：200 金幣、3 藥水、5 封印框、1 隻自選 Lv.5 初始怪獸（火、水、木各一，固定 genome）。
治療免費。野生勝利 `20+5×等級`，訓練家為其 3 倍（取對方最高等級），PvP 勝 100、敗 30、平手雙方各 30 且不計勝敗（每天最多 10 場有獎勵）。

## 5. 畫面

邏輯解析度 360×640，等比縮放置中。整數縮放像素圖，關閉平滑處理。支援觸控與鍵盤（方向鍵或 WASD、Enter/Z 確認、Esc/X 取消）。

| 場景 | 內容 |
|---|---|
| Title | 動態背景、標誌、開始或繼續、未登入時提供備份卡還原入口、語言切換 |
| Intro | 博士對話，取名，三選一初始怪獸並看得到能力與屬性 |
| Town | 多地圖探索場景（scene key 維持 `town`：小鎮、夜市街、舊港口、電器街、後山、訊號塔；離開地圖釋放材質、位置存檔含 mapId、全隊倒下一律回小鎮治療所門口、顯示目前地名與切換橫幅、告示牌快速前往已造訪區域；建築名牌捲到上方按鈕下會隱藏）。機關狀態只存本機：夜市街 4 個圖案招牌順序、舊港口雙閘門潮位、電器街 3 個開關切換三角／圓圈／方塊三條線路（含重設與北側總開關）、後山藤蔓結切換 3 種固定排法。任何操作後都能走回小鎮（由 `client/test/map.test.ts` 搜尋全部狀態）。承載「雜訊入侵」故事對話（可略過、已看不再播）與四格定位印演出，第四枚拼成完整 QR。訊號塔：集滿四印後小鎮舊塔前出現門（否則列出缺少的印記；櫃台與塔主蕾娜不受影響），進門前確認；塔內一層一名守衛，樓層依 `towerFloor` 顯示，常駐提示「層間不回血、輸或治療從頭來」；中途離塔說明進度保留，`towerFloor > 0` 時治療前須確認。首次打贏雜訊之主播放結局與稱號卡，之後小鎮居民台詞改變；紀念稱號「雜訊終結者」由 `trainersBeaten` 推導，與圖鑑稱號分行顯示於選單 |
| Menu | 玩家名字、金幣、怪獸數、對戰勝敗、備份狀態、訓練家名片、好友與備份卡入口 |
| MyCard / CardView | 公開名片預覽、公開範圍說明（含隊伍怪獸說明）、產出 1080×1350 名片圖 PNG、暫停被挑戰、換發新卡、解除全部封鎖；檢視他人名片並提供「加為好友」（三狀態顯示）、發起 Lv.25 分身挑戰、固定原因檢舉或雙向封鎖 |
| Friends | 好友／待對方掃你分頁（上限 100、分頁瀏覽）、公開名片預覽、挑戰分身、建立即時房並邀請、移除好友與「接收邀請」開關 |
| Backup | 備份卡說明與警語、產生含 QR（`#backup=`）的 PNG 卡片、分享或下載與長按儲存 |
| Scan | 相機預覽加動態定位框、選擇圖片、手動輸入文字、範例 QR（自動辨識備份卡並進入還原流程） |
| Battle | 敵右上、我左下、雙方血條、我方能量、訊息框、2×2 指令選單、招式選單顯示屬性、威力、能量與剋制提示；即時 PvP 提供 8 個原創像素表情貼（3 秒冷卻）與靜音對方切換 |
| Party | 隊伍 3 格與倉庫預覽，查看詳細（含特性名稱與說明，未滿 20 級顯示「Lv.20 覺醒」預告）、鎖定、換位、命名、放生（顯示碎片與限制；史詩／傳說二次確認）、分享 1080×1350 怪獸卡 PNG（收服／進化後亦提供一次點擊可略過的分享選擇；圖上 QR 僅指向遊戲首頁，不含原始 QR 或 genome），並可進入「隊伍組合」（3 組命名／儲存／清空／一鍵套用）與「倉庫管理」（屬性／稀有度／未鎖定篩選、排序、120 隻流暢捲動、像素碎片條、詳細頁特性預覽與最多 20 隻批次放生） |
| Dex | 「家族」（預設，四屬性 64 格、三階段詳細、稱號與里程碑領獎）與「QR 紀錄」雙分頁 |
| Quests | 三張每日委託卡、進度條、全完成獎勵與台北午夜倒數 |
| Shop | 商品、持有數、金幣 |
| Lobby | 建立房間（顯示 5 碼房號）、輸入房號、快速配對、等待動畫 |

### 遊戲感最低標準

- 遇敵有閃爍轉場，雙方滑入，怪獸待機會呼吸起伏。
- 每個屬性有自己的粒子效果。命中有閃白、震動、頓幀，傷害數字彈出，血條平滑減少。
- 捕捉：定位框飛出、收縮、晃動 1 到 3 次，成功時化為 QR 圖樣。
- 升級顯示能力前後對照，進化有完整演出。
- 音效與兩首 8-bit 風原創循環音樂（小鎮、戰鬥）由 WebAudio 合成，可靜音，設定會保存。
- 對話逐字顯示，可點擊跳過。所有等待都有可見回饋，斷線有提示並自動重連。

### 怪獸外觀產生器

`sprites/` 以 genome 決定部件：身體（至少 6 種）、耳角、眼、嘴、尾、翅或背刺、花紋、配色。48×48 像素，有深色外框、三階明暗、正面與背面兩個視角。三個進化階段共用特徵。

正面必須一眼看得出是有臉有肢體的生物，不能像隨機雜訊。legendary 有閃光。另提供 `/gallery.html` 顯示 60 隻供人工審查。

## 6. 協定

型別以 `shared/protocol.ts` 為準，伺服器在邊界驗證所有輸入。

REST（除建立外需 `Authorization: Bearer <id>.<secret>`）：

| 方法 | 路徑 | 用途 |
|---|---|---|
| GET | `/api/health` | 健康檢查 |
| POST | `/api/players` `{name, starter}` | 建立訪客，回傳 token 與存檔 |
| GET | `/api/me` | 讀取存檔（公開格式含 `hasBackup`，不含 hash） |
| POST | `/api/backup` | 產生一次性備份碼（取代舊碼），回傳 `{card, player}` |
| POST | `/api/restore` `{card, secret}` | 免登入以備份碼換發新 token 並踢除舊連線（同 `secret` 可安全重送；每 IP 獨立限速） |
| POST | `/api/heal`、`/api/shop` `{item, qty}`、`/api/party` `{ids}` | 小鎮操作 |
| POST | `/api/monsters/:id/nickname`、`/api/monsters/:id/lock`、`/api/monsters/:id/release`、`/api/monsters/release` | 怪獸命名、鎖定切換、單隻／批次放生（最多 20 隻，原子發放屬性碎片） |
| POST | `/api/presets/:slot/save`、`/api/presets/:slot/rename`、`/api/presets/:slot/clear`、`/api/presets/:slot/apply` | 3 組隊伍組合管理與套用（戰鬥中回 409） |
| POST | `/api/dex/claim` | 領取所有已達成而未領的家族圖鑑里程碑 |
| POST / GET | `/api/card`、`/api/card/rotate`、`/api/card/pause`、`/api/card/defense/ack`、`/api/card/unblock-all`、`/api/cards/:cardId`、`/api/cards/:cardId/report`、`/api/cards/:cardId/block`、`/api/cards/:cardId/friend` | 訓練家名片發卡、換卡、暫停、防守通知扣除確認、解除全部封鎖、公開查詢、固定原因檢舉、雙向封鎖（同步移除好友）與掃名片加好友 |
| GET / POST | `/api/friends`、`/api/friends/settings`、`/api/friends/:handle/remove` | 好友清單與待對方掃你列表、接收邀請開關、移除好友 |

WebSocket `/ws`：

- 客戶端：`auth`、`battle.start`（`scan{genome}`、`grass`、`trainer{id}`、`card{cardId}`、`friend{handle}`）、`pvp.create`、`pvp.join{code}`、`pvp.quick`、`pvp.cancel`、`battle.action{battleId, turn, action}`、`battle.emote{battleId, emote}`、`friend.invite{handle}`、`friend.inviteAccept{inviteId}`、`friend.inviteDecline{inviteId}`。
- 伺服器：`ready`、`pvp.waiting{code}`、`battle.state{view}`、`battle.turn{events, view}`、`battle.end{result, rewards, player}`、`battle.emote{battleId, side, emote}`、`friend.invite{inviteId, fromName, fallbackCode, ttlMs}`、`friend.inviteExpired{inviteId}`、`error{code}`。

規則：
- `view` 只包含玩家有權知道的資訊，不送對手未上場怪獸的細節與已選行動。
- `turn` 不符的行動會被拒絕，重送不會重複結算。獎勵在結束時以一次 `store.update` 寫入。
- 掃描紀錄與每日次數在戰鬥結束時寫入；作廢或因重啟消失的戰鬥不計。
- 等待 PvP 對手時不能開始其他戰鬥，但可使用小鎮操作；斷線即取消等待。
- 同一帳號在別處連線時，舊連線以 close code 4000 關閉，客戶端不應自動重連。
- 一位玩家同時只有一場戰鬥。重連後以 `battle.state` 恢復。戰鬥中 REST 變更隊伍或物品回傳 409。
- PvP 每回合 30 秒，逾時由系統選撞擊。斷線超過 30 秒判負。PvE 斷線 5 分鐘後作廢。
- 伺服器重啟時戰鬥消失，存檔保持戰前狀態。客戶端返回小鎮並提示。

token secret 為 32 bytes 亂數，伺服器只存 SHA-256。每 IP 限制建立玩家與請求頻率，WS 限制訊息大小與頻率。

## 7. 語言

保留 zh-TW（預設）、en、ja。文字以型別化 key 管理，缺漏翻譯在型別檢查時失敗。

## 8. 驗收

- `npm test`：規則、存檔、房間、協定的行為測試。
- `npm run typecheck`、`npm run build`。
- `npm run smoke`：啟動真實伺服器，機器人透過 REST/WS 完成建立、掃描、捕捉、升級、治療、購物，以及兩人 PvP 與重連。
- `npm run e2e`：Playwright 以手機尺寸走過主要畫面並截圖，瀏覽器 console 不得有錯誤。
- 平衡模擬：同等級同稀有度的隨機對戰，1v1 中位長度為 4 到 9 回合（3v3 約 24 到 28 回合，不適用此目標）。初始怪獸對 Lv.2 到 Lv.6 草叢怪的勝率高於 75%。
- 特性模擬（`scripts/sim-traits.ts`，worker 平行）：Lv.25 與 Lv.50 的 3v3，對同一隊無特性。全隊 1 隻持有時勝率 45 到 55%（主要標準），且持有者有出場的場次至少 8% 觸發；3 隻都持有時不超過 65%（湊齊三隻本身是配隊成果）。所有勝率與觸發率目標都計入抽樣誤差：超出目標超過 2 個標準誤才算失敗，輸出會印出誤差；守護者與訊號塔各跑 1000 場。

## 9. 里程碑

1. **M1 規則與伺服器**：移除 v1、建立 workspaces、shared、server、測試、smoke。
2. **M2 單人遊戲**：外觀產生器與 gallery、全部單人場景、音效、e2e。
3. **M3 連線與打磨**：PvP 畫面、重連、三語言、手機操作、README、Dockerfile。
4. **M4 部署**：Cloud Run 與 Firestore 專用 database，線上驗證。

## 10. POC 不做

帳號登入、交易、排行榜、公會、付費、推播、多區域、水平擴充。

已知限制：玩家能自行產生 QR 尋找傳說怪。POC 只用每日上限減緩，正式版可加入地點或活動簽章 QR。訪客 token 存在瀏覽器，清除網站資料後須透過備份卡還原進度。
