import { TOWER_FLOORS, type RegionId, type TrainerId } from '@qrm/shared'
import type { TextKey } from '../i18n.ts'
import type { Facing, LookId } from './people.ts'

export type MapId = 'town' | 'market' | 'harbor' | 'arcade' | 'mountain' | 'tower'
export type MusicId = MapId

export interface Building {
  id: string
  style: 'tower' | 'heal' | 'shop' | 'stallGrill' | 'stallSweets' | 'stallGames' | 'stallTea' | 'marketHeal' | 'harborHeal' | 'lighthouse' | 'containerRed' | 'containerBlue' | 'arcadeHeal' | 'screenWall' | 'mountainHeal' | 'teaHouse'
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
  to: MapId
  toX: number
  toY: number
  toFacing: Facing
  /** Region that must be unlocked in server rules before passing. */
  requires?: RegionId
  /** Optional tile where a visual barrier sits while locked (defaults to exit tile). */
  barrierX?: number
  barrierY?: number
  /** Said at the barrier; only exits with `requires` have one. */
  lockedKey?: TextKey
  /** A door in a wall: entered by walking into it, after a confirmation. */
  door?: boolean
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
  theme: MapId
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
 * a b harbor tide levers   X Y harbor tide channels (bit 0 / bit 1)
 * p q r arcade switches   R arcade reset   M arcade main breaker   i j k arcade shutters
 * V screen wall   m arcade cabinet
 * x y z vine passages (open in arrangement 0 / 1 / 2)   P vine knot   e tea bush
 */
export const SOLID = new Set(['T', 't', '~', '#', 'B', 'S', 'W', '0', '1', '2', '3', 'K', 'a', 'b', 'p', 'q', 'r', 'R', 'M', 'V', 'm', 'P', 'e'])

/** Puzzle state kept on the device. */
export interface Mechanisms {
  marketPuzzle: boolean
  /** Two-bit mask (bit 0 = lever a, bit 1 = lever b) controlling harbor tide gates. */
  harborTide: number
  /** Three-bit mask of which arcade switches are flipped. */
  arcadeSwitches: number
  /** Which of the three vine arrangements is showing. */
  mountainVines: number
}

/** Circuits (0 triangle, 1 circle, 2 square) each arcade switch inverts, as a bit mask. */
export const SWITCH_CIRCUITS = [0b011, 0b110, 0b100] as const
export const arcadePower = (switches: number) => SWITCH_CIRCUITS.reduce((power, mask, index) => (switches & (1 << index) ? power ^ mask : power), 0)
/** Switches 1 and 3 power all three circuits. The breaker by the far side sets exactly this. */
export const ARCADE_SOLVED = 0b101
export const VINE_ARRANGEMENTS = 3

/** Tiles the player works by facing them and pressing A (the market's signs keep their own order logic). */
export const MECHANISM_TILES = ['a', 'b', 'p', 'q', 'r', 'R', 'M', 'P']

/** The state after touching the mechanism drawn as `tile`, or null when that tile is not one. */
export function operate<T extends Mechanisms>(tile: string, state: T): T | null {
  switch (tile) {
    case 'a':
      return { ...state, harborTide: state.harborTide ^ 1 }
    case 'b':
      return { ...state, harborTide: state.harborTide ^ 2 }
    case 'p':
      return { ...state, arcadeSwitches: state.arcadeSwitches ^ 1 }
    case 'q':
      return { ...state, arcadeSwitches: state.arcadeSwitches ^ 2 }
    case 'r':
      return { ...state, arcadeSwitches: state.arcadeSwitches ^ 4 }
    case 'R':
      return { ...state, arcadeSwitches: 0 }
    case 'M':
      return { ...state, arcadeSwitches: ARCADE_SOLVED }
    case 'P':
      return { ...state, mountainVines: (state.mountainVines + 1) % VINE_ARRANGEMENTS }
    default:
      return null
  }
}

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
  '~~~~~~~~~~......~~~~~~~~',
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

const ARCADE_GRID = [
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWW.WWWWWWWWWWW',
  'W.....K.VVV...VVV......W',
  'W......................W',
  'W..mm..............mm..W',
  'W......................W',
  'W......M...............W',
  'WVVVVVVVVVVVkVVVVVVVVVVW',
  'W......................W',
  'W..""".....mm....""""..W',
  'WVVVVVjVVVVVVVVVVVVVVVVW',
  'W......................W',
  'W..mm..""""""..mm......W',
  'WVVVVVVVVVVVVVVVViVVVVVW',
  'W......................W',
  'W.BBBB...p...q...r..R..W',
  'W.BBBB.................W',
  'W.BBBB..mm.......BBBB..W',
  'W................BBBB..W',
  'W..S......,==,.........W',
  'W.""""""...==..."""""""W',
  'W.""""""...==..."""""""W',
  'WWWWWWWWWWWW=WWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
] as const

const MOUNTAIN_GRID = [
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'W....................K.W',
  'W..ee..............ee..W',
  'W......P...............W',
  'W##########xx##########W',
  'W......................W',
  'W.."""""...........P...W',
  'W.."""""....""""""".ee.W',
  'W......................W',
  'W##########~~~~~###zz##W',
  'W......................W',
  'W....P......BBBB.......W',
  'W...........BBBB.......W',
  'W..eeeee........"""""..W',
  'W######yy##########zz##W',
  'W......................W',
  'W.BBBB......P..........W',
  'W.BBBB.................W',
  'W.BBBB.....,==,..."""""W',
  'W..S.......,==,..."""""W',
  'W.......""""==.........W',
  'WWWWWWWWWWWW=WWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
] as const

const TOWER_GRID = [
  'WWWWWWWWWWWWW',
  'WWWWWWWWWWWWW',
  'WWWWWWWWWWWWW',
  'WWWWWWWWWWWWW',
  'WWWWWWWWWWWWW',
  'WV.V.....V.VW',
  'W...........W',
  'W...........W',
  'WW==WWWWWWWWW',
  'WV.........VW',
  'W...........W',
  'W...........W',
  'WWWWWWWWW==WW',
  'WV.........VW',
  'W...........W',
  'W...........W',
  'WW==WWWWWWWWW',
  'WV.........VW',
  'W...........W',
  'W...........W',
  'WWWWWWWWW==WW',
  'WV.........VW',
  'W...........W',
  'W...........W',
  'WWWWWW=WWWWWW',
  'WWWWWWWWWWWWW',
  'WWWWWWWWWWWWW',
  'WWWWWWWWWWWWW',
  'WWWWWWWWWWWWW',
  'WWWWWWWWWWWWW',
  'WWWWWWWWWWWWW',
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
      ...[10, 11].map((x) => ({ x, y: 5, to: 'tower' as const, toX: 6, toY: 23, toFacing: 'up' as const, requires: 'tower' as const, lockedKey: 'towerSealed' as const, door: true })),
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
      },
      { x: 12, y: 3, to: 'arcade', toX: 12, toY: 23, toFacing: 'up', requires: 'arcade', lockedKey: 'gateNeedHarborGuardian' },
    ],
    spawn: { x: 1, y: 12, facing: 'right' },
    encounterTile: '"',
  },

  arcade: {
    id: 'arcade',
    region: 'arcade',
    nameKey: 'map_arcade',
    music: 'arcade',
    theme: 'arcade',
    grid: ARCADE_GRID,
    width: ARCADE_GRID[0].length,
    height: ARCADE_GRID.length,
    buildings: [
      { id: 'arcadeHeal', style: 'arcadeHeal', labelKey: 'healStation', x: 2, y: 17, w: 4, h: 3 },
      { id: 'screenWall', style: 'screenWall', labelKey: 'screenWallLabel', x: 17, y: 19, w: 4, h: 2 },
    ],
    npcs: [
      { x: 4, y: 20, look: 'nurse', facing: 'down', talk: { kind: 'heal' } },
      { x: 15, y: 16, look: 'techie', facing: 'down', talk: { kind: 'trainer', id: 'arcade1' } },
      { x: 2, y: 13, look: 'gamer', facing: 'right', talk: { kind: 'trainer', id: 'arcade2' } },
      { x: 15, y: 10, look: 'rookie', facing: 'down', talk: { kind: 'trainer', id: 'arcade3' } },
      { x: 14, y: 5, look: 'warden', facing: 'down', talk: { kind: 'trainer', id: 'arcadeGuardian' } },
      { x: 7, y: 16, look: 'techie', facing: 'down', talk: { kind: 'say', key: 'arcadeNpcClue' } },
      { x: 14, y: 20, look: 'child', facing: 'left', talk: { kind: 'say', key: 'arcadeNpcReset' } },
      { x: 8, y: 20, look: 'villager', facing: 'right', talk: { kind: 'say', key: 'arcadeNpcVibe' } },
    ],
    signs: [{ x: 3, y: 21, key: 'signArcade', fastTravel: true }],
    exits: [
      { x: 12, y: 24, to: 'harbor', toX: 12, toY: 4, toFacing: 'down' },
      { x: 12, y: 3, to: 'mountain', toX: 12, toY: 23, toFacing: 'up', requires: 'mountain', lockedKey: 'gateNeedArcadeGuardian' },
    ],
    spawn: { x: 12, y: 23, facing: 'up' },
    encounterTile: '"',
    secret: { x: 6, y: 4, key: 'arcadeSecret' },
  },

  mountain: {
    id: 'mountain',
    region: 'mountain',
    nameKey: 'map_mountain',
    music: 'mountain',
    theme: 'mountain',
    grid: MOUNTAIN_GRID,
    width: MOUNTAIN_GRID[0].length,
    height: MOUNTAIN_GRID.length,
    buildings: [
      { id: 'mountainHeal', style: 'mountainHeal', labelKey: 'healStation', x: 2, y: 19, w: 4, h: 3 },
      { id: 'teaHouse', style: 'teaHouse', labelKey: 'teaHouseLabel', x: 12, y: 14, w: 4, h: 2 },
    ],
    npcs: [
      { x: 4, y: 22, look: 'nurse', facing: 'down', talk: { kind: 'heal' } },
      { x: 17, y: 18, look: 'farmer', facing: 'down', talk: { kind: 'trainer', id: 'mountain1' } },
      { x: 9, y: 13, look: 'hiker', facing: 'down', talk: { kind: 'trainer', id: 'mountain2' } },
      { x: 14, y: 9, look: 'ranger', facing: 'down', talk: { kind: 'trainer', id: 'mountain3' } },
      { x: 14, y: 5, look: 'keeper', facing: 'down', talk: { kind: 'trainer', id: 'mountainGuardian' } },
      { x: 9, y: 19, look: 'farmer', facing: 'down', talk: { kind: 'say', key: 'mountainNpcClue' } },
      { x: 17, y: 14, look: 'villager', facing: 'down', talk: { kind: 'say', key: 'mountainNpcTea' } },
      { x: 5, y: 11, look: 'hiker', facing: 'right', talk: { kind: 'say', key: 'mountainNpcFog' } },
    ],
    signs: [{ x: 3, y: 22, key: 'signMountain', fastTravel: true }],
    exits: [{ x: 12, y: 24, to: 'arcade', toX: 12, toY: 4, toFacing: 'down' }],
    spawn: { x: 12, y: 23, facing: 'up' },
    encounterTile: '"',
    secret: { x: 21, y: 4, key: 'mountainSecret' },
  },

  tower: {
    id: 'tower',
    region: 'tower',
    nameKey: 'map_tower',
    music: 'tower',
    theme: 'tower',
    grid: TOWER_GRID,
    width: TOWER_GRID[0].length,
    height: TOWER_GRID.length,
    buildings: [],
    // One guard a floor, bottom to top, in the order the server expects.
    npcs: TOWER_FLOORS.map((id, floor) => ({
      x: 6,
      y: 22 - floor * 4,
      look: (['rookie', 'sailor', 'techie', 'hiker', 'noise'] as const)[floor]!,
      facing: 'down' as const,
      talk: { kind: 'trainer' as const, id },
    })),
    signs: [],
    exits: [{ x: 6, y: 24, to: 'town', toX: 11, toY: 6, toFacing: 'down' }],
    spawn: { x: 6, y: 23, facing: 'up' },
    encounterTile: '"',
  },
}

/** Checks whether `(x, y)` can be stepped on in `map` given the current puzzle state. */
export function isTileWalkable(map: MapDef, x: number, y: number, state: Partial<Mechanisms> = {}): boolean {
  const tile = map.grid[y]?.[x]
  if (tile === undefined || SOLID.has(tile)) return false
  if (!isPassageOpen(tile, state)) return false
  return !map.npcs.some((npc) => npc.x === x && npc.y === y)
}

/** False for a gate, channel or vine that is currently closed; true for every other tile. */
export function isPassageOpen(tile: string, state: Partial<Mechanisms>): boolean {
  if (tile === 'G') return Boolean(state.marketPuzzle)
  if (tile === 'X') return ((state.harborTide ?? 0) & 1) !== 0
  if (tile === 'Y') return ((state.harborTide ?? 0) & 2) !== 0
  const circuit = 'ijk'.indexOf(tile)
  if (circuit >= 0) return (arcadePower(state.arcadeSwitches ?? 0) & (1 << circuit)) !== 0
  const arrangement = 'xyz'.indexOf(tile)
  if (arrangement >= 0) return (state.mountainVines ?? 0) === arrangement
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
