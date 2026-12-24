import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  ELEMENTS,
  EVENT_SUFFIX,
  FAMILIES_PER_ELEMENT,
  FAMILY_NAMES,
  GENOME_PREFIX,
  LANGUAGES,
  THIRD_GENERATION,
  createRng,
  dexCounts,
  familyGenome,
  familyKeyOf,
  isGenome,
  isMonsterGenome,
  movesOf,
  randomGenome,
  speciesOf,
  statsOf,
  traitOf,
  upgradeSave,
  withTrait,
  type Element,
} from '../src/index.ts'

const events = ELEMENTS.flatMap((element) =>
  THIRD_GENERATION[element].map((family, i) => ({ element, family, index: FAMILIES_PER_ELEMENT + i })),
)

describe('event families', () => {
  it('never come out of a QR code', () => {
    for (let i = 0; i < 10_000; i++) {
      const genome = createHash('sha256').update(`${GENOME_PREFIX}https://example.com/${i}`).digest('hex')
      expect(Number(familyKeyOf(genome).split('-')[1])).toBeLessThan(FAMILIES_PER_ELEMENT)
    }
  })

  it('are reached only through the suffix, which a scan genome may not carry', () => {
    const plain = randomGenome(createRng(1))
    const event = plain + EVENT_SUFFIX
    expect([isGenome(plain), isMonsterGenome(plain)]).toEqual([true, true])
    expect([isGenome(event), isMonsterGenome(event)]).toEqual([false, true])
    for (const bad of [plain + 'g4', plain + EVENT_SUFFIX + EVENT_SUFFIX, plain.slice(2) + EVENT_SUFFIX, `${plain}00`]) {
      expect(isMonsterGenome(bad), bad).toBe(false)
    }
  })

  it('each have their own key, element and names', () => {
    for (const { element, family, index } of events) {
      const genome = familyGenome(element, index)
      expect(genome.endsWith(EVENT_SUFFIX)).toBe(true)
      expect(familyKeyOf(genome)).toBe(`${element}-${index}`)
      expect(speciesOf(genome).element).toBe(element)
      expect(speciesOf(genome).names).toBe(family.names)
    }
    for (const language of LANGUAGES) {
      const names = ELEMENTS.flatMap((element: Element) =>
        [...FAMILY_NAMES[element], ...THIRD_GENERATION[element]].flatMap((family) => family.names.map((stage) => stage[language])),
      )
      expect(new Set(names).size).toBe(names.length)
    }
  })

  it('follow the same rules for stats, moves and traits as everything else', () => {
    const rng = createRng(5)
    for (let i = 0; i < 50; i++) {
      const plain = randomGenome(rng)
      const element = speciesOf(plain).element
      if (THIRD_GENERATION[element].length === 0) continue
      const event = plain + EVENT_SUFFIX
      expect(speciesOf(event).base).toEqual(speciesOf(plain).base)
      expect(speciesOf(event).rarity).toBe(speciesOf(plain).rarity)
      expect(statsOf(event, 30)).toEqual(statsOf(plain, 30))
      expect(movesOf(event, 30)).toEqual(movesOf(plain, 30))
      expect(traitOf(event)).toBe(traitOf(plain))
      const changed = withTrait(event, 'sturdy')
      expect(changed.endsWith(EVENT_SUFFIX)).toBe(true)
      expect(familyKeyOf(changed)).toBe(familyKeyOf(event))
    }
  })

  it('count in a dex of their own', () => {
    expect(dexCounts({ 'fire-0': 1, 'fire-15': 2, 'fire-16': 1, 'water-23': 3 })).toEqual({ base: 2, event: 2 })
  })

  it('keep a chosen loadout and their dex entry when a save is loaded', () => {
    const genome = familyGenome('water', FAMILIES_PER_ELEMENT)
    const moves = movesOf(genome, 14)
    const save = upgradeSave({ monsters: { m: { id: 'm', genome, level: 14, exp: 0, hp: 1, moves, caughtAt: 0 } } })
    expect(save.monsters.m!.moves).toEqual(moves)
    expect(save.families).toEqual({ [`water-${FAMILIES_PER_ELEMENT}`]: 2 })
  })
})
