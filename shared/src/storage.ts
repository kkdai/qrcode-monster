import type { Genome } from './genome.ts'
import { speciesOf, type Element, type Rarity } from './species.ts'

export const MAX_BATCH_RELEASE = 20
export const PRESET_COUNT = 3

export type Shards = Record<Element, number>

export interface PartyPreset {
  name: string
  ids: string[]
}

export function emptyShards(): Shards {
  return { fire: 0, water: 0, electric: 0, wood: 0 }
}

export function emptyPresets(): PartyPreset[] {
  return Array.from({ length: PRESET_COUNT }, () => ({ name: '', ids: [] }))
}

export const SHARD_BASE: Record<Rarity, number> = {
  common: 1,
  rare: 3,
  epic: 8,
  legendary: 20,
}

/** Pixel shards granted when releasing a monster: rarity base plus 1 per 10 levels. */
export function shardYield(monster: { genome: Genome; level: number }): { element: Element; count: number } {
  const { element, rarity } = speciesOf(monster.genome)
  const levelBonus = Math.floor(Math.max(0, monster.level) / 10)
  return { element, count: SHARD_BASE[rarity] + levelBonus }
}

export function totalShards(monsters: ReadonlyArray<{ genome: Genome; level: number }>): Shards {
  const sum = emptyShards()
  for (const monster of monsters) {
    const { element, count } = shardYield(monster)
    sum[element] += count
  }
  return sum
}

/** Epic and legendary monsters require a second confirmation before release. */
export function isHighRarity(genome: Genome): boolean {
  const { rarity } = speciesOf(genome)
  return rarity === 'epic' || rarity === 'legendary'
}

export type ReleaseBlock = 'monster_locked' | 'in_party' | 'is_buddy' | 'in_preset' | 'last_monster'

/** Returns why a monster cannot be released, or null when release is permitted. */
export function releaseBlockOf(
  player: {
    party: readonly string[]
    buddy?: string | null
    monsters: Record<string, { locked?: boolean }>
    presets: ReadonlyArray<PartyPreset>
  },
  id: string,
): ReleaseBlock | null {
  const monster = Object.hasOwn(player.monsters, id) ? player.monsters[id] : undefined
  if (!monster) return null
  if (monster.locked === true) return 'monster_locked'
  if (Object.keys(player.monsters).length <= 1) return 'last_monster'
  if (player.party.includes(id)) return 'in_party'
  if (player.buddy === id) return 'is_buddy'
  if (player.presets.some((preset) => preset.ids.includes(id))) return 'in_preset'
  return null
}

/** 0-based indices of saved presets that include `id`. */
export function presetSlotsContaining(presets: ReadonlyArray<PartyPreset>, id: string): number[] {
  const slots: number[] = []
  presets.forEach((preset, index) => {
    if (preset.ids.includes(id)) slots.push(index)
  })
  return slots
}

export type StorageSort = 'level_desc' | 'level_asc' | 'rarity_desc' | 'element' | 'recent'

export interface StorageFilter {
  element: Element | 'all'
  rarity: Rarity | 'all'
  unlockedOnly: boolean
}

const RARITY_RANK: Record<Rarity, number> = {
  common: 0,
  rare: 1,
  epic: 2,
  legendary: 3,
}

const ELEMENT_RANK: Record<Element, number> = {
  fire: 0,
  water: 1,
  electric: 2,
  wood: 3,
}

export function filterAndSortMonsters<
  T extends { id: string; genome: Genome; level: number; caughtAt: number; locked?: boolean },
>(monsters: readonly T[], filter: StorageFilter, sort: StorageSort): T[] {
  const matched = monsters.filter((monster) => {
    if (filter.unlockedOnly && monster.locked === true) return false
    const species = speciesOf(monster.genome)
    if (filter.element !== 'all' && species.element !== filter.element) return false
    if (filter.rarity !== 'all' && species.rarity !== filter.rarity) return false
    return true
  })

  return matched.sort((a, b) => {
    const sa = speciesOf(a.genome)
    const sb = speciesOf(b.genome)
    switch (sort) {
      case 'level_desc':
        return b.level - a.level || RARITY_RANK[sb.rarity] - RARITY_RANK[sa.rarity] || b.caughtAt - a.caughtAt || a.id.localeCompare(b.id)
      case 'level_asc':
        return a.level - b.level || RARITY_RANK[sa.rarity] - RARITY_RANK[sb.rarity] || a.caughtAt - b.caughtAt || a.id.localeCompare(b.id)
      case 'rarity_desc':
        return RARITY_RANK[sb.rarity] - RARITY_RANK[sa.rarity] || b.level - a.level || b.caughtAt - a.caughtAt || a.id.localeCompare(b.id)
      case 'element':
        return ELEMENT_RANK[sa.element] - ELEMENT_RANK[sb.element] || RARITY_RANK[sb.rarity] - RARITY_RANK[sa.rarity] || b.level - a.level || a.id.localeCompare(b.id)
      case 'recent':
        return b.caughtAt - a.caughtAt || b.level - a.level || a.id.localeCompare(b.id)
    }
  })
}
