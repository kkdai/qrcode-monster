import { EVENT_SUFFIX, genomeByte, isEventGenome, type Genome } from './genome.ts'
import type { Form } from './forms.ts'
import { FAMILY_NAMES, type Family, type Language, type StageNames } from './names.ts'
import { THIRD_GENERATION } from './third.ts'

export const ELEMENTS = ['fire', 'water', 'electric', 'wood'] as const
export type Element = (typeof ELEMENTS)[number]
export type FamilyKey = `${Element}-${number}`
export const FAMILIES_PER_ELEMENT = 16
/** The base dex: what every player can complete from QR codes. */
export const TOTAL_FAMILIES = ELEMENTS.length * FAMILIES_PER_ELEMENT
/** Event families are numbered after the base ones and have a dex of their own. */
export const EVENT_FAMILIES_PER_ELEMENT = 8
export const TOTAL_EVENT_FAMILIES = ELEMENTS.length * EVENT_FAMILIES_PER_ELEMENT

export function isEventFamily(key: FamilyKey): boolean {
  return Number(key.slice(key.indexOf('-') + 1)) >= FAMILIES_PER_ELEMENT
}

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

/** Families per element in each generation. */
const GENERATION = 8
/**
 * These bytes decide the generation. They were picked so that the starters, every published sample
 * QR and the monsters players already had stayed in the first one when the second arrived.
 */
const GENERATION_BYTES = [15, 17, 18, 21, 25, 26, 29, 30]
const GENERATION_BIT = 32

function familyIndex(genome: Genome): number {
  if (isEventGenome(genome)) return FAMILIES_PER_ELEMENT + (genomeByte(genome, 7) % EVENT_FAMILIES_PER_ELEMENT)
  const mixed = GENERATION_BYTES.reduce((bits, index) => bits ^ genomeByte(genome, index), 0)
  return (genomeByte(genome, 7) % GENERATION) + (mixed & GENERATION_BIT ? GENERATION : 0)
}

/** The same genome moved to a chosen element and family. For the gallery and tests. */
export function withFamily(genome: Genome, element: Element, family: number): Genome {
  const bytes = Array.from({ length: 32 }, (_, index) => genomeByte(genome, index))
  bytes[0] = ELEMENTS.indexOf(element)
  bytes[7] = family % GENERATION
  const hex = () => bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('')
  if (family >= FAMILIES_PER_ELEMENT) return hex() + EVENT_SUFFIX
  if (familyIndex(hex()) !== family) bytes[30]! ^= GENERATION_BIT
  return hex()
}

export function familyAt(element: Element, family: number): Family {
  return (family < FAMILIES_PER_ELEMENT ? FAMILY_NAMES[element][family] : THIRD_GENERATION[element][family - FAMILIES_PER_ELEMENT])!
}

/** Stable identifier for a monster's family, e.g. `fire-0`..`fire-23`. */
export function familyKeyOf(genome: Genome): FamilyKey {
  const element = ELEMENTS[genomeByte(genome, 0) % ELEMENTS.length]!
  return `${element}-${familyIndex(genome)}`
}

const DEX_BASE_GENOME: Genome = '0000000f0f0f0f000000000000000002' + '00'.repeat(16)

/** Canonical representative genome for a family so every player sees the same dex sprite. */
export function familyGenome(element: Element, family: number): Genome {
  return withFamily(DEX_BASE_GENOME, element, family)
}

/** A battle asks for the same few genomes on every hit. Bounded so a long-running server cannot grow. */
const speciesCache = new Map<Genome, Species>()

export function speciesOf(genome: Genome): Species {
  let species = speciesCache.get(genome)
  if (!species) {
    if (speciesCache.size >= 4096) speciesCache.clear()
    speciesCache.set(genome, (species = readSpecies(genome)))
  }
  return species
}

function readSpecies(genome: Genome): Species {
  const element = ELEMENTS[genomeByte(genome, 0) % ELEMENTS.length]!
  const rarity = rarityFor((genomeByte(genome, 1) * 256 + genomeByte(genome, 2)) / 65536)
  const stat = (index: number) => 40 + (genomeByte(genome, index) % 31) + RARITY_INFO[rarity].bonus
  return {
    element,
    rarity,
    base: { hp: stat(3), atk: stat(4), def: stat(5), spd: stat(6) },
    ...familyAt(element, familyIndex(genome)),
  }
}

export type Stage = 1 | 2 | 3

export function stageOf(level: number): Stage {
  return level >= 25 ? 3 : level >= 10 ? 2 : 1
}

export function monsterName(genome: Genome, level: number, language: Language): string {
  return speciesOf(genome).names[stageOf(level) - 1]![language]
}
