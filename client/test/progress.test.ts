import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadWorld } from '../src/progress.ts'

afterEach(() => vi.unstubAllGlobals())

const stored = (value: unknown) => vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(value), setItem: () => {} })

describe('local world progress', () => {
  it('drops map and region ids that do not exist', () => {
    stored({ p1: { visited: ['town', 'arcade', 'toString', 7, 'harbor'], marksShown: ['market', 'moon', null] } })
    const world = loadWorld('p1')
    expect(world.visited).toEqual(['town', 'harbor'])
    expect(world.marksShown).toEqual(['market'])
  })
})
