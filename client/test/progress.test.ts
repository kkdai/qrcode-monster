import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadWorld } from '../src/progress.ts'

afterEach(() => vi.unstubAllGlobals())

const stored = (value: unknown) => vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(value), setItem: () => {} })

describe('local world progress', () => {
  it('drops map and region ids that do not exist', () => {
    stored({ p1: { visited: ['town', 'summit', 'toString', 7, 'harbor'], marksShown: ['market', 'moon', null] } })
    const world = loadWorld('p1')
    expect(world.visited).toEqual(['town', 'harbor'])
    expect(world.marksShown).toEqual(['market'])
    expect(world.heartsSeen).toEqual({})
  })

  it('sanitizes heartsSeen to valid heart levels 1..5', () => {
    stored({
      p1: {
        heartsSeen: { m1: 3, m2: 5, badLow: 0, badHigh: 6, badFloat: 2.5, badStr: '4', badNull: null },
      },
    })
    const world = loadWorld('p1')
    expect(world.heartsSeen).toEqual({ m1: 3, m2: 5 })
  })
})
