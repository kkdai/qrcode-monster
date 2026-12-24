import { describe, expect, it } from 'vitest'
import {
  PRESET_COUNT,
  SHARD_BASE,
  STARTERS,
  emptyPresets,
  emptyShards,
  filterAndSortMonsters,
  isHighRarity,
  releaseBlockOf,
  shardYield,
  speciesOf,
  totalShards,
  upgradeSave,
  withFamily,
  type Element,
  type Genome,
  type Rarity,
} from '../src/index.ts'

function genomeFor(element: Element, rarity: Rarity, family = 0): Genome {
  const byte1 = rarity === 'common' ? 0x10 : rarity === 'rare' ? 0xb0 : rarity === 'epic' ? 0xf0 : 0xff
  const base = `00${byte1.toString(16).padStart(2, '0')}0012141618000102030405060708090a0b0c0d0e0f101112131415161718`
  const g = withFamily(base, element, family)
  expect(speciesOf(g).element).toBe(element)
  expect(speciesOf(g).rarity).toBe(rarity)
  return g
}

describe('shards and release rules', () => {
  it('scales shard yield by rarity and level (+1 per 10 levels) matching the monster element', () => {
    const common = genomeFor('fire', 'common')
    const rare = genomeFor('water', 'rare')
    const epic = genomeFor('electric', 'epic')
    const legendary = genomeFor('wood', 'legendary')

    expect(shardYield({ genome: common, level: 1 })).toEqual({ element: 'fire', count: SHARD_BASE.common })
    expect(shardYield({ genome: common, level: 9 })).toEqual({ element: 'fire', count: 1 })
    expect(shardYield({ genome: common, level: 10 })).toEqual({ element: 'fire', count: 2 })
    expect(shardYield({ genome: common, level: 50 })).toEqual({ element: 'fire', count: 6 })

    expect(shardYield({ genome: rare, level: 5 })).toEqual({ element: 'water', count: 3 })
    expect(shardYield({ genome: rare, level: 25 })).toEqual({ element: 'water', count: 5 })

    expect(shardYield({ genome: epic, level: 19 })).toEqual({ element: 'electric', count: 9 })
    expect(shardYield({ genome: epic, level: 20 })).toEqual({ element: 'electric', count: 10 })

    expect(shardYield({ genome: legendary, level: 1 })).toEqual({ element: 'wood', count: 20 })
    expect(shardYield({ genome: legendary, level: 50 })).toEqual({ element: 'wood', count: 25 })

    expect(isHighRarity(common)).toBe(false)
    expect(isHighRarity(rare)).toBe(false)
    expect(isHighRarity(epic)).toBe(true)
    expect(isHighRarity(legendary)).toBe(true)

    expect(
      totalShards([
        { genome: common, level: 10 },
        { genome: rare, level: 5 },
        { genome: epic, level: 20 },
        { genome: legendary, level: 30 },
      ]),
    ).toEqual({ fire: 2, water: 3, electric: 10, wood: 23 })
  })

  it('identifies release blockers in priority order', () => {
    const base = {
      party: ['p1'],
      presets: [
        { name: 'Team', ids: ['pr1'] },
        { name: '', ids: [] },
        { name: '', ids: [] },
      ],
      monsters: {
        p1: { locked: false },
        pr1: {},
        lk1: { locked: true },
        free: {},
      },
    }
    expect(releaseBlockOf(base, 'lk1')).toBe('monster_locked')
    expect(releaseBlockOf(base, 'p1')).toBe('in_party')
    expect(releaseBlockOf(base, 'pr1')).toBe('in_preset')
    expect(releaseBlockOf(base, 'free')).toBeNull()
    expect(releaseBlockOf(base, 'missing')).toBeNull()

    const single = {
      party: ['only'],
      presets: emptyPresets(),
      monsters: { only: {} },
    }
    expect(releaseBlockOf(single, 'only')).toBe('last_monster')
  })

  it('filters and sorts storage monsters by element, rarity, unlocked state, and level', () => {
    const items = [
      { id: 'a', genome: genomeFor('fire', 'common'), level: 10, caughtAt: 1, locked: true },
      { id: 'b', genome: genomeFor('water', 'epic'), level: 5, caughtAt: 2 },
      { id: 'c', genome: genomeFor('fire', 'legendary'), level: 30, caughtAt: 3 },
      { id: 'd', genome: genomeFor('wood', 'rare'), level: 20, caughtAt: 4 },
    ]

    expect(
      filterAndSortMonsters(items, { element: 'all', rarity: 'all', unlockedOnly: false }, 'level_desc').map((m) => m.id),
    ).toEqual(['c', 'd', 'a', 'b'])

    expect(
      filterAndSortMonsters(items, { element: 'all', rarity: 'all', unlockedOnly: false }, 'level_asc').map((m) => m.id),
    ).toEqual(['b', 'a', 'd', 'c'])

    expect(
      filterAndSortMonsters(items, { element: 'all', rarity: 'all', unlockedOnly: false }, 'rarity_desc').map((m) => m.id),
    ).toEqual(['c', 'b', 'd', 'a'])

    expect(
      filterAndSortMonsters(items, { element: 'all', rarity: 'all', unlockedOnly: false }, 'element').map((m) => m.id),
    ).toEqual(['c', 'a', 'b', 'd'])

    expect(
      filterAndSortMonsters(items, { element: 'fire', rarity: 'all', unlockedOnly: true }, 'level_desc').map((m) => m.id),
    ).toEqual(['c'])

    expect(
      filterAndSortMonsters(items, { element: 'all', rarity: 'epic', unlockedOnly: false }, 'recent').map((m) => m.id),
    ).toEqual(['b'])
  })
})

describe('upgradeSave for storage fields', () => {
  const legacyBase = {
    id: 'a'.repeat(32),
    tokenHash: 'hash',
    name: 'Mei',
    coins: 200,
    items: { potion: 3, capsule: 5 },
    party: ['m1'],
    monsters: {
      m1: { id: 'm1', genome: STARTERS.fire, level: 5, exp: 0, hp: 20, caughtAt: 1 },
    },
    scans: {},
    daily: { day: '2026-01-01', scans: 0, pvp: 0 },
    trainersBeaten: [],
    pvp: { wins: 0, losses: 0 },
    createdAt: 1,
  }

  it('fills missing shards and presets on legacy saves and stays idempotent', () => {
    const snapshot = structuredClone(legacyBase)
    const upgraded = upgradeSave(legacyBase)
    expect(legacyBase).toEqual(snapshot)
    expect(upgraded.shards).toEqual(emptyShards())
    expect(upgraded.presets).toEqual(emptyPresets())
    expect(upgraded.presets).toHaveLength(PRESET_COUNT)
    expect(Object.hasOwn(upgraded.monsters.m1!, 'locked')).toBe(false)
    expect(upgradeSave(upgraded)).toEqual(upgraded)
  })

  it('repairs malformed shards, presets, and monster.locked values', () => {
    const corrupt = {
      ...structuredClone(legacyBase),
      shards: { fire: -5, water: 4.9, electric: 'bad', wood: Number.NaN },
      presets: [
        { name: '  Valid  ', ids: ['m1', 'm1', '', 42, 'm2', 'm3', 'm4'] },
        { name: 'TooLongPresetName12345', ids: 'not-an-array' },
        null,
        { name: 'ExtraSlotIgnored', ids: ['m1'] },
      ],
      monsters: {
        m1: { id: 'm1', genome: STARTERS.fire, level: 5, exp: 0, hp: 20, caughtAt: 1, locked: 'yes' },
        m2: { id: 'm2', genome: STARTERS.water, level: 5, exp: 0, hp: 20, caughtAt: 2, locked: true },
        m3: { id: 'm3', genome: STARTERS.wood, level: 5, exp: 0, hp: 20, caughtAt: 3, locked: false },
      },
    }

    const fixed = upgradeSave(corrupt)
    expect(fixed.shards).toEqual({ fire: 0, water: 4, electric: 0, wood: 0 })
    expect(fixed.presets).toEqual([
      { name: 'Valid', ids: ['m1', 'm2', 'm3'] },
      { name: '', ids: [] },
      { name: '', ids: [] },
    ])
    expect(fixed.monsters.m1!.locked).toBeUndefined()
    expect(Object.hasOwn(fixed.monsters.m1!, 'locked')).toBe(false)
    expect(fixed.monsters.m2!.locked).toBe(true)
    expect(Object.hasOwn(fixed.monsters.m3!, 'locked')).toBe(false)
    expect(upgradeSave(fixed)).toEqual(fixed)
  })
})
