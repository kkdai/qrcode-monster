import type { RegionId, TrainerId } from '@qrm/shared'
import type { TextKey } from '../i18n.ts'
import type { Facing, LookId } from './people.ts'

export type MapId = 'town' | 'market' | 'harbor'
export type MusicId = 'town' | 'market' | 'harbor'

export interface Building {
  id: string
  style: 'tower' | 'heal' | 'shop' | 'stallGrill' | 'stallSweets' | 'stallGames' | 'stallTea' | 'marketHeal' | 'harborHeal' | 'lighthouse' | 'containerRed' | 'containerBlue'
  labelKey?: TextKey
  x: number
  y: number
  w: number
  h: number
}

export type NpcTalk =
  | { kind: 'say'; key: TextKey }
  | { kind: 'trainer'; id: TrainerId }
  | { kind: 'heal' }
  | { kind: 'shop' }
  | { kind: 'tower' }

export interface Npc {
  x: number
  y: number
  look: LookId
  facing: Facing
  talk: NpcTalk
}

export interface Exit {
  x: number
  y: number
  /** Destination map; null means under construction (shows `lockedKey`). */
  to: MapId | null
  toX: number
  toY: number
  toFacing: Facing
  /** Region that must be unlocked in server rules before passing. */
  requires?: RegionId
  /** Optional tile where a visual barrier sits while locked (defaults to exit tile). */
  barrierX?: number
  barrierY?: number
  lockedKey: TextKey
}

export interface SignPost {
  x: number
  y: number
  key: TextKey
  /** Allows fast travel to visited regions when true. */
  fastTravel?: boolean
}

export interface MapDef {
  id: MapId
  /** Corresponding shared RegionId, or null for the starter town. */
  region: RegionId | null
  nameKey: TextKey
  music: MusicId
  theme: 'town' | 'market' | 'harbor'
  grid: readonly string[]
  width: number
  height: number
  buildings: readonly Building[]
  npcs: readonly Npc[]
  signs: readonly SignPost[]
  exits: readonly Exit[]
  spawn: { x: number; y: number; facing: Facing }
  /** Encounter tile character (triggers wild encounter with `region`). */
  encounterTile: string
  /** Optional hidden interactive spot (flavor dialogue only). */
  secret?: { x: number; y: number; key: TextKey }
}

/**
 * Tile legend:
 * . ground   , flower/accent   = road/planks   ~ water/sea   # fence/barrier
 * " encounter terrain (tall grass / steam & boxes / seaweeds)
 * T tree (2x2 top-left, t rest)   W wall/cliff   B building   S sign
 * 0 1 2 3 market neon puzzle signs   G market puzzle shutter gate   K hidden corner object
 * a b harbor tide levers   X Y harbor tide channels (bit 0 / bit 1)   C construction barricade
 */
export const SOLID = new Set(['T', 't', '~', '#', 'B', 'S', 'W', '0', '1', '2', '3', 'K', 'a', 'b', 'C'])

const TOWN_GRID = [
  'TtTtTtTtTtTtTtTtTtTtTt',
  'tttttttttttttttttttttt',
  'Tt,....BBBBBBBB....,Tt',
  'tt.....BBBBBBBB.....tt',
  'Tt.....BBBBBBBB.....Tt',
  'tt.....BBBBBBBB.....tt',
  'Tt........==........Tt',
  'ttBBBBBB..==..BBBBBBtt',
  'TtBBBBBB..==..BBBBBBTt',
  'ttBBBBBB..==..BBBBBBtt',
  'TtBBBBBB..==..BBBBBBTt',
  'tt.,==.,..==..,.==,.tt',
  'Tt..==================',
  'tt.,......S=......,.,.',
  'Tt##.###..==..,,....Tt',
  'tt.,,.....==.~~~~~..tt',
  'Tt.,,.....==.~~~~~~.Tt',
  'tt........==.~~~~~~.tt',
  'Tt........==..~~~~..Tt',
  'tt..==========....,.tt',
  'Tt..=....,..,.......Tt',
  'tt""=""""""..##.###.tt',
  'Tt""=""""""",.......Tt',
  'tt""""""""""""..,,..tt',
  'Tt""""""""""""""....Tt',
  'tt"""""""""""""",...tt',
  'TtTtTtTtTtTtTtTtTtTtTt',
  'tttttttttttttttttttttt',
  'TtTtTtTtTtTtTtTtTtTtTt',
  'tttttttttttttttttttttt',
  'TtTtTtTtTtTtTtTtTtTtTt',
  'tttttttttttttttttttttt',
] as const

const MARKET_GRID = [
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'W.K...............#WWWWW',
  'W......BBBB""BBBB.#WWWWW',
  'W.BBBB.BBBB""BBBB.#WWWWW',
  'W.BBBB.BBBB""BBBB.#....W',
  'W.BBBB.0...""1....#....W',
  'W......==========.#....W',
  'W..====..........=#.==.W',
  'W..=..............#.==.W',
  'W..S..============#.==.W',
  'W=================G.==.W',
  '==================G=====',
  'W.."".............#....W',
  'W.""""..BBBB""BBBB#....W',
  'W.""""..BBBB""BBBB#....W',
  'W.""""..BBBB""BBBB#....W',
  'W.""""..2...""3...#WWWWW',
  'W......==========.#WWWWW',
  'W.""""""""""""""".#WWWWW',
  'W.""""""""""""""".#WWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
] as const

const HARBOR_GRID = [
  '~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~~~~~~~~~..C...~~~~~~~~',
  '~.......~~......~~~~~~~~',
  '~.BBBB..~~.BBBB.~~.BBB.~',
  '~.BBBB..~~.BBBB.~~.BBB.~',
  '~.BBBB..~~."""".~~.BBB.~',
  '~.......~~."""".~~.BBB.~',
  '~..====.~~....b.~~.....~',
  '~..S..a.~~.====.~~..=..~',
  '~=======XX======YY===..~',
  '========XX======YY===..~',
  '~.......~~......~~.....~',
  '~.""""..~~......~~.""".~',
  '~.""""..~~.BBBB.~~.""".~',
  '~.""""..~~.BBBB.~~.""".~',
  '~.""""..~~......~~.....~',
  '~.""""..~~."""".~~~~~~~~',
  '~.......~~."""".~~~~~~~~',
  '~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~~~~~~~~~~~~~~~~~~~~~~~',
] as const

export const MAPS: Record<MapId, MapDef> = {
  town: {
    id: 'town',
    region: null,
    nameKey: 'map_town',
    music: 'town',
    theme: 'town',
    grid: TOWN_GRID,
    width: TOWN_GRID[0].length,
    height: TOWN_GRID.length,
    buildings: [
      { id: 'tower', style: 'tower', labelKey: 'tower', x: 7, y: 2, w: 8, h: 4 },
      { id: 'heal', style: 'heal', labelKey: 'heal', x: 2, y: 7, w: 6, h: 4 },
      { id: 'shop', style: 'shop', labelKey: 'shop', x: 14, y: 7, w: 6, h: 4 },
    ],
    npcs: [
      { x: 4, y: 11, look: 'nurse', facing: 'down', talk: { kind: 'heal' } },
      { x: 17, y: 11, look: 'clerk', facing: 'down', talk: { kind: 'shop' } },
      { x: 9, y: 6, look: 'villager', facing: 'down', talk: { kind: 'tower' } },
      { x: 8, y: 13, look: 'child', facing: 'right', talk: { kind: 'say', key: 'npcScan' } },
      { x: 6, y: 19, look: 'villager', facing: 'up', talk: { kind: 'say', key: 'npcGrass' } },
      { x: 17, y: 13, look: 'professor', facing: 'down', talk: { kind: 'say', key: 'npcTypes' } },
      { x: 8, y: 20, look: 'rookie', facing: 'left', talk: { kind: 'trainer', id: 'rookie' } },
      { x: 12, y: 16, look: 'ranger', facing: 'left', talk: { kind: 'trainer', id: 'ranger' } },
      { x: 13, y: 6, look: 'champion', facing: 'down', talk: { kind: 'trainer', id: 'champion' } },
    ],
    signs: [{ x: 10, y: 13, key: 'signTown', fastTravel: true }],
    exits: [
      {
        x: 21,
        y: 12,
        to: 'market',
        toX: 1,
        toY: 12,
        toFacing: 'right',
        requires: 'market',
        barrierX: 20,
        barrierY: 12,
        lockedKey: 'gateNeedRookie',
      },
    ],
    spawn: { x: 10, y: 11, facing: 'down' },
    encounterTile: '"',
  },

  market: {
    id: 'market',
    region: 'market',
    nameKey: 'map_market',
    music: 'market',
    theme: 'market',
    grid: MARKET_GRID,
    width: MARKET_GRID[0].length,
    height: MARKET_GRID.length,
    buildings: [
      { id: 'marketHeal', style: 'marketHeal', labelKey: 'healStation', x: 2, y: 4, w: 4, h: 3 },
      { id: 'stall0', style: 'stallGrill', labelKey: 'stallGrill', x: 7, y: 3, w: 4, h: 3 },
      { id: 'stall1', style: 'stallSweets', labelKey: 'stallSweets', x: 13, y: 3, w: 4, h: 3 },
      { id: 'stall2', style: 'stallGames', labelKey: 'stallGames', x: 8, y: 14, w: 4, h: 3 },
      { id: 'stall3', style: 'stallTea', labelKey: 'stallTea', x: 14, y: 14, w: 4, h: 3 },
    ],
    npcs: [
      { x: 4, y: 7, look: 'nurse', facing: 'down', talk: { kind: 'heal' } },
      { x: 10, y: 6, look: 'vendor', facing: 'down', talk: { kind: 'trainer', id: 'market1' } },
      { x: 16, y: 6, look: 'child', facing: 'down', talk: { kind: 'trainer', id: 'market2' } },
      { x: 11, y: 17, look: 'rookie', facing: 'down', talk: { kind: 'trainer', id: 'market3' } },
      { x: 20, y: 8, look: 'chief', facing: 'down', talk: { kind: 'trainer', id: 'marketGuardian' } },
      { x: 5, y: 10, look: 'villager', facing: 'down', talk: { kind: 'say', key: 'marketNpcClue1' } },
      { x: 15, y: 10, look: 'vendor', facing: 'down', talk: { kind: 'say', key: 'marketNpcClue2' } },
      { x: 11, y: 13, look: 'villager', facing: 'up', talk: { kind: 'say', key: 'marketNpcVibe' } },
    ],
    signs: [{ x: 3, y: 10, key: 'signMarket', fastTravel: true }],
    exits: [
      {
        x: 0,
        y: 12,
        to: 'town',
        toX: 20,
        toY: 12,
        toFacing: 'left',
        lockedKey: 'gateConstruction',
      },
      {
        x: 23,
        y: 12,
        to: 'harbor',
        toX: 1,
        toY: 12,
        toFacing: 'right',
        requires: 'harbor',
        barrierX: 22,
        barrierY: 12,
        lockedKey: 'gateNeedMarketGuardian',
      },
    ],
    spawn: { x: 1, y: 12, facing: 'right' },
    encounterTile: '"',
    secret: { x: 2, y: 2, key: 'marketSecret' },
  },

  harbor: {
    id: 'harbor',
    region: 'harbor',
    nameKey: 'map_harbor',
    music: 'harbor',
    theme: 'harbor',
    grid: HARBOR_GRID,
    width: HARBOR_GRID[0].length,
    height: HARBOR_GRID.length,
    buildings: [
      { id: 'harborHeal', style: 'harborHeal', labelKey: 'healStation', x: 2, y: 5, w: 4, h: 3 },
      { id: 'containerRed', style: 'containerRed', x: 11, y: 5, w: 4, h: 2 },
      { id: 'containerBlue', style: 'containerBlue', x: 11, y: 15, w: 4, h: 2 },
      { id: 'lighthouse', style: 'lighthouse', labelKey: 'lighthouseLabel', x: 19, y: 5, w: 3, h: 4 },
    ],
    npcs: [
      { x: 4, y: 8, look: 'nurse', facing: 'down', talk: { kind: 'heal' } },
      { x: 6, y: 15, look: 'sailor', facing: 'left', talk: { kind: 'trainer', id: 'harbor1' } },
      { x: 11, y: 9, look: 'sailor', facing: 'down', talk: { kind: 'trainer', id: 'harbor2' } },
      { x: 12, y: 17, look: 'ranger', facing: 'up', talk: { kind: 'trainer', id: 'harbor3' } },
      { x: 20, y: 10, look: 'captain', facing: 'down', talk: { kind: 'trainer', id: 'harborGuardian' } },
      { x: 5, y: 10, look: 'villager', facing: 'down', talk: { kind: 'say', key: 'harborNpcTide1' } },
      { x: 10, y: 14, look: 'sailor', facing: 'right', talk: { kind: 'say', key: 'harborNpcTide2' } },
      { x: 11, y: 4, look: 'villager', facing: 'down', talk: { kind: 'say', key: 'harborNpcArcade' } },
    ],
    signs: [{ x: 3, y: 10, key: 'signHarbor', fastTravel: true }],
    exits: [
      {
        x: 0,
        y: 12,
        to: 'market',
        toX: 22,
        toY: 12,
        toFacing: 'left',
        lockedKey: 'gateConstruction',
      },
    ],
    spawn: { x: 1, y: 12, facing: 'right' },
    encounterTile: '"',
  },
}

/** Checks whether `(x, y)` can be stepped on in `map` given current puzzle/tide state. */
export function isTileWalkable(map: MapDef, x: number, y: number, options: { marketPuzzle?: boolean; harborTide?: number } = {}): boolean {
  const tile = map.grid[y]?.[x]
  if (tile === undefined) return false
  if (SOLID.has(tile)) return false
  if (tile === 'G' && !options.marketPuzzle) return false
  if (tile === 'X' && ((options.harborTide ?? 0) & 1) === 0) return false
  if (tile === 'Y' && ((options.harborTide ?? 0) & 2) === 0) return false
  if (map.npcs.some((npc) => npc.x === x && npc.y === y)) return false
  return true
}

// Backwards-compatible exports for town (used by existing e2e helpers).
export const MAP = MAPS.town.grid
export const MAP_WIDTH = MAPS.town.width
export const MAP_HEIGHT = MAPS.town.height
export const BUILDINGS = MAPS.town.buildings
export const NPCS = MAPS.town.npcs
export const SIGN = { x: 10, y: 13 }
export const SPAWN = { x: 10, y: 11 }
export const CLINIC_DOOR = { x: 4, y: 12 }
