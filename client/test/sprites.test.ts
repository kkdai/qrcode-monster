import { describe, expect, it } from 'vitest'
import { ELEMENTS, FAMILY_NAMES, type Genome, type Stage } from '../../shared/src/index.ts'
import { drawMonster } from '../src/sprites/monster.ts'
import { SIZE } from '../src/sprites/raster.ts'

const byte = (value: number) => value.toString(16).padStart(2, '0')

/** Every family, with the other bytes varied by `variant`. */
const genomes: Genome[] = ELEMENTS.flatMap((element, e) =>
  FAMILY_NAMES[element].flatMap((_, family) =>
    [1, 2, 3].map((variant) => {
      const rest = Array.from({ length: 32 }, (_, i) => byte((variant * 53 + i * 29 + family * 7) % 256))
      rest[0] = byte(e)
      rest[7] = byte(family)
      return rest.join('')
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
}, 60_000)
