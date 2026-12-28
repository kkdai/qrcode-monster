import { describe, expect, it } from 'vitest'
import {
  DAILY_PET_CAP,
  DAILY_WIN_CAP,
  ELEMENTS,
  GUARDIAN_TRAINERS,
  HEART_THRESHOLDS,
  MAX_BOND_POINTS,
  PERSONALITIES,
  STARTERS,
  addMemory,
  applyMonsterBond,
  bondPointsOf,
  bondToday,
  createRng,
  daysTogether,
  familyKeyOf,
  grantBond,
  heartLevelOf,
  heartProgress,
  memoryTimeline,
  personalityOf,
  randomGenome,
  recordMonsterMemory,
  releaseBlockOf,
  speciesOf,
  traitOf,
  upgradeSave,
  type Genome,
  type Memory,
  type MonsterBond,
} from '../src/index.ts'

const ts = (iso: string) => Date.parse(iso)

describe('heart levels and thresholds', () => {
  it('maps points to hearts 1..5 and caps at 150', () => {
    expect(HEART_THRESHOLDS).toEqual([0, 10, 30, 70, 150])
    expect(heartLevelOf(-5)).toBe(1)
    expect(heartLevelOf(Number.NaN)).toBe(1)
    expect(heartLevelOf(0)).toBe(1)
    expect(heartLevelOf(9)).toBe(1)
    expect(heartLevelOf(10)).toBe(2)
    expect(heartLevelOf(29)).toBe(2)
    expect(heartLevelOf(30)).toBe(3)
    expect(heartLevelOf(69)).toBe(3)
    expect(heartLevelOf(70)).toBe(4)
    expect(heartLevelOf(149)).toBe(4)
    expect(heartLevelOf(150)).toBe(5)
    expect(heartLevelOf(999)).toBe(5)

    expect(heartProgress(0)).toEqual({ level: 1, points: 0, current: 0, next: 10 })
    expect(heartProgress(15)).toEqual({ level: 2, points: 15, current: 10, next: 30 })
    expect(heartProgress(150)).toEqual({ level: 5, points: 150, current: 150, next: null })
    expect(heartProgress(200)).toEqual({ level: 5, points: 150, current: 150, next: null })
  })
})

describe('daily bond caps and Taipei rollover', () => {
  it('enforces daily pet (3x +1), snack (1x +3), and win (4x +1) caps without throwing and stays pure', () => {
    const day1 = '2026-12-28'
    let bond: MonsterBond | undefined

    // 3 pets give +1 each; 4th pet succeeds with +0
    for (let i = 1; i <= DAILY_PET_CAP; i++) {
      const snap = structuredClone(bond)
      const res = grantBond(bond, 'pet', day1)
      expect(bond).toEqual(snap)
      expect(res.gained).toBe(1)
      expect(res.bond.pets).toBe(i)
      bond = res.bond
    }
    const extraPet = grantBond(bond, 'pet', day1)
    expect(extraPet.gained).toBe(0)
    expect(extraPet.bond.pets).toBe(DAILY_PET_CAP)
    expect(extraPet.bond.points).toBe(3)
    bond = extraPet.bond

    // 1 snack gives +3; 2nd snack succeeds with +0
    const snack1 = grantBond(bond, 'snack', day1)
    expect(snack1.gained).toBe(3)
    expect(snack1.bond.snack).toBe(true)
    expect(snack1.bond.points).toBe(6)
    bond = snack1.bond

    const snack2 = grantBond(bond, 'snack', day1)
    expect(snack2.gained).toBe(0)
    expect(snack2.bond.points).toBe(6)
    bond = snack2.bond

    // 4 wins give +1 each (total 10 -> heart 2); 5th win succeeds with +0
    for (let i = 1; i <= DAILY_WIN_CAP; i++) {
      const res = grantBond(bond, 'win', day1)
      expect(res.gained).toBe(1)
      expect(res.bond.wins).toBe(i)
      if (i === 4) {
        expect(res.prevLevel).toBe(1)
        expect(res.level).toBe(2)
        expect(res.leveledUp).toBe(true)
      }
      bond = res.bond
    }
    const extraWin = grantBond(bond, 'win', day1)
    expect(extraWin.gained).toBe(0)
    expect(extraWin.bond.wins).toBe(DAILY_WIN_CAP)
    expect(extraWin.bond.points).toBe(10)
    bond = extraWin.bond

    // Next Taipei day resets daily counters while keeping points
    const day2 = '2026-12-29'
    expect(bondToday(bond, day2)).toEqual({ pets: 0, snack: false, wins: 0 })
    const nextDayPet = grantBond(bond, 'pet', day2)
    expect(nextDayPet.gained).toBe(1)
    expect(nextDayPet.bond).toEqual({ points: 11, day: day2, pets: 1, snack: false, wins: 0 })
  })

  it('caps points at 150 and records heart memories once when crossing thresholds', () => {
    const monster: { bond?: MonsterBond; memories?: Memory[] } = {
      bond: { points: 148, day: '2026-12-28', pets: 0, snack: false, wins: 0 },
    }
    const at1 = ts('2026-12-28T23:59:59+08:00')
    const r1 = applyMonsterBond(monster, 'snack', at1)
    expect(r1.gained).toBe(2)
    expect(r1.level).toBe(5)
    expect(r1.leveledUp).toBe(true)
    expect(bondPointsOf(monster)).toBe(MAX_BOND_POINTS)
    expect(monster.memories).toEqual([{ kind: 'heart', level: 5, at: at1 }])

    // Crossing Taipei midnight 2 seconds later resets counters, points remain capped at 150, memory unchanged
    const at2 = ts('2026-12-29T00:00:01+08:00')
    const r2 = applyMonsterBond(monster, 'pet', at2)
    expect(r2.gained).toBe(0)
    expect(r2.leveledUp).toBe(false)
    expect(monster.bond).toEqual({ points: 150, day: '2026-12-29', pets: 1, snack: false, wins: 0 })
    expect(monster.memories).toEqual([{ kind: 'heart', level: 5, at: at1 }])
  })
})

describe('memories, timeline, and daysTogether', () => {
  it('deduplicates memories by key and rejects non-guardian trainers', () => {
    const m: { memories?: Memory[] } = {}
    expect(recordMonsterMemory(m, { kind: 'evolved', stage: 2, at: 100 })).toBe(true)
    expect(recordMonsterMemory(m, { kind: 'evolved', stage: 2, at: 200 })).toBe(false)
    expect(recordMonsterMemory(m, { kind: 'evolved', stage: 3, at: 300 })).toBe(true)
    expect(recordMonsterMemory(m, { kind: 'guardian', trainer: 'rookie', at: 350 })).toBe(false)
    expect(recordMonsterMemory(m, { kind: 'guardian', trainer: 'champion', at: 360 })).toBe(false)
    for (const trainer of GUARDIAN_TRAINERS) {
      expect(recordMonsterMemory(m, { kind: 'guardian', trainer, at: 400 })).toBe(true)
      expect(recordMonsterMemory(m, { kind: 'guardian', trainer, at: 500 })).toBe(false)
    }
    expect(recordMonsterMemory(m, { kind: 'maxed', at: 600 })).toBe(true)
    expect(recordMonsterMemory(m, { kind: 'maxed', at: 700 })).toBe(false)
    expect(recordMonsterMemory(m, { kind: 'heart', level: 2, at: 800 })).toBe(true)
    expect(recordMonsterMemory(m, { kind: 'heart', level: 2, at: 900 })).toBe(false)

    // Original timestamps preserved and pure addMemory does not mutate input
    const before = structuredClone(m.memories)
    const unchanged = addMemory(m.memories, { kind: 'maxed', at: 999 })
    expect(unchanged).toEqual(before)
    expect(m.memories).toHaveLength(2 + GUARDIAN_TRAINERS.length + 1 + 1)
    expect(m.memories![0]).toEqual({ kind: 'evolved', stage: 2, at: 100 })
  })

  it('orders caughtAt met entry and memories chronologically without mutating input', () => {
    const monster = {
      caughtAt: 1000,
      memories: [
        { kind: 'maxed' as const, at: 5000 },
        { kind: 'evolved' as const, stage: 2 as const, at: 2000 },
        { kind: 'heart' as const, level: 2 as const, at: 1000 },
      ],
    }
    const snap = structuredClone(monster.memories)
    const timeline = memoryTimeline(monster)
    expect(monster.memories).toEqual(snap)
    expect(timeline).toEqual([
      { kind: 'met', at: 1000 },
      { kind: 'heart', level: 2, at: 1000 },
      { kind: 'evolved', stage: 2, at: 2000 },
      { kind: 'maxed', at: 5000 },
    ])
  })

  it('computes daysTogether by Asia/Taipei calendar date difference + 1 (min 1)', () => {
    // Same Taipei day
    expect(daysTogether(ts('2026-12-28T00:00:01+08:00'), ts('2026-12-28T23:59:59+08:00'))).toBe(1)
    // 2 seconds across Taipei midnight -> 2 days
    expect(daysTogether(ts('2026-12-28T23:59:59+08:00'), ts('2026-12-29T00:00:01+08:00'))).toBe(2)
    // Across UTC midnight but still same Taipei day (16:00+08 -> 23:00+08 is 08:00Z -> 15:00Z; test 01:00+08 vs 23:00+08)
    expect(daysTogether(ts('2026-12-28T01:00:00+08:00'), ts('2026-12-28T23:00:00+08:00'))).toBe(1)
    // Leap year multi-day span
    expect(daysTogether(ts('2028-02-28T12:00:00+08:00'), ts('2028-03-01T12:00:00+08:00'))).toBe(3)
    // Clock skew in future -> min 1
    expect(daysTogether(ts('2026-12-30T12:00:00+08:00'), ts('2026-12-28T12:00:00+08:00'))).toBe(1)
  })
})

describe('personality derivation', () => {
  it('spreads the six personalities evenly and independently of element, rarity, family, and trait', () => {
    const rng = createRng(7)
    const genomes = Array.from({ length: 30_000 }, () => randomGenome(rng))
    const share = (group: Genome[]) => PERSONALITIES.map((id) => group.filter((g) => personalityOf(g) === id).length / group.length)

    for (const rate of share(genomes)) expect(Math.abs(rate - 1 / 6)).toBeLessThan(0.01)
    const groups = [
      ...ELEMENTS.map((element) => genomes.filter((g) => speciesOf(g).element === element)),
      ...(['common', 'rare', 'epic'] as const).map((rarity) => genomes.filter((g) => speciesOf(g).rarity === rarity)),
      genomes.filter((g) => familyKeyOf(g).endsWith('-0')),
      genomes.filter((g) => traitOf(g) === 'firstStrike'),
    ]
    for (const group of groups) {
      for (const rate of share(group)) expect(Math.abs(rate - 1 / 6)).toBeLessThan(0.03)
    }
  })
})

describe('upgradeSave for buddy, origin, bond, and memories', () => {
  const legacyBase = {
    id: 'b'.repeat(32),
    tokenHash: 'hash',
    name: 'Kai',
    coins: 200,
    items: { potion: 3, capsule: 5 },
    party: ['m1'],
    monsters: {
      m1: { id: 'm1', genome: STARTERS.fire, level: 50, exp: 0, hp: 100, caughtAt: 1000 },
      m2: { id: 'm2', genome: STARTERS.water, level: 5, exp: 0, hp: 20, caughtAt: 2000 },
    },
    scans: {},
    daily: { day: '2026-12-28', scans: 0, pvp: 0 },
    trainersBeaten: ['marketGuardian', 'towerGuardian'],
    pvp: { wins: 0, losses: 0 },
    createdAt: 1000,
  }

  it('defaults missing buddy to party[0], preserves null, repairs missing target, and never fabricates memories', () => {
    const upgraded = upgradeSave(legacyBase)
    expect(upgraded.buddy).toBe('m1')
    expect(upgraded.monsters.m1!.memories).toBeUndefined()
    expect(upgraded.monsters.m1!.bond).toBeUndefined()
    expect(upgraded.monsters.m1!.origin).toBeUndefined()
    expect(upgradeSave(upgraded)).toEqual(upgraded)

    // Explicit null stays null
    const resting = upgradeSave({ ...structuredClone(legacyBase), buddy: null })
    expect(resting.buddy).toBeNull()
    expect(upgradeSave(resting)).toEqual(resting)

    // Valid storage buddy (not in party) stays
    const storageBuddy = upgradeSave({ ...structuredClone(legacyBase), buddy: 'm2' })
    expect(storageBuddy.buddy).toBe('m2')
    expect(upgradeSave(storageBuddy)).toEqual(storageBuddy)

    // Dangling buddy falls back to party[0]
    const dangling = upgradeSave({ ...structuredClone(legacyBase), buddy: 'ghost-id' })
    expect(dangling.buddy).toBe('m1')
    expect(upgradeSave(dangling)).toEqual(dangling)

    // Missing party[0] in monsters falls back to null
    const emptyParty = upgradeSave({ ...structuredClone(legacyBase), party: ['missing'], buddy: 'also-missing' })
    expect(emptyParty.buddy).toBeNull()
    expect(upgradeSave(emptyParty)).toEqual(emptyParty)
  })

  it('cleans and normalizes corrupt origin, bond, and memories idempotently', () => {
    const twentyEmoji = '🌟'.repeat(20)
    const twentyOneEmoji = '🌟'.repeat(21)
    const corrupt = {
      ...structuredClone(legacyBase),
      buddy: 12345,
      monsters: {
        m1: {
          id: 'm1',
          genome: STARTERS.fire,
          level: 25,
          exp: 0,
          hp: 50,
          caughtAt: 1000,
          origin: `  ${twentyEmoji}  `,
          bond: { points: 999, day: '2026-12-28', pets: 99, snack: 'yes', wins: -2 },
          memories: [
            null,
            'bad',
            { kind: 'unknown', at: 10 },
            { kind: 'evolved', stage: 1, at: 10 },
            { kind: 'evolved', stage: 2, at: 1500.9, extra: 'strip' },
            { kind: 'evolved', stage: 2, at: 9999 },
            { kind: 'guardian', trainer: 'rookie', at: 2000 },
            { kind: 'guardian', trainer: 'marketGuardian', at: 2500 },
            { kind: 'heart', level: 1, at: 3000 },
            { kind: 'heart', level: 6, at: 3000 },
            { kind: 'heart', level: 3, at: 3500 },
            { kind: 'maxed', at: -5 },
            { kind: 'maxed', at: 4000 },
          ],
        },
        m2: {
          id: 'm2',
          genome: STARTERS.water,
          level: 5,
          exp: 0,
          hp: 20,
          caughtAt: 2000,
          origin: twentyOneEmoji,
          bond: { points: 'bad', day: 'not-a-day', pets: 3, snack: true, wins: 4 },
          memories: [{ kind: 'evolved', stage: 9, at: 100 }],
        },
        m3: {
          id: 'm3',
          genome: STARTERS.wood,
          level: 5,
          exp: 0,
          hp: 20,
          caughtAt: 3000,
          origin: 'cafe\nline2',
          bond: { points: 25, day: 'bad-date', pets: 2, snack: true, wins: 3 },
          memories: 'not-an-array',
        },
      },
    }

    const fixed = upgradeSave(corrupt)
    expect(fixed.buddy).toBe('m1')
    expect(fixed.monsters.m1!.origin).toBe(twentyEmoji)
    expect(fixed.monsters.m1!.bond).toEqual({ points: 150, day: '2026-12-28', pets: 3, snack: false, wins: 0 })
    expect(fixed.monsters.m1!.memories).toEqual([
      { kind: 'evolved', stage: 2, at: 1500 },
      { kind: 'guardian', trainer: 'marketGuardian', at: 2500 },
      { kind: 'heart', level: 3, at: 3500 },
      { kind: 'maxed', at: 4000 },
    ])

    expect(Object.hasOwn(fixed.monsters.m2!, 'origin')).toBe(false)
    expect(Object.hasOwn(fixed.monsters.m2!, 'bond')).toBe(false)
    expect(Object.hasOwn(fixed.monsters.m2!, 'memories')).toBe(false)

    expect(Object.hasOwn(fixed.monsters.m3!, 'origin')).toBe(false)
    expect(fixed.monsters.m3!.bond).toEqual({ points: 25, day: '', pets: 0, snack: false, wins: 0 })
    expect(Object.hasOwn(fixed.monsters.m3!, 'memories')).toBe(false)

    // Idempotent
    expect(upgradeSave(fixed)).toEqual(fixed)
  })
})

describe('releaseBlockOf with buddy', () => {
  it('places is_buddy after in_party and before in_preset', () => {
    const save = {
      party: ['p1'],
      buddy: 'b1',
      presets: [
        { name: 'Team', ids: ['b1', 'pr1'] },
        { name: '', ids: [] },
        { name: '', ids: [] },
      ],
      monsters: {
        p1: {},
        b1: {},
        pr1: {},
        lk1: { locked: true },
        free: {},
      },
    }
    expect(releaseBlockOf(save, 'lk1')).toBe('monster_locked')
    expect(releaseBlockOf(save, 'p1')).toBe('in_party')
    expect(releaseBlockOf(save, 'b1')).toBe('is_buddy')
    expect(releaseBlockOf(save, 'pr1')).toBe('in_preset')
    expect(releaseBlockOf(save, 'free')).toBeNull()

    // Party beats buddy when both apply
    expect(releaseBlockOf({ ...save, buddy: 'p1' }, 'p1')).toBe('in_party')
    // Lock beats buddy when both apply
    expect(releaseBlockOf({ ...save, buddy: 'lk1' }, 'lk1')).toBe('monster_locked')
  })
})
