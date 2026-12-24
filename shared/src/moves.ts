import { genomeByte, type Genome } from './genome.ts'
import type { Localized } from './names.ts'
import { speciesOf, type Element } from './species.ts'

export type Ailment = 'burn' | 'paralyze'
export type Buff = 'shield' | 'regen'

export type MoveEffect =
  | { type: 'ailment'; kind: Ailment; chance: number }
  | { type: 'buff'; kind: Buff }
  | { type: 'heal'; ratio: number }
  | { type: 'energy'; amount: number }

export interface Move {
  /** null is the neutral element. */
  element: Element | null
  /** 0 means the move deals no damage. */
  power: number
  cost: number
  name: Localized
  effect?: MoveEffect
}

const n = (zh: string, en: string, ja: string): Localized => ({ 'zh-TW': zh, en, ja })

export const MOVES = {
  tackle: { element: null, power: 35, cost: 0, name: n('撞擊', 'Tackle', 'ぶつかり') },

  flameStrike: { element: 'fire', power: 55, cost: 1, name: n('烈焰衝擊', 'Flame Strike', '烈炎撃') },
  burn: { element: 'fire', power: 40, cost: 2, name: n('燃燒', 'Burn', '燃焼'), effect: { type: 'ailment', kind: 'burn', chance: 1 } },
  inferno: { element: 'fire', power: 100, cost: 4, name: n('炎爆', 'Inferno', '炎爆') },
  fireShield: { element: 'fire', power: 0, cost: 1, name: n('火焰護盾', 'Fire Shield', '炎の盾'), effect: { type: 'buff', kind: 'shield' } },

  freeze: { element: 'water', power: 55, cost: 1, name: n('冰封', 'Freeze', '氷結'), effect: { type: 'ailment', kind: 'paralyze', chance: 0.1 } },
  healingSpring: { element: 'water', power: 0, cost: 3, name: n('治癒之泉', 'Healing Spring', '癒しの泉'), effect: { type: 'heal', ratio: 0.35 } },
  waterShield: { element: 'water', power: 0, cost: 1, name: n('水流護盾', 'Water Shield', '水流の盾'), effect: { type: 'buff', kind: 'shield' } },
  tsunami: { element: 'water', power: 85, cost: 3, name: n('海嘯', 'Tsunami', '津波') },

  chainLightning: { element: 'electric', power: 55, cost: 1, name: n('連鎖閃電', 'Chain Lightning', '連鎖雷') },
  paralyze: { element: 'electric', power: 35, cost: 2, name: n('麻痺', 'Paralyze', '麻痺'), effect: { type: 'ailment', kind: 'paralyze', chance: 1 } },
  chargeUp: { element: 'electric', power: 0, cost: 0, name: n('充能', 'Charge Up', 'チャージ'), effect: { type: 'energy', amount: 2 } },
  thunderbolt: { element: 'electric', power: 105, cost: 4, name: n('雷霆萬鈞', 'Sky Thunder', '雷鳴万丈') },

  vineTrap: { element: 'wood', power: 55, cost: 1, name: n('藤蔓纏繞', 'Vine Trap', '蔓の罠') },
  photosynthesis: { element: 'wood', power: 0, cost: 2, name: n('光合作用', 'Photosynthesis', '光合成'), effect: { type: 'buff', kind: 'regen' } },
  seedBomb: { element: 'wood', power: 85, cost: 3, name: n('種子爆彈', 'Seed Burst', '種爆弾') },
  forestPower: { element: 'wood', power: 65, cost: 3, name: n('森林之力', 'Forest Power', '森の力'), effect: { type: 'buff', kind: 'regen' } },
} as const satisfies Record<string, Move>

export type MoveId = keyof typeof MOVES

export function moveOf(id: MoveId): Move {
  return MOVES[id]
}

const ELEMENT_MOVES: Record<Element, { basic: MoveId; advanced: readonly [MoveId, MoveId, MoveId] }> = {
  fire: { basic: 'flameStrike', advanced: ['burn', 'inferno', 'fireShield'] },
  water: { basic: 'freeze', advanced: ['healingSpring', 'waterShield', 'tsunami'] },
  electric: { basic: 'chainLightning', advanced: ['paralyze', 'chargeUp', 'thunderbolt'] },
  wood: { basic: 'vineTrap', advanced: ['photosynthesis', 'seedBomb', 'forestPower'] },
}

export const LEARN_LEVELS = [6, 14] as const
export const FIFTH_MOVE_LEVEL = 35
/** How many moves a monster brings into battle. */
export const LOADOUT_SIZE = 4

/** The genome picks which two of the three advanced moves this monster learns, and in what order. */
export function movesOf(genome: Genome, level: number): MoveId[] {
  const { basic, advanced } = ELEMENT_MOVES[speciesOf(genome).element]
  const first = genomeByte(genome, 8) % 3
  const second = (first + 1 + (genomeByte(genome, 9) % 2)) % 3
  const learned = [first, second].filter((_, slot) => level >= LEARN_LEVELS[slot]!)
  return ['tackle', basic, ...learned.map((index) => advanced[index]!)]
}

/** Everything learned by this level: from FIFTH_MOVE_LEVEL, also the advanced move `movesOf` leaves out. */
export function knownMoves(genome: Genome, level: number): MoveId[] {
  const moves = movesOf(genome, level)
  if (level < FIFTH_MOVE_LEVEL) return moves
  const { advanced } = ELEMENT_MOVES[speciesOf(genome).element]
  return [...moves, ...advanced.filter((move) => !moves.includes(move))]
}

/** Tackle is free, so requiring it means there is always a move to play. */
export function isLoadout(genome: Genome, level: number, moves: readonly MoveId[]): boolean {
  const known = knownMoves(genome, level)
  return (
    moves.length === LOADOUT_SIZE &&
    new Set(moves).size === moves.length &&
    moves.includes('tackle') &&
    moves.every((move) => known.includes(move))
  )
}

/** The moves taken into battle: the player's choice while it is valid, otherwise the usual ones. */
export function loadoutOf(genome: Genome, level: number, chosen?: readonly MoveId[]): MoveId[] {
  return chosen && isLoadout(genome, level, chosen) ? [...chosen] : movesOf(genome, level)
}

const BEATS: Record<Element, Element> = { fire: 'wood', wood: 'electric', electric: 'water', water: 'fire' }

export function effectiveness(attack: Element | null, defender: Element): number {
  if (attack === null) return 1
  if (BEATS[attack] === defender) return 1.5
  if (BEATS[defender] === attack) return 0.7
  return 1
}
