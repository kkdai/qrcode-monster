import type { Localized } from './family.ts'
import type { Genome } from './genome.ts'
import { familyGenome, withFamily, type Element } from './species.ts'
import { withTrait, type TraitId } from './traits.ts'

export const RULE_IDS = ['hearth', 'fog', 'overload', 'vines', 'noise'] as const
export type RuleId = (typeof RULE_IDS)[number]

export type RegionKey = 'market' | 'harbor' | 'arcade' | 'mountain' | 'tower'

export interface Trainer {
  name: Localized
  team: ReadonlyArray<{ genome: Genome; level: number }>
  /** Paid once, on the first win. */
  bonus: number
  /** null for town trainers. */
  region: RegionKey | null
  kind: 'trainer' | 'guardian'
  /** Active battle rule for guardian encounters. */
  rule?: RuleId
  /** Optional EXP multiplier for higher-region trainers so progression avoids tedious grinding. */
  expScale?: number
}

const g = (element: Element, family: number, trait: TraitId): Genome => withTrait(familyGenome(element, family), trait)
const RARE_BASE: Genome = '00aa000f0f0f0f000000000000000002' + '00'.repeat(16)
const rareFamily = (element: Element, family: number, trait: TraitId): Genome =>
  withTrait(withFamily(RARE_BASE, element, family), trait)

export const TRAINERS = {
  rookie: {
    name: { 'zh-TW': '送報生阿哲', en: 'Courier Zed', ja: 'しんぶん配達のゼット' },
    team: [{ genome: '0200000a0a0a0a020000112233445566778899aabbccddeeff00112233445566', level: 5 }],
    bonus: 100,
    region: null,
    kind: 'trainer',
    expScale: 3,
  },
  ranger: {
    name: { 'zh-TW': '巡山員小藍', en: 'Ranger Blue', ja: 'レンジャーのアオ' },
    team: [
      { genome: '030000101010100301012233445566778899aabbccddeeff0011223344556677', level: 10 },
      { genome: '010000101010100400003344556677889900aabbccddeeff1122334455667788', level: 10 },
    ],
    bonus: 250,
    region: null,
    kind: 'trainer',
    expScale: 3,
  },
  champion: {
    name: { 'zh-TW': '塔主蕾娜', en: 'Tower Master Lena', ja: 'タワーマスターのレナ' },
    team: [
      { genome: '00a0001414141405020044556677889900aabbccddeeff112233445566778899', level: 18 },
      { genome: '01a00014141414060001556677889900aabbccddeeff00112233445566778899', level: 18 },
      { genome: '03a000141414140701006677889900aabbccddeeff00112233445566778899aa', level: 18 },
    ],
    bonus: 600,
    region: null,
    kind: 'trainer',
  },

  // Night Market (fire, wild 12-18, guardian max 22)
  market1: {
    name: { 'zh-TW': '炭烤哥阿明', en: 'Grill Guy Ming', ja: '炭火焼きのアミン' },
    team: [
      { genome: g('fire', 1, 'recycle'), level: 13 },
      { genome: g('fire', 8, 'fireproof'), level: 14 },
      { genome: g('fire', 4, 'firstStrike'), level: 14 },
    ],
    bonus: 350,
    region: 'market',
    kind: 'trainer',
    expScale: 2.5,
  },
  market2: {
    name: { 'zh-TW': '糖葫蘆小芸', en: 'Sugar-Fruit Yun', ja: 'フルーツ飴のユン' },
    team: [
      { genome: g('fire', 2, 'firstStrike'), level: 15 },
      { genome: g('electric', 2, 'insulated'), level: 15 },
      { genome: g('fire', 6, 'recycle'), level: 16 },
    ],
    bonus: 400,
    region: 'market',
    kind: 'trainer',
    expScale: 2.5,
  },
  market3: {
    name: { 'zh-TW': '彈珠台阿豪', en: 'Pinball Hao', ja: 'ピンボールのハオ' },
    team: [
      { genome: g('fire', 5, 'breaker'), level: 16 },
      { genome: g('fire', 9, 'firstStrike'), level: 17 },
      { genome: g('electric', 5, 'powerSave'), level: 18 },
    ],
    bonus: 450,
    region: 'market',
    kind: 'trainer',
    expScale: 2.5,
  },
  marketGuardian: {
    name: { 'zh-TW': '夜市總管阿旺', en: 'Market Chief Wang', ja: '夜市総管のワン' },
    team: [
      { genome: g('electric', 0, 'insulated'), level: 19 },
      { genome: g('fire', 3, 'baton'), level: 20 },
      { genome: g('fire', 13, 'fireproof'), level: 22 },
    ],
    bonus: 1000,
    region: 'market',
    kind: 'guardian',
    rule: 'hearth',
    expScale: 1.3,
  },

  // Old Harbor (water, wild 18-25, guardian max 28)
  harbor1: {
    name: { 'zh-TW': '釣魚伯阿順', en: 'Angler Shun', ja: '釣り人のシュン' },
    team: [
      { genome: g('water', 1, 'powerSave'), level: 19 },
      { genome: g('water', 2, 'zip'), level: 20 },
      { genome: g('water', 3, 'reflector'), level: 21 },
    ],
    bonus: 500,
    region: 'harbor',
    kind: 'trainer',
    expScale: 2,
  },
  harbor2: {
    name: { 'zh-TW': '渡輪手小晴', en: 'Ferryhand Qing', ja: 'フェリー係のチン' },
    team: [
      { genome: g('water', 6, 'baton'), level: 21 },
      { genome: g('wood', 2, 'recycle'), level: 22 },
      { genome: g('water', 10, 'zip'), level: 22 },
    ],
    bonus: 550,
    region: 'harbor',
    kind: 'trainer',
    expScale: 2,
  },
  harbor3: {
    name: { 'zh-TW': '貨櫃員大偉', en: 'Dockhand Wei', ja: 'コンテナ係のウェイ' },
    team: [
      { genome: g('water', 8, 'sturdy'), level: 23 },
      { genome: g('water', 13, 'zip'), level: 24 },
      { genome: g('wood', 7, 'noiseGuard'), level: 25 },
    ],
    bonus: 600,
    region: 'harbor',
    kind: 'trainer',
    expScale: 2,
  },
  harborGuardian: {
    name: { 'zh-TW': '港務長海生', en: 'Harbormaster Hai', ja: '港湾長のハイ' },
    team: [
      { genome: g('wood', 12, 'sturdy'), level: 26 },
      { genome: g('water', 9, 'noiseGuard'), level: 27 },
      { genome: g('water', 12, 'noiseGuard'), level: 28 },
    ],
    bonus: 1400,
    region: 'harbor',
    kind: 'guardian',
    rule: 'fog',
    expScale: 2.2,
  },

  // Electric Arcade (electric, wild 25-32, guardian max 35)
  arcade1: {
    name: { 'zh-TW': '維修師阿傑', en: 'Repair Tech Jie', ja: '修理屋のジェ' },
    team: [
      { genome: g('electric', 4, 'backup'), level: 26 },
      { genome: g('electric', 8, 'powerSave'), level: 27 },
      { genome: g('electric', 6, 'insulated'), level: 27 },
    ],
    bonus: 650,
    region: 'arcade',
    kind: 'trainer',
    expScale: 3,
  },
  arcade2: {
    name: { 'zh-TW': '音遊妹小薰', en: 'Rhythm Gamer Xun', ja: '音ゲーのシュン' },
    team: [
      { genome: g('electric', 1, 'firstStrike'), level: 28 },
      { genome: g('fire', 10, 'recycle'), level: 29 },
      { genome: g('electric', 7, 'breaker'), level: 29 },
    ],
    bonus: 700,
    region: 'arcade',
    kind: 'trainer',
    expScale: 3,
  },
  arcade3: {
    name: { 'zh-TW': '機台王阿寬', en: 'Cabinet King Kuan', ja: '筐体王のクアン' },
    team: [
      { genome: g('electric', 9, 'breaker'), level: 30 },
      { genome: g('electric', 11, 'recycle'), level: 31 },
      { genome: g('fire', 11, 'backup'), level: 32 },
    ],
    bonus: 750,
    region: 'arcade',
    kind: 'trainer',
    expScale: 3,
  },
  arcadeGuardian: {
    name: { 'zh-TW': '電路館長小電', en: 'Arcade Warden Dian', ja: '回路館長のディエン' },
    team: [
      { genome: g('fire', 12, 'powerSave'), level: 33 },
      { genome: g('electric', 10, 'backup'), level: 34 },
      { genome: rareFamily('electric', 15, 'insulated'), level: 35 },
    ],
    bonus: 2000,
    region: 'arcade',
    kind: 'guardian',
    rule: 'overload',
    expScale: 3.2,
  },

  // Back Mountain (wood, wild 32-38, guardian max 42)
  mountain1: {
    name: { 'zh-TW': '採茶姨阿蓮', en: 'Tea Picker Lian', ja: '茶摘みのリエン' },
    team: [
      { genome: g('wood', 1, 'powerSave'), level: 33 },
      { genome: g('wood', 5, 'sturdy'), level: 34 },
      { genome: g('wood', 6, 'recycle'), level: 34 },
    ],
    bonus: 800,
    region: 'mountain',
    kind: 'trainer',
    expScale: 3.4,
  },
  mountain2: {
    name: { 'zh-TW': '登山客阿宇', en: 'Hiker Yu', ja: 'ハイカーのユウ' },
    team: [
      { genome: g('wood', 8, 'sturdy'), level: 35 },
      { genome: g('water', 4, 'zip'), level: 36 },
      { genome: g('wood', 9, 'baton'), level: 36 },
    ],
    bonus: 850,
    region: 'mountain',
    kind: 'trainer',
    expScale: 3.4,
  },
  mountain3: {
    name: { 'zh-TW': '護林員小森', en: 'Forester Sen', ja: '森守りのセン' },
    team: [
      { genome: g('wood', 11, 'reflector'), level: 36 },
      { genome: g('wood', 13, 'sturdy'), level: 37 },
      { genome: g('water', 14, 'zip'), level: 38 },
    ],
    bonus: 900,
    region: 'mountain',
    kind: 'trainer',
    expScale: 3.4,
  },
  mountainGuardian: {
    name: { 'zh-TW': '山徑守望者阿松', en: 'Ridge Keeper Song', ja: '山道の番人ソン' },
    team: [
      { genome: g('water', 7, 'zip'), level: 40 },
      { genome: g('wood', 3, 'sturdy'), level: 41 },
      { genome: rareFamily('wood', 15, 'reflector'), level: 42 },
    ],
    bonus: 2800,
    region: 'mountain',
    kind: 'guardian',
    rule: 'vines',
    expScale: 3.6,
  },

  // Signal Tower (5-floor gauntlet; unlocked with all 4 region marks)
  tower1: {
    name: { 'zh-TW': '一層守衛赤焰', en: '1F Guard Blaze', ja: '1階番人アカネ' },
    team: [
      { genome: g('fire', 7, 'firstStrike'), level: 36 },
      { genome: g('fire', 14, 'recycle'), level: 39 },
      { genome: g('fire', 15, 'fireproof'), level: 44 },
    ],
    bonus: 1000,
    region: 'tower',
    kind: 'trainer',
    expScale: 3.5,
  },
  tower2: {
    name: { 'zh-TW': '二層守衛潮汐', en: '2F Guard Tide', ja: '2階番人ウシオ' },
    team: [
      { genome: g('water', 5, 'reflector'), level: 37 },
      { genome: g('water', 11, 'zip'), level: 40 },
      { genome: g('water', 15, 'noiseGuard'), level: 45 },
    ],
    bonus: 1200,
    region: 'tower',
    kind: 'trainer',
    expScale: 3.5,
  },
  tower3: {
    name: { 'zh-TW': '三層守衛高壓', en: '3F Guard Volt', ja: '3階番人ボルト' },
    team: [
      { genome: g('electric', 3, 'insulated'), level: 38 },
      { genome: g('electric', 12, 'breaker'), level: 41 },
      { genome: g('electric', 14, 'backup'), level: 46 },
    ],
    bonus: 1400,
    region: 'tower',
    kind: 'trainer',
    expScale: 3.5,
  },
  tower4: {
    name: { 'zh-TW': '四層守衛古藤', en: '4F Guard Bramble', ja: '4階番人シゲリ' },
    team: [
      { genome: g('wood', 4, 'baton'), level: 39 },
      { genome: g('wood', 10, 'sturdy'), level: 43 },
      { genome: g('wood', 14, 'powerSave'), level: 48 },
    ],
    bonus: 1600,
    region: 'tower',
    kind: 'trainer',
    expScale: 3.5,
  },
  towerGuardian: {
    name: { 'zh-TW': '雜訊之主', en: 'Lord of Noise', ja: 'ノイズの主' },
    team: [
      { genome: g('fire', 13, 'noiseGuard'), level: 42 },
      { genome: g('water', 12, 'reflector'), level: 45 },
      { genome: g('electric', 13, 'breaker'), level: 50 },
    ],
    bonus: 4000,
    region: 'tower',
    kind: 'guardian',
    rule: 'noise',
    expScale: 3.8,
  },
} as const satisfies Record<string, Trainer>

export type TrainerId = keyof typeof TRAINERS

export const TOWER_FLOORS = ['tower1', 'tower2', 'tower3', 'tower4', 'towerGuardian'] as const satisfies readonly TrainerId[]

/** 0-based floor index (0-4) for Signal Tower trainers, or -1 for non-tower trainers. */
export function towerFloorIndex(id: TrainerId): number {
  return (TOWER_FLOORS as readonly string[]).indexOf(id)
}

export interface Region {
  name: Localized
  element: Element | null
  wild: readonly [number, number] | null
  guardian: TrainerId
  requires: RegionKey | null
  rule: RuleId | null
  /** EXP multiplier for wild monsters here, on every fight. */
  wildExp?: number
}

/** The town grass is where a new player has to start, so it pays better than its levels suggest. */
export const TOWN_WILD_EXP = 2

export const REGIONS = {
  market: {
    name: { 'zh-TW': '夜市街', en: 'Night Market', ja: 'ナイトマーケット' },
    element: 'fire',
    wild: [12, 18],
    guardian: 'marketGuardian',
    requires: null,
    rule: 'hearth',
    wildExp: 2,
  },
  harbor: {
    name: { 'zh-TW': '舊港口', en: 'Old Harbor', ja: 'オールドハーバー' },
    element: 'water',
    wild: [18, 25],
    guardian: 'harborGuardian',
    requires: 'market',
    rule: 'fog',
  },
  arcade: {
    name: { 'zh-TW': '電器街', en: 'Electric Arcade', ja: 'デンキ街' },
    element: 'electric',
    wild: [25, 32],
    guardian: 'arcadeGuardian',
    requires: 'harbor',
    rule: 'overload',
  },
  mountain: {
    name: { 'zh-TW': '後山', en: 'Back Mountain', ja: 'ウラヤマ' },
    element: 'wood',
    wild: [32, 38],
    guardian: 'mountainGuardian',
    requires: 'arcade',
    rule: 'vines',
  },
  tower: {
    name: { 'zh-TW': '訊號塔', en: 'Signal Tower', ja: 'シグナルタワー' },
    element: null,
    wild: null,
    guardian: 'towerGuardian',
    requires: 'mountain',
    rule: 'noise',
  },
} as const satisfies Record<RegionKey, Region>

export type RegionId = keyof typeof REGIONS

export const MARK_REGIONS: readonly RegionId[] = ['market', 'harbor', 'arcade', 'mountain']

export function marksOf(player: { trainersBeaten: readonly string[] }): RegionId[] {
  return MARK_REGIONS.filter((region) => player.trainersBeaten.includes(REGIONS[region].guardian))
}

export function regionOpen(player: { trainersBeaten: readonly string[] }, region: RegionId): boolean {
  if (region === 'tower') return marksOf(player).length === MARK_REGIONS.length
  const req = REGIONS[region].requires
  if (req === null) return player.trainersBeaten.includes('rookie')
  return player.trainersBeaten.includes(REGIONS[req].guardian)
}

export function regionTrainers(region: RegionId): TrainerId[] {
  return (Object.keys(TRAINERS) as TrainerId[]).filter((id) => TRAINERS[id].region === region)
}
