import { MARK_REGIONS, type HeartLevel, type RegionId } from '@qrm/shared'
import { MAPS, VINE_ARRANGEMENTS, type MapId, type Mechanisms } from './art/map.ts'

const WORLD_KEY = 'qrm.world'

export interface WorldProgress extends Mechanisms {
  visited: MapId[]
  storiesSeen: string[]
  marksShown: RegionId[]
  /** Highest heart level whose unlock celebration has already been shown per monster (absent = 1). */
  heartsSeen: Record<string, HeartLevel>
}

const DEFAULT_WORLD = (): WorldProgress => ({
  visited: ['town'],
  marketPuzzle: false,
  harborTide: 0,
  arcadeSwitches: 0,
  mountainVines: 0,
  storiesSeen: [],
  marksShown: [],
  heartsSeen: {},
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
    arcadeSwitches: typeof saved.arcadeSwitches === 'number' ? saved.arcadeSwitches & 7 : 0,
    mountainVines: Number.isInteger(saved.mountainVines) ? Math.abs(saved.mountainVines!) % VINE_ARRANGEMENTS : 0,
    storiesSeen: Array.isArray(saved.storiesSeen) ? saved.storiesSeen.filter((s): s is string => typeof s === 'string') : [],
    marksShown: Array.isArray(saved.marksShown) ? saved.marksShown.filter((id): id is RegionId => MARK_REGIONS.includes(id)) : [],
    heartsSeen: parseHeartsSeen(saved.heartsSeen),
  }
}

function parseHeartsSeen(raw: unknown): Record<string, HeartLevel> {
  const out: Record<string, HeartLevel> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [id, level] of Object.entries(raw as Record<string, unknown>)) {
    if (level === 1 || level === 2 || level === 3 || level === 4 || level === 5) out[id] = level
  }
  return out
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
