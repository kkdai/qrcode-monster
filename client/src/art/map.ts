import type { LookId, Facing } from './people.ts'
import type { TextKey } from '../i18n.ts'
import type { TrainerId } from '@qrm/shared'

/**
 * . grass  , flower  = path  ~ water  # fence  " tall grass  T tree (2×2, marked at its top left, others t)
 * B building (blocked)  S sign
 */
export const MAP = [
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
  'Tt..==============..Tt',
  'tt.,......S=......,.tt',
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
]

export const MAP_WIDTH = MAP[0]!.length
export const MAP_HEIGHT = MAP.length

export const SOLID = new Set(['T', 't', '~', '#', 'B', 'S'])

export interface Building {
  id: 'tower' | 'heal' | 'shop'
  x: number
  y: number
  w: number
  h: number
}

export const BUILDINGS: Building[] = [
  { id: 'tower', x: 7, y: 2, w: 8, h: 4 },
  { id: 'heal', x: 2, y: 7, w: 6, h: 4 },
  { id: 'shop', x: 14, y: 7, w: 6, h: 4 },
]

export interface Npc {
  x: number
  y: number
  look: LookId
  facing: Facing
  talk: { kind: 'say'; key: TextKey } | { kind: 'trainer'; id: TrainerId } | { kind: 'heal' } | { kind: 'shop' } | { kind: 'tower' }
}

/** Building keepers stand at their doors. */
export const NPCS: Npc[] = [
  { x: 4, y: 11, look: 'nurse', facing: 'down', talk: { kind: 'heal' } },
  { x: 17, y: 11, look: 'clerk', facing: 'down', talk: { kind: 'shop' } },
  { x: 9, y: 6, look: 'villager', facing: 'down', talk: { kind: 'tower' } },
  { x: 8, y: 13, look: 'child', facing: 'right', talk: { kind: 'say', key: 'npcScan' } },
  { x: 6, y: 19, look: 'villager', facing: 'up', talk: { kind: 'say', key: 'npcGrass' } },
  { x: 17, y: 13, look: 'professor', facing: 'down', talk: { kind: 'say', key: 'npcTypes' } },
  { x: 8, y: 20, look: 'rookie', facing: 'left', talk: { kind: 'trainer', id: 'rookie' } },
  { x: 12, y: 16, look: 'ranger', facing: 'left', talk: { kind: 'trainer', id: 'ranger' } },
  { x: 13, y: 6, look: 'champion', facing: 'down', talk: { kind: 'trainer', id: 'champion' } },
]

export const SIGN = { x: 10, y: 13 }
export const SPAWN = { x: 10, y: 11 }
export const CLINIC_DOOR = { x: 4, y: 12 }
