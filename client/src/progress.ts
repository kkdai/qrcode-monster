import { MARK_REGIONS, type RegionId } from '@qrm/shared'
import { MAPS, type MapId } from './art/map.ts'

const WORLD_KEY = 'qrm.world'

export interface WorldProgress {
  visited: MapId[]
  marketPuzzle: boolean
  /** Two-bit mask (bit 0 = lever A, bit 1 = lever B) controlling harbor tide gates. */
  harborTide: number
  storiesSeen: string[]
  marksShown: RegionId[]
}

const DEFAULT_WORLD = (): WorldProgress => ({
  visited: ['town'],
  marketPuzzle: false,
  harborTide: 0,
  storiesSeen: [],
  marksShown: [],
})

function loadAll(): Record<string, Partial<WorldProgress>> {
  try {
    const raw = JSON.parse(localStorage.getItem(WORLD_KEY) ?? '{}') as unknown
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, Partial<WorldProgress>>
  } catch {
    // Ignore corrupt local state.
  }
  return {}
}

export function loadWorld(playerId: string | undefined): WorldProgress {
  if (!playerId) return DEFAULT_WORLD()
  const saved = loadAll()[playerId]
  if (!saved) return DEFAULT_WORLD()
  return {
    visited: Array.isArray(saved.visited) ? saved.visited.filter((id): id is MapId => Object.hasOwn(MAPS, id)) : ['town'],
    marketPuzzle: Boolean(saved.marketPuzzle),
    harborTide: typeof saved.harborTide === 'number' ? saved.harborTide & 3 : 0,
    storiesSeen: Array.isArray(saved.storiesSeen) ? saved.storiesSeen.filter((s): s is string => typeof s === 'string') : [],
    marksShown: Array.isArray(saved.marksShown) ? saved.marksShown.filter((id): id is RegionId => MARK_REGIONS.includes(id)) : [],
  }
}

export function saveWorld(playerId: string | undefined, progress: WorldProgress) {
  if (!playerId) return
  const all = loadAll()
  all[playerId] = progress
  localStorage.setItem(WORLD_KEY, JSON.stringify(all))
}

export function updateWorld(playerId: string | undefined, mutate: (progress: WorldProgress) => void): WorldProgress {
  const progress = loadWorld(playerId)
  mutate(progress)
  saveWorld(playerId, progress)
  return progress
}
