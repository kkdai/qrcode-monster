import { describe, expect, it } from 'vitest'
import { SEASONS, familyAt, seasonOfDay, upgradeSave } from '../src/index.ts'

const ids = (day: string) => seasonOfDay(day)?.def.id ?? null

describe('seasons', () => {
  it('runs about two weeks around each festival, every listed year', () => {
    for (const year of [2027, 2028, 2029, 2030]) {
      for (const def of SEASONS) {
        const season = seasonOfDay(def.festival(year)!)!
        expect(season.def.id).toBe(def.id)
        expect((Date.parse(season.to) - Date.parse(season.from)) / 86_400_000 + 1).toBeGreaterThanOrEqual(14)
      }
    }
    expect(ids('2027-05-01')).toBeNull()
    expect(ids('2026-12-25')).toBe('christmas')
  })

  it('features a family and tells a short story in three languages', () => {
    for (const def of SEASONS) {
      expect(familyAt(def.featured.element, def.featured.family)).toBeDefined()
      expect(def.story.length).toBeGreaterThanOrEqual(3)
      expect(def.story.length).toBeLessThanOrEqual(5)
    }
  })

  it('reads a save from before routes and seasons', () => {
    const save = upgradeSave({ id: 'old', monsters: {}, party: [] } as never)
    expect(save).toMatchObject({ season: { claimed: false, progress: [0, 0, 0] }, routes: {}, titles: [] })
  })
})
