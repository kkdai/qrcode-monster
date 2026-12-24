import type { Genome } from './genome.ts'
import { knownMoves, type MoveId } from './moves.ts'
import { RARITY_INFO, speciesOf, stageOf, type Stats } from './species.ts'

export const MAX_LEVEL = 50

export function statsOf(genome: Genome, level: number): Stats {
  const { base } = speciesOf(genome)
  const evolved = 10 * (stageOf(level) - 1)
  const scaled = (value: number) => Math.floor(((value + evolved) * level) / 25)
  return {
    hp: scaled(base.hp) + level + 10,
    atk: scaled(base.atk) + 5,
    def: scaled(base.def) + 5,
    spd: scaled(base.spd) + 5,
  }
}

export function expToNext(level: number): number {
  return Math.floor(10 + 6 * level ** 1.6)
}

export function expReward(genome: Genome, level: number, trainer: boolean): number {
  const rarity = RARITY_INFO[speciesOf(genome).rarity].expMultiplier
  return Math.floor(12 + level * 9 * rarity * (trainer ? 1.5 : 1))
}

export function catchChance(genome: Genome, hp: number, maxHp: number, hasAilment: boolean, bonus = 1): number {
  const rate = RARITY_INFO[speciesOf(genome).rarity].catchRate
  return Math.min(0.95, rate * bonus * (1 - (0.7 * hp) / maxHp) * (hasAilment ? 1.3 : 1))
}

export interface Growable {
  genome: Genome
  level: number
  exp: number
  hp: number
}

export interface Growth {
  exp: number
  from: number
  to: number
  before: Stats
  after: Stats
  evolved: boolean
  learned: MoveId[]
}

/** Mutates the monster. A fainted monster levels up but stays fainted. */
export function gainExp(monster: Growable, amount: number): Growth {
  const from = monster.level
  const before = statsOf(monster.genome, from)
  const gained = from >= MAX_LEVEL ? 0 : amount
  monster.exp += gained
  while (monster.level < MAX_LEVEL && monster.exp >= expToNext(monster.level)) {
    monster.exp -= expToNext(monster.level)
    monster.level += 1
  }
  if (monster.level >= MAX_LEVEL) monster.exp = 0
  const after = statsOf(monster.genome, monster.level)
  if (monster.hp > 0) monster.hp += after.hp - before.hp
  const known = knownMoves(monster.genome, from)
  return {
    exp: gained,
    from,
    to: monster.level,
    before,
    after,
    evolved: stageOf(monster.level) > stageOf(from),
    learned: knownMoves(monster.genome, monster.level).filter((move) => !known.includes(move)),
  }
}
