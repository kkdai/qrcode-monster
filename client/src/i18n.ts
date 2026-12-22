import { TRAINERS, type ErrorCode, type Language } from '@qrm/shared'

type Entry = readonly [zh: string, en: string, ja: string]

/** Every key needs all three languages, or the tuple type fails to check. */
const TEXT = {
  start: ['開始冒險', 'Start', 'はじめる'],
  continue: ['繼續冒險', 'Continue', 'つづきから'],
  subtitle: ['掃描生活，遇見怪獸', 'Scan the world, meet monsters', 'スキャンしてモンスターに会おう'],
  back: ['返回', 'Back', 'もどる'],
  ok: ['確定', 'OK', 'けってい'],
  cancel: ['取消', 'Cancel', 'やめる'],
  yes: ['好', 'Yes', 'はい'],
  no: ['不要', 'No', 'いいえ'],
  loading: ['讀取中…', 'Loading…', 'よみこみ中…'],
  connecting: ['連線中斷，重新連線中…', 'Connection lost. Reconnecting…', '接続が切れました。再接続中…'],
  replaced: ['這個帳號已在別處登入。', 'Signed in somewhere else.', '別の場所でログインされました。'],
  networkError: ['連不上伺服器，請再試一次。', 'Cannot reach the server. Try again.', 'サーバーにつながりません。'],

  prof1: ['歡迎！我是研究 QR 生態的米拉博士。', 'Welcome! I am Dr. Mira. I study life inside QR codes.', 'ようこそ！QR の生きものを研究するミラはかせです。'],
  prof2: ['生活裡的每一張 QR Code，都住著一隻獨一無二的怪獸。', 'Every QR code around you hides one unique monster.', '身のまわりの QR コードには、それぞれ一匹のモンスターがいます。'],
  askName: ['你叫什麼名字？', 'What is your name?', 'きみの名前は？'],
  namePlaceholder: ['1 到 12 個字', '1 to 12 characters', '1〜12文字'],
  askStarter: ['{name}，選一位夥伴吧！', '{name}, choose your partner!', '{name}、相棒をえらんで！'],
  confirmStarter: ['就決定是{monster}嗎？', 'Go with {monster}?', '{monster}にする？'],

  heal: ['治療所', 'Clinic', 'ちりょう所'],
  healAsk: ['辛苦了！要讓怪獸們休息嗎？（免費）', 'Shall I rest your monsters? (Free)', 'モンスターを休ませますか？（無料）'],
  healDone: ['大家都恢復精神了！', 'Everyone is full of energy!', 'みんな元気になりました！'],
  shop: ['商店', 'Shop', 'ショップ'],
  tower: ['對戰塔', 'Battle Tower', 'バトルタワー'],
  towerSoon: ['對戰塔還在整修中，連線對戰即將開放！', 'The tower is being renovated. Online battles are coming soon!', 'タワーは工事中。通信対戦はもうすぐ！'],
  npcGrass: ['草叢裡住著野生怪獸，走進去要小心喔。', 'Wild monsters live in the tall grass. Watch your step.', '草むらには野生のモンスターがいるよ。'],
  npcScan: ['按下「掃描」，對準任何 QR Code 試試看！', 'Press Scan and point at any QR code!', '「スキャン」を押して QR コードを写してみて！'],
  npcTypes: ['火剋木、木剋電、電剋水、水剋火。記住了嗎？', 'Fire beats wood, wood beats electric, electric beats water, water beats fire.', '火は木に、木は電に、電は水に、水は火に強いんだ。'],
  signTown: ['QR 小鎮：掃描生活，遇見怪獸', 'QR Town: scan the world, meet monsters', 'QRタウン：スキャンで出会おう'],
  trainerAsk: ['{name}：來比一場吧！', '{name}: Want to battle?', '{name}：バトルしよう！'],
  trainerAgain: ['{name}：要再挑戰一次嗎？', '{name}: Another round?', '{name}：もう一回やる？'],

  scan: ['掃描', 'Scan', 'スキャン'],
  scanTitle: ['掃描 QR Code', 'Scan a QR code', 'QR コードをスキャン'],
  scanHint: ['把 QR 放進框框裡', 'Hold a QR code inside the frame', '枠の中に QR を入れてね'],
  cameraStarting: ['啟動相機中…', 'Starting camera…', 'カメラ起動中…'],
  cameraDenied: ['相機未開啟\n仍可選擇圖片或手動輸入', 'No camera access.\nPick an image or type text.', 'カメラが使えません\n画像か文字入力を使ってね'],
  pickImage: ['選擇圖片', 'Pick image', '画像をえらぶ'],
  typeText: ['手動輸入', 'Type text', '文字を入力'],
  sample: ['範例 QR {n}', 'Sample {n}', 'サンプル {n}'],
  manualPlaceholder: ['輸入 QR 內容', 'QR content', 'QR の内容'],
  noQrInImage: ['這張圖片裡找不到 QR Code。', 'No QR code found in that image.', '画像に QR がありません。'],
  summoning: ['呼喚怪獸中…', 'Summoning…', 'よびだし中…'],
  hashUnavailable: ['需要 HTTPS 才能掃描。', 'Scanning needs HTTPS.', 'スキャンには HTTPS が必要です。'],

  wildAppears: ['野生的{name}出現了！', 'A wild {name} appeared!', '野生の{name}があらわれた！'],
  knownAppears: ['{name}來陪你練習了！', '{name} is here to spar!', '{name}がけいこに来た！'],
  trainerSends: ['{trainer}派出了{name}！', '{trainer} sent out {name}!', '{trainer}は{name}をくりだした！'],
  go: ['上吧，{name}！', 'Go, {name}!', 'いけ、{name}！'],
  whatWill: ['{name}要做什麼？', 'What will {name} do?', '{name}はどうする？'],
  chooseNext: ['下一個派誰上場？', 'Who goes next?', 'つぎはだれを出す？'],
  fight: ['招式', 'Moves', 'わざ'],
  swap: ['換怪', 'Swap', 'こうたい'],
  bag: ['道具', 'Items', 'どうぐ'],
  run: ['逃跑', 'Run', 'にげる'],
  potion: ['藥水', 'Potion', 'くすり'],
  capsule: ['封印框', 'Seal Frame', 'ふういんわく'],
  capsuleNotWild: ['只能封印野生怪獸', 'Only wild monsters', '野生だけに使える'],
  capsuleCaught: ['這個 QR 已經捕捉過了', 'Already captured', '捕獲ずみの QR'],
  capsuleFull: ['倉庫已滿', 'Storage is full', '倉庫がいっぱい'],
  power: ['威力 {n}', 'Power {n}', '威力 {n}'],
  cost: ['能量 {n}', 'Cost {n}', 'エナジー {n}'],
  strong: ['效果絕佳', 'Strong', 'ばつぐん'],
  weak: ['效果不佳', 'Weak', 'いまひとつ'],
  support: ['輔助', 'Support', 'ほじょ'],
  waiting: ['結算中…', 'Resolving…', '判定中…'],
  used: ['{name}使出了{move}！', '{name} used {move}!', '{name}の{move}！'],
  effStrong: ['效果絕佳！', 'It hit hard!', '効果はばつぐんだ！'],
  effWeak: ['效果不太好…', 'Not very effective…', '効果はいまひとつ…'],
  crit: ['會心一擊！', 'Critical hit!', '急所に当たった！'],
  shielded: ['護盾擋下了一半！', 'The shield absorbed half!', 'シールドが半減した！'],
  healed: ['{name}回復了{n}點 HP。', '{name} recovered {n} HP.', '{name}は HP が {n} 回復した。'],
  burnHurt: ['{name}受到灼燒傷害！', '{name} is hurt by its burn!', '{name}はやけどのダメージ！'],
  st_burn: ['{name}被灼燒了！', '{name} was burned!', '{name}はやけどした！'],
  st_paralyze: ['{name}麻痺了！', '{name} was paralyzed!', '{name}はまひした！'],
  st_shield: ['{name}張開了護盾！', '{name} raised a shield!', '{name}はシールドを張った！'],
  st_regen: ['{name}開始再生！', '{name} started regenerating!', '{name}は再生しはじめた！'],
  expired: ['{name}的{status}消失了。', "{name}'s {status} wore off.", '{name}の{status}が消えた。'],
  burn: ['灼燒', 'Burn', 'やけど'],
  paralyze: ['麻痺', 'Paralysis', 'まひ'],
  shield: ['護盾', 'Shield', 'シールド'],
  regen: ['再生', 'Regen', '再生'],
  paralyzed: ['{name}麻痺得動不了！', '{name} is paralyzed!', '{name}はしびれて動けない！'],
  fainted: ['{name}倒下了！', '{name} fainted!', '{name}はたおれた！'],
  throwCapsule: ['封印框飛了出去！', 'You threw a Seal Frame!', 'ふういんわくを投げた！'],
  captured: ['成功封印了{name}！', '{name} was captured!', '{name}を捕まえた！'],
  brokeFree: ['{name}掙脫了！', '{name} broke free!', '{name}が抜け出した！'],
  ranAway: ['順利逃走了。', 'Got away safely.', 'うまく逃げきれた。'],
  win: ['勝利！', 'You win!', 'しょうり！'],
  lose: ['你輸了…', 'You lost…', 'まけた…'],
  draw: ['平手。', 'It is a draw.', 'ひきわけ。'],
  coinsGot: ['獲得 {n} 金幣。', 'Earned {n} coins.', '{n}コインを手に入れた。'],
  firstClear: ['首次勝利獎金到手！', 'First-win bonus!', '初勝利ボーナス！'],
  whiteout: ['全隊倒下…回到治療所，遺失 {n} 金幣。', 'Your team fainted. Back to the clinic, {n} coins lost.', '全員たおれた…ちりょう所へ。{n}コイン失った。'],
  expGot: ['{name}獲得 {n} 經驗。', '{name} gained {n} EXP.', '{name}は {n} の経験値を得た。'],
  levelUp: ['{name}升到 Lv.{n}！', '{name} reached Lv.{n}!', '{name}は Lv.{n} になった！'],
  learned: ['{name}學會了{move}！', '{name} learned {move}!', '{name}は{move}を覚えた！'],
  evolving: ['咦？{name}的樣子…！', 'What? {name} is changing!', 'おや？{name}のようすが…！'],
  evolved: ['{name}進化成了{next}！', '{name} evolved into {next}!', '{name}は{next}に進化した！'],
  joined: ['{name}加入了{where}。', '{name} joined your {where}.', '{name}は{where}に加わった。'],
  battleLost: ['戰鬥中斷了，回到小鎮。', 'The battle was interrupted. Back to town.', 'バトルが中断されたので町へ戻ります。'],
  saveFailed: ['戰鬥結果存檔失敗，已重新讀取存檔。', 'The result could not be saved. Your data was reloaded.', '結果を保存できませんでした。データを読み直しました。'],

  party: ['隊伍', 'Party', 'てもち'],
  storage: ['倉庫', 'Storage', '倉庫'],
  dex: ['圖鑑', 'Dex', 'ずかん'],
  details: ['詳細', 'Details', 'くわしく'],
  toLead: ['設為首位', 'Make lead', '先頭にする'],
  toParty: ['加入隊伍', 'Add to party', 'てもちに入れる'],
  toStorage: ['移到倉庫', 'To storage', '倉庫へ'],
  swapWith: ['要換下哪一隻？', 'Swap with which one?', 'どれと入れかえる？'],
  rename: ['命名', 'Rename', '名前をつける'],
  nicknamePlaceholder: ['暱稱（留空清除）', 'Nickname (empty to clear)', 'ニックネーム（空で消す）'],
  release: ['放生', 'Release', 'にがす'],
  releaseAsk: ['確定要放生{name}嗎？無法復原。', 'Release {name}? This cannot be undone.', '{name}をにがす？元に戻せません。'],
  keepOne: ['隊伍至少要有 1 隻怪獸。', 'Your party needs at least one monster.', 'てもちは1匹以上必要です。'],
  emptySlot: ['空位', 'Empty', 'あき'],
  moves: ['招式', 'Moves', 'わざ'],
  dexCount: ['遇見 {seen}　捕捉 {caught}', 'Seen {seen}  Caught {caught}', '出会い {seen}　捕獲 {caught}'],
  dexEmpty: ['還沒有遇見任何 QR 怪獸。去掃描看看！', 'No QR monsters yet. Go scan one!', 'まだ QR モンスターに会っていません。'],
  unknown: ['？？？', '???', '？？？'],

  buy: ['購買', 'Buy', '買う'],
  owned: ['持有 {n}', 'Owned {n}', '持っている {n}'],
  potionDesc: ['回復出戰怪獸 40% HP', 'Restores 40% HP in battle', '戦闘中に HP を 40% 回復'],
  capsuleDesc: ['封印野生怪獸', 'Captures wild monsters', '野生モンスターを封印'],
  bought: ['謝謝惠顧！', 'Thank you!', 'まいどあり！'],
  coins: ['金幣 {n}', '{n} coins', '{n} コイン'],

  e_busy: ['現在不能這麼做。', 'You cannot do that right now.', '今はできません。'],
  e_in_battle: ['戰鬥中不能這麼做。', 'Not during a battle.', 'バトル中はできません。'],
  e_scan_cooldown: ['這個 QR 今天已經挑戰過了，明天再來！', 'Already challenged today. Come back tomorrow!', 'この QR は今日は挑戦ずみ。また明日！'],
  e_scan_limit: ['今天的新 QR 次數用完了。', 'No new QR scans left today.', '今日の新しい QR はここまで。'],
  e_party_fainted: ['隊伍都倒下了，先去治療所吧。', 'Your party fainted. Visit the clinic.', 'ちりょう所で回復しよう。'],
  e_not_enough_coins: ['金幣不夠。', 'Not enough coins.', 'コインが足りません。'],
  e_storage_full: ['倉庫已滿。', 'Storage is full.', '倉庫がいっぱいです。'],
  e_rate_limited: ['動作太快了，稍等一下。', 'Too fast. Wait a moment.', '少し待ってください。'],
  e_generic: ['發生問題了，請再試一次。', 'Something went wrong. Try again.', 'エラーが起きました。'],

  element_fire: ['火', 'Fire', '火'],
  element_water: ['水', 'Water', '水'],
  element_electric: ['電', 'Volt', '電'],
  element_wood: ['木', 'Wood', '木'],
  element_none: ['無', 'None', '無'],
  rarity_common: ['普通', 'Common', 'ふつう'],
  rarity_rare: ['稀有', 'Rare', 'レア'],
  rarity_epic: ['史詩', 'Epic', 'エピック'],
  rarity_legendary: ['傳說', 'Legend', 'でんせつ'],
  stat_hp: ['HP', 'HP', 'HP'],
  stat_atk: ['攻擊', 'ATK', 'こうげき'],
  stat_def: ['防禦', 'DEF', 'ぼうぎょ'],
  stat_spd: ['速度', 'SPD', 'すばやさ'],
} as const satisfies Record<string, Entry>

export type TextKey = keyof typeof TEXT

const COLUMN: Record<Language, 0 | 1 | 2> = { 'zh-TW': 0, en: 1, ja: 2 }
let language: Language = 'zh-TW'

export const getLanguage = () => language
export const setLanguage = (next: Language) => {
  language = next
  document.documentElement.lang = next
}

export function t(key: TextKey, params: Record<string, string | number> = {}): string {
  return TEXT[key][COLUMN[language]].replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ''))
}

export function errorText(code: ErrorCode | 'network'): string {
  if (code === 'network') return t('networkError')
  const key = `e_${code}`
  return t(Object.hasOwn(TEXT, key) ? (key as TextKey) : 'e_generic')
}

/** Trainer names live in shared data; `id` is what the server calls the opposing team. */
export function trainerName(id: string): string {
  return Object.hasOwn(TRAINERS, id) ? TRAINERS[id as keyof typeof TRAINERS].name[language] : id
}
