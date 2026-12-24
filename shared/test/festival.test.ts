import { describe, expect, it } from 'vitest'
import { FESTIVALS, emptySeasonSave, familyAt, festivalOfDay, upgradeSave } from '../src/index.ts'

const ids = (day: string) => festivalOfDay(day)?.def.id ?? null

describe('festivals', () => {
  it('runs about two weeks around each festival, every listed year', () => {
    for (const year of [2027, 2028, 2029, 2030]) {
      for (const def of FESTIVALS) {
        const festival = festivalOfDay(def.date(year)!)!
        expect(festival.def.id).toBe(def.id)
        expect((Date.parse(festival.to) - Date.parse(festival.from)) / 86_400_000 + 1).toBeGreaterThanOrEqual(14)
      }
    }
    expect(ids('2027-05-01')).toBeNull()
    expect(ids('2026-12-25')).toBe('christmas')
  })

  it('features a family and tells a short story in three languages', () => {
    for (const def of FESTIVALS) {
      expect(familyAt(def.featured.element, def.featured.family)).toBeDefined()
      expect(def.story.length).toBeGreaterThanOrEqual(3)
      expect(def.story.length).toBeLessThanOrEqual(5)
    }
  })

  it('reads a save from before routes and festivals', () => {
    const save = upgradeSave({ id: 'old', monsters: {}, party: [] } as never)
    expect(save).toMatchObject({ festival: { claimed: false, progress: [0, 0, 0] }, routes: {}, titles: [] })
  })
})

describe('battle season and festival in one save', () => {
  it('keeps both exactly as stored through an upgrade', () => {
    const season = { ...emptySeasonSave(), seasonId: '2027-01-18', rating: 1234, peakRating: 1260, wins: 7, title: 'silver' as const }
    const festival = { key: 'newyear:2027', progress: [2, 1, 0], misses: 1, claimed: false }
    const once = upgradeSave({ id: 'both', monsters: {}, party: [], season, festival } as never)
    const twice = upgradeSave(structuredClone(once))
    expect(twice.season).toMatchObject(season)
    expect(twice.festival).toEqual(festival)
  })
})
