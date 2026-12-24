import type { Localized } from './family.ts'
import type { Genome } from './genome.ts'
import { QUEST_COUNT, type QuestsSave } from './quests.ts'
import { familyKeyOf, stageOf, type FamilyKey, type Stage } from './species.ts'

// Present in every supported runtime, but not part of the ES lib this package compiles against.
declare function structuredClone<T>(value: T): T

export const MAX_MONSTERS = 120
export const MAX_PARTY = 3
export const DAILY_NEW_SCANS = 30
export const DAILY_PVP_REWARDS = 10
export const PVP_LEVEL = 25
export const ITEM_PRICES = { potion: 50, capsule: 80 } as const
export type ItemId = keyof typeof ITEM_PRICES

export interface DexMilestone {
  count: number
  coins: number
  capsules: number
  title: Localized
}

export const DEX_MILESTONES: readonly DexMilestone[] = [
  { count: 8, coins: 200, capsules: 2, title: { 'zh-TW': '見習收藏家', en: 'Novice Collector', ja: 'みならいコレクター' } },
  { count: 16, coins: 400, capsules: 4, title: { 'zh-TW': '街角觀察員', en: 'Street Scout', ja: 'まちかど観察員' } },
  { count: 32, coins: 800, capsules: 6, title: { 'zh-TW': '城市圖鑑師', en: 'City Archivist', ja: 'シティずかん師' } },
  { count: 48, coins: 1200, capsules: 8, title: { 'zh-TW': '定位大師', en: 'Finder Master', ja: 'ファインダー達人' } },
  { count: 64, coins: 2000, capsules: 10, title: { 'zh-TW': '全碼博士', en: 'Code Professor', ja: 'ぜんコードはかせ' } },
] as const

export interface MonsterSave {
  id: string
  genome: Genome
  level: number
  exp: number
  hp: number
  nickname?: string
  caughtAt: number
}

export interface PlayerSave {
  id: string
  tokenHash: string
  backupHash?: string
  name: string
  coins: number
  items: Record<ItemId, number>
  party: string[]
  monsters: Record<string, MonsterSave>
  scans: Record<Genome, { caught: boolean; lastDay: string }>
  families: Record<FamilyKey, Stage>
  dexClaimed: number
  quests: QuestsSave
  daily: { day: string; scans: number; pvp: number }
  /** Last Asia/Taipei calendar day with recorded activity. Internal only. */
  lastSeenDay: string
  trainersBeaten: string[]
  pvp: { wins: number; losses: number }
  createdAt: number
}

export type PublicPlayer = Omit<PlayerSave, 'tokenHash' | 'backupHash' | 'lastSeenDay'> & { hasBackup: boolean }

/** Records a family and its highest stage reached so far. */
export function recordFamily(player: Pick<PlayerSave, 'families'>, genome: Genome, stage: Stage) {
  const key = familyKeyOf(genome)
  const current = player.families[key]
  if (!current || stage > current) player.families[key] = stage
}

/** Highest unlocked dex title derived from collected family count, or null below the first milestone. */
export function dexTitleOf(familyCount: number): Localized | null {
  let title: Localized | null = null
  for (const milestone of DEX_MILESTONES) {
    if (familyCount >= milestone.count) title = milestone.title
  }
  return title
}

/** Number of milestones reached that have not yet been claimed. */
export function dexClaimableCount(familyCount: number, claimed: number): number {
  const eligible = DEX_MILESTONES.filter((milestone) => familyCount >= milestone.count).length
  return Math.max(0, eligible - claimed)
}

/**
 * Pure, idempotent save upgrade. Both FileStore and FirestoreStore pass every loaded record through
 * this single function so old saves missing newer fields work seamlessly.
 */
export function upgradeSave(raw: unknown): PlayerSave {
  const copy = structuredClone(raw) as Partial<PlayerSave> & Record<string, unknown>
  const families: Record<FamilyKey, Stage> = {}
  if (copy.families && typeof copy.families === 'object' && !Array.isArray(copy.families)) {
    for (const [key, stage] of Object.entries(copy.families)) {
      if (stage === 1 || stage === 2 || stage === 3) families[key as FamilyKey] = stage
    }
  }
  for (const monster of Object.values(copy.monsters ?? {})) {
    if (monster && typeof monster.genome === 'string' && typeof monster.level === 'number') {
      recordFamily({ families }, monster.genome, stageOf(monster.level))
    }
  }
  for (const [genome, scan] of Object.entries(copy.scans ?? {})) {
    if (scan?.caught) recordFamily({ families }, genome, 1)
  }

  const dexClaimed =
    typeof copy.dexClaimed === 'number' && Number.isInteger(copy.dexClaimed) && copy.dexClaimed >= 0
      ? copy.dexClaimed
      : 0

  const rawQuests = copy.quests as Partial<QuestsSave> | undefined
  const quests: QuestsSave = {
    day: typeof rawQuests?.day === 'string' ? rawQuests.day : (typeof copy.daily?.day === 'string' ? copy.daily.day : ''),
    progress: Array.from({ length: QUEST_COUNT }, (_, index) => {
      const value = Array.isArray(rawQuests?.progress) ? rawQuests.progress[index] : 0
      return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0
    }),
  }

  const lastSeenDay = typeof copy.lastSeenDay === 'string' ? copy.lastSeenDay : ''

  return {
    ...(copy as PlayerSave),
    families,
    dexClaimed,
    quests,
    lastSeenDay,
  }
}

export const STARTERS = {
  fire: '0000000f0f0f0f000001a3c5e7092b4d6f8192a3b4c5d6e7f8091a2b3c4d5e6f',
  water: '0100000f0f0f0f000101b4d6f8192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b',
  wood: '0300000f0f0f0f000001c5e7092b4d6f8192a3b4c5d6e7f8091a2b3c4d5e6f70',
} as const satisfies Record<string, Genome>
export type StarterId = keyof typeof STARTERS
export const STARTER_LEVEL = 5

export interface Trainer {
  name: { 'zh-TW': string; en: string; ja: string }
  team: ReadonlyArray<{ genome: Genome; level: number }>
  /** Paid once, on the first win. */
  bonus: number
}

export const TRAINERS = {
  rookie: {
    name: { 'zh-TW': '送報生阿哲', en: 'Courier Zed', ja: 'しんぶん配達のゼット' },
    team: [{ genome: '0200000a0a0a0a020000112233445566778899aabbccddeeff00112233445566', level: 5 }],
    bonus: 100,
  },
  ranger: {
    name: { 'zh-TW': '巡山員小藍', en: 'Ranger Blue', ja: 'レンジャーのアオ' },
    team: [
      { genome: '030000101010100301012233445566778899aabbccddeeff0011223344556677', level: 10 },
      { genome: '010000101010100400003344556677889900aabbccddeeff1122334455667788', level: 10 },
    ],
    bonus: 250,
  },
  champion: {
    name: { 'zh-TW': '塔主蕾娜', en: 'Tower Master Lena', ja: 'タワーマスターのレナ' },
    team: [
      { genome: '00a0001414141405020044556677889900aabbccddeeff112233445566778899', level: 18 },
      { genome: '01a00014141414060001556677889900aabbccddeeff00112233445566778899', level: 18 },
      { genome: '03a000141414140701006677889900aabbccddeeff00112233445566778899aa', level: 18 },
    ],
    bonus: 600,
  },
} as const satisfies Record<string, Trainer>
export type TrainerId = keyof typeof TRAINERS

export const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000

/** Calendar date in Asia/Taipei (UTC+8, no daylight saving). */
export function dayOf(timestamp: number): string {
  return new Date(timestamp + TAIPEI_OFFSET_MS).toISOString().slice(0, 10)
}
