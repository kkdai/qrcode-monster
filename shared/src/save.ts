import type { Genome } from './genome.ts'

export const MAX_MONSTERS = 120
export const MAX_PARTY = 3
export const DAILY_NEW_SCANS = 30
export const DAILY_PVP_REWARDS = 10
export const PVP_LEVEL = 25
export const ITEM_PRICES = { potion: 50, capsule: 80 } as const
export type ItemId = keyof typeof ITEM_PRICES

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
  daily: { day: string; scans: number; pvp: number }
  trainersBeaten: string[]
  pvp: { wins: number; losses: number }
  createdAt: number
}

export type PublicPlayer = Omit<PlayerSave, 'tokenHash' | 'backupHash'> & { hasBackup: boolean }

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
