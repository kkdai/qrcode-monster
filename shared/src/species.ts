import { genomeByte, type Genome } from './genome.ts'
import type { Form } from './forms.ts'
import { FAMILY_NAMES, type Language, type StageNames } from './names.ts'

export const ELEMENTS = ['fire', 'water', 'electric', 'wood'] as const
export type Element = (typeof ELEMENTS)[number]

export const RARITIES = ['common', 'rare', 'epic', 'legendary'] as const
export type Rarity = (typeof RARITIES)[number]

export const RARITY_INFO: Record<Rarity, { chance: number; bonus: number; catchRate: number; expMultiplier: number }> = {
  common: { chance: 0.6, bonus: 0, catchRate: 0.8, expMultiplier: 1 },
  rare: { chance: 0.3, bonus: 6, catchRate: 0.55, expMultiplier: 1.2 },
  epic: { chance: 0.08, bonus: 12, catchRate: 0.35, expMultiplier: 1.5 },
  legendary: { chance: 0.02, bonus: 20, catchRate: 0.2, expMultiplier: 2 },
}

export interface Stats {
  hp: number
  atk: number
  def: number
  spd: number
}

export interface Species {
  element: Element
  rarity: Rarity
  /** Each stat is 40..70 plus the rarity bonus, before evolution bonuses. */
  base: Stats
  names: StageNames
  /** Body plan and required parts, shared by the whole family. */
  form: Form
}

function rarityFor(roll: number): Rarity {
  let cumulative = 0
  for (const rarity of RARITIES) {
    cumulative += RARITY_INFO[rarity].chance
    if (roll < cumulative) return rarity
  }
  return 'legendary'
}

export function speciesOf(genome: Genome): Species {
  const element = ELEMENTS[genomeByte(genome, 0) % ELEMENTS.length]!
  const rarity = rarityFor((genomeByte(genome, 1) * 256 + genomeByte(genome, 2)) / 65536)
  const stat = (index: number) => 40 + (genomeByte(genome, index) % 31) + RARITY_INFO[rarity].bonus
  const families = FAMILY_NAMES[element]
  return {
    element,
    rarity,
    base: { hp: stat(3), atk: stat(4), def: stat(5), spd: stat(6) },
    ...families[genomeByte(genome, 7) % families.length]!,
  }
}

export type Stage = 1 | 2 | 3

export function stageOf(level: number): Stage {
  return level >= 25 ? 3 : level >= 10 ? 2 : 1
}

export function monsterName(genome: Genome, level: number, language: Language): string {
  return speciesOf(genome).names[stageOf(level) - 1]![language]
}
