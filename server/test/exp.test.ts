import { describe, expect, it } from 'vitest'
import { STARTERS, createRng } from '../../shared/src/index.ts'
import { planEncounter } from '../src/encounters.ts'
import { newPlayer } from '../src/game.ts'

const now = Date.parse('2026-06-01T04:00:00Z')

function player(trainersBeaten: string[] = []) {
  const save = newPlayer({ id: 'p', tokenHash: 'h', name: 'Mei', starter: 'fire', monsterId: 'm', now })
  save.trainersBeaten = trainersBeaten
  return save
}

const scale = (save: ReturnType<typeof player>, source: Parameters<typeof planEncounter>[1]) =>
  planEncounter(save, source, now, createRng(1)).foe.expScale ?? 1

describe('early experience', () => {
  it('pays more in the town grass and the first region, but not for QR scans', () => {
    expect(scale(player(), { type: 'grass' })).toBe(2)
    expect(scale(player(['rookie']), { type: 'grass', region: 'market' })).toBe(2)
    expect(scale(player(), { type: 'scan', genome: STARTERS.water })).toBe(1)
  })

  it('boosts a trainer on the first win only', () => {
    expect(scale(player(), { type: 'trainer', id: 'rookie' })).toBe(3)
    expect(scale(player(['rookie']), { type: 'trainer', id: 'rookie' })).toBe(1)
  })
})
