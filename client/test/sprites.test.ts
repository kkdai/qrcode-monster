import { describe, expect, it } from 'vitest'
import { ELEMENTS, FAMILIES_PER_ELEMENT, FAMILY_NAMES, THIRD_GENERATION, familyGenome, withFamily, type Genome, type Stage } from '../../shared/src/index.ts'
import { drawMonster } from '../src/sprites/monster.ts'
import { SIZE } from '../src/sprites/raster.ts'

const byte = (value: number) => value.toString(16).padStart(2, '0')

/** Every family number of an element, event ones included. */
const familiesOf = (element: (typeof ELEMENTS)[number]) =>
  Array.from({ length: FAMILY_NAMES[element].length + THIRD_GENERATION[element].length }, (_, family) => family)

/** Every family, with the other bytes varied by `variant`. */
const genomes: Genome[] = ELEMENTS.flatMap((element) =>
  familiesOf(element).flatMap((family) =>
    [1, 2, 3].map((variant) => {
      const rest = Array.from({ length: 32 }, (_, i) => byte((variant * 53 + i * 29 + family * 7) % 256))
      return withFamily(rest.join(''), element, family)
    }),
  ),
)

const stages: Stage[] = [1, 2, 3]

// Over a thousand sprites are drawn here, which outlasts the default timeout on a busy machine.
describe('monster sprites', () => {
  it('keeps every family, stage and view inside the canvas with a face to see', () => {
    for (const genome of genomes) {
      for (const stage of stages) {
        for (const back of [false, true]) {
          const { pixels } = drawMonster(genome, stage, back)
          const edge = pixels.filter((color, at) => color >= 0 && (at < SIZE || at % SIZE === 0 || at % SIZE === SIZE - 1))
          expect([genome.slice(0, 16), stage, back, edge.length]).toEqual([genome.slice(0, 16), stage, back, 0])
          expect(pixels.filter((color) => color >= 0).length).toBeGreaterThan(200)
        }
      }
    }
  })

  it('draws the same genome the same way, and differently from behind and per stage', () => {
    for (const genome of genomes) {
      const front = drawMonster(genome, 2).pixels
      expect(drawMonster(genome, 2).pixels).toEqual(front)
      expect(drawMonster(genome, 2, true).pixels).not.toEqual(front)
      expect(drawMonster(genome, 3).pixels).not.toEqual(front)
    }
  })

  it('gives every event family its own silhouette, growing with each stage', () => {
    const outline = (genome: Genome, stage: Stage) => drawMonster(genome, stage).pixels.map((color) => (color >= 0 ? 1 : 0))
    const area = (mask: Int32Array) => mask.reduce((sum, on) => sum + on, 0)
    const all = ELEMENTS.flatMap((element) => familiesOf(element).map((family) => familyGenome(element, family)))
    const events = ELEMENTS.flatMap((element) =>
      THIRD_GENERATION[element].map((_, i) => familyGenome(element, FAMILIES_PER_ELEMENT + i)),
    )
    for (const genome of events) {
      const [one, two, three] = stages.map((stage) => area(outline(genome, stage)))
      expect(two, genome.slice(0, 16)).toBeGreaterThan(one! * 1.2)
      expect(three, genome.slice(0, 16)).toBeGreaterThan(two! * 1.05)
    }
    for (const stage of stages) {
      const masks = all.map((genome) => [genome, outline(genome, stage)] as const)
      for (const genome of events) {
        const mine = outline(genome, stage)
        for (const [other, mask] of masks) {
          if (other === genome) continue
          // Pixels covered by one silhouette and not the other, as a share of what either covers.
          // The first two generations share body plans and go far lower, so only event families are held to this.
          let differ = 0
          let either = 0
          mine.forEach((on, at) => {
            differ += on ^ mask[at]!
            either += on | mask[at]!
          })
          expect(differ / either, `${genome.slice(0, 16)} vs ${other.slice(0, 16)} at stage ${stage}`).toBeGreaterThan(0.1)
        }
      }
    }
  })

  it('leaves at least 4px padding inside the dex detail stage card for every family at stage 3', () => {
    const innerWidth = 100 - 8 // 100px card minus 4px border on each side
    const scale = 1.5
    const halfCanvas = (SIZE * scale) / 2
    const centerX = innerWidth / 2
    for (const element of ELEMENTS) {
      for (const i of familiesOf(element)) {
        const { pixels } = drawMonster(familyGenome(element, i), 3, false)
        let minX = SIZE
        let maxX = -1
        for (let y = 0; y < SIZE; y++) {
          for (let x = 0; x < SIZE; x++) {
            if (pixels[y * SIZE + x]! >= 0) {
              if (x < minX) minX = x
              if (x > maxX) maxX = x
            }
          }
        }
        const left = centerX - halfCanvas + minX * scale
        const right = centerX - halfCanvas + (maxX + 1) * scale
        expect(left, `${element}-${i} left`).toBeGreaterThanOrEqual(4)
        expect(innerWidth - right, `${element}-${i} right`).toBeGreaterThanOrEqual(4)
      }
    }
  })
}, 60_000)
