import { createRng } from './rng.ts'
import { applyFestivalProgress, type FestivalSave } from './festival.ts'

export type QuestKind = 'scan' | 'catch' | 'win' | 'trainer' | 'levelUp' | 'superHit'

export interface QuestDef {
  kind: QuestKind
  target: number
}

export const QUEST_DEFS: readonly QuestDef[] = [
  { kind: 'scan', target: 2 },
  { kind: 'catch', target: 1 },
  { kind: 'win', target: 3 },
  { kind: 'trainer', target: 1 },
  { kind: 'levelUp', target: 1 },
  { kind: 'superHit', target: 5 },
] as const

export const QUEST_COUNT = 3
export const QUEST_COINS = 60
export const QUEST_ALL_COINS = 150
export const QUEST_ALL_CAPSULES = 2

export interface QuestsSave {
  day: string
  progress: number[]
}

export interface QuestDelta {
  scan?: number
  catch?: number
  win?: number
  trainer?: number
  levelUp?: number
  superHit?: number
}

export interface QuestReward {
  completed: QuestKind[]
  allDone: boolean
  coins: number
  capsules: number
}

export interface QuestStatus {
  kind: QuestKind
  target: number
  progress: number
  done: boolean
}

function hashSeed(text: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** Three distinct daily quests deterministically chosen from player id and Asia/Taipei date. */
export function dailyQuests(playerId: string, day: string): QuestDef[] {
  const pool = [...QUEST_DEFS]
  const rng = createRng(hashSeed(`${playerId}:${day}`))
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
  }
  return pool.slice(0, QUEST_COUNT)
}

export function questStatuses(player: { id: string; quests: QuestsSave }, day: string): QuestStatus[] {
  const defs = dailyQuests(player.id, day)
  const active = player.quests.day === day
  return defs.map((def, index) => {
    const raw = active ? (player.quests.progress[index] ?? 0) : 0
    const progress = Math.min(def.target, Math.max(0, raw))
    return { kind: def.kind, target: def.target, progress, done: progress >= def.target }
  })
}

/** Advances today's quests on the player draft and automatically pays any newly completed rewards. */
export function applyQuestProgress(
  player: { id: string; coins: number; items: { capsule: number }; quests: QuestsSave; festival?: FestivalSave },
  delta: QuestDelta,
  day: string,
): QuestReward | null {
  applyFestivalProgress(player, delta, day)
  if (player.quests.day !== day) {
    player.quests = { day, progress: Array.from({ length: QUEST_COUNT }, () => 0) }
  }
  const defs = dailyQuests(player.id, day)
  const wasAllDone = defs.every((def, index) => (player.quests.progress[index] ?? 0) >= def.target)
  const completed: QuestKind[] = []
  let coins = 0
  let capsules = 0

  defs.forEach((def, index) => {
    const before = player.quests.progress[index] ?? 0
    const added = delta[def.kind] ?? 0
    const after = Math.min(def.target, before + added)
    player.quests.progress[index] = after
    if (before < def.target && after >= def.target) {
      completed.push(def.kind)
      coins += QUEST_COINS
    }
  })

  const isAllDone = defs.every((def, index) => (player.quests.progress[index] ?? 0) >= def.target)
  const allDone = !wasAllDone && isAllDone
  if (allDone) {
    coins += QUEST_ALL_COINS
    capsules += QUEST_ALL_CAPSULES
  }

  if (completed.length === 0 && !allDone) return null
  player.coins += coins
  player.items.capsule += capsules
  return { completed, allDone, coins, capsules }
}
