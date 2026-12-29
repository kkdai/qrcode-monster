import { EVENT_ID_PATTERN, pruneEvents, type EventProgress } from './event.ts'
import { MAX_ROUTE_STOPS, MAX_ROUTE_TITLES, pruneRoutes, type RouteProgress, type RouteTitle } from './route.ts'
import type { FestivalSave } from './festival.ts'
import {
  MAX_BLOCKED_PLAYERS,
  emptyCardSave,
  isCardId,
  type PlayerCardSave,
  type PublicCardState,
} from './card.ts'
import {
  MAX_FRIENDS,
  MAX_PENDING_FRIENDS,
  emptyFriendsSave,
  isFriendHandle,
  type FriendRelationSave,
  type PlayerFriendsSave,
  type PublicFriendsState,
} from './friends.ts'
import type { Localized } from './family.ts'
import {
  emptyRaidSave,
  type PlayerRaidSave,
  type PublicRaidState,
  type RaidTitleId,
} from './raid.ts'
import {
  SEASON_BASE_RATING,
  SEASON_MIN_RATING,
  SEASON_RECENT_LIMIT,
  emptySeasonSave,
  isCardFrame,
  isSeasonTier,
  type CardFrameId,
  type PlayerSeasonSave,
  type PublicSeasonState,
  type SeasonRewardSnapshot,
} from './season.ts'
import { GEAR_IDS, type GearId } from './gear.ts'
import {
  normalizeBond,
  normalizeMemories,
  normalizeOrigin,
  type Memory,
  type MonsterBond,
} from './bond.ts'
import { isMonsterGenome, type Genome } from './genome.ts'
import { isLoadout, type MoveId } from './moves.ts'
import { QUEST_COUNT, type QuestsSave } from './quests.ts'
import { TOWER_FLOORS, marksOf } from './regions.ts'
import { familyKeyOf, isEventFamily, stageOf, type Element, type FamilyKey, type Stage } from './species.ts'
import { PRESET_COUNT, type PartyPreset, type Shards } from './storage.ts'

// Present in every supported runtime, but not part of the ES lib this package compiles against.
declare function structuredClone<T>(value: T): T

export const MAX_MONSTERS = 120
export const MAX_PARTY = 3
export const DAILY_NEW_SCANS = 30
export const DAILY_PVP_REWARDS = 10
export const PVP_LEVEL = 25
/** After this many battles on the same scanned QR with at least one thrown capsule and no capture, the next capsule cannot fail. */
export const SCAN_SURE_AFTER = 3
/** Players who have not caught a monster yet skip scan cooldown while their highest party monster is below this level. */
export const FIRST_CATCH_MAX_LEVEL = 10
export const ITEM_PRICES = {
  potion: 50,
  potionBig: 150,
  tonic: 60,
  pebble: 20,
  cookie: 120,
  capsule: 80,
  capsulePlus: 220,
} as const
export type ItemId = keyof typeof ITEM_PRICES
export const ITEM_IDS = ['potion', 'potionBig', 'tonic', 'pebble', 'cookie', 'capsule', 'capsulePlus'] as const satisfies readonly ItemId[]

export function emptyItems(): Record<ItemId, number> {
  return { potion: 0, potionBig: 0, tonic: 0, pebble: 0, cookie: 0, capsule: 0, capsulePlus: 0 }
}

/** Big potion and enhanced seal frame unlock in the shop after earning the first region mark. */
export function itemUnlocked(player: Pick<PlayerSave, 'trainersBeaten'>, item: ItemId): boolean {
  if (item === 'potionBig' || item === 'capsulePlus') return marksOf(player).length >= 1
  return true
}

export interface DexMilestone {
  count: number
  coins: number
  capsules: number
  title: Localized
}

export const DEX_MILESTONES: readonly DexMilestone[] = [
  { count: 8, coins: 200, capsules: 2, title: { 'zh-TW': '見習收藏家', en: 'Novice Collector', ja: 'みならいコレクター' } },
  { count: 16, coins: 400, capsules: 4, title: { 'zh-TW': '街角觀察員', en: 'Street Scout', ja: 'まちかど観察員' } },
  { count: 32, coins: 800, capsules: 6, title: { 'zh-TW': '城市圖鑑師', en: 'City Archivist', ja: 'シティずかん師' } },
  { count: 48, coins: 1200, capsules: 8, title: { 'zh-TW': '定位大師', en: 'Finder Master', ja: 'ファインダー達人' } },
  { count: 64, coins: 2000, capsules: 10, title: { 'zh-TW': '全碼博士', en: 'Code Professor', ja: 'ぜんコードはかせ' } },
] as const

export interface MonsterSave {
  id: string
  genome: Genome
  level: number
  exp: number
  hp: number
  nickname?: string
  locked?: boolean
  caughtAt: number
  gear?: GearId
  /** Chosen loadout. Absent means the four moves learned by level 14. */
  moves?: MoveId[]
  /** Private note about where the player met this monster (1..20 code points). Never exposed to others. */
  origin?: string
  bond?: MonsterBond
  memories?: Memory[]
}

export interface PlayerSave {
  id: string
  tokenHash: string
  backupHash?: string
  name: string
  coins: number
  items: Record<ItemId, number>
  shards: Shards
  /** Crafted gear not worn by any monster. */
  gear: Partial<Record<GearId, number>>
  party: string[]
  /** Walking companion monster ID in town, or null when resting. */
  buddy: string | null
  presets: PartyPreset[]
  monsters: Record<string, MonsterSave>
  scans: Record<Genome, { caught: boolean; lastDay: string; misses?: number }>
  families: Record<FamilyKey, Stage>
  dexClaimed: number
  quests: QuestsSave
  daily: { day: string; scans: number; pvp: number }
  /** Last Asia/Taipei calendar day with recorded activity. Internal only. */
  lastSeenDay: string
  trainersBeaten: string[]
  /** Signal Tower floors cleared in the current gauntlet run (0 to 4). */
  towerFloor: number
  card: PlayerCardSave
  friends: PlayerFriendsSave
  raid: PlayerRaidSave
  /** Progress in events still running, keyed by eventId. Internal only. */
  events: Record<string, EventProgress>
  /** The ranked battle season. */
  season: PlayerSeasonSave
  /** The running festival's quests; unrelated to the battle season. */
  festival: FestivalSave
  /** Stamp routes in progress, keyed by routeId. */
  routes: Record<string, RouteProgress>
  titles: RouteTitle[]
  pvp: { wins: number; losses: number }
  createdAt: number
}

export type PublicPlayer = Omit<PlayerSave, 'tokenHash' | 'backupHash' | 'lastSeenDay' | 'card' | 'friends' | 'raid' | 'events' | 'season'> & {
  hasBackup: boolean
  card: PublicCardState
  friends: PublicFriendsState
  raid: PublicRaidState
  season: PublicSeasonState
}

/** Derived from existing save fields: true once the player has ever caught a monster beyond the starter. */
export function hasCaught(player: Pick<PlayerSave, 'monsters' | 'families' | 'scans'>): boolean {
  return (
    Object.keys(player.monsters).length > 1 ||
    Object.keys(player.families).length > 1 ||
    Object.values(player.scans).some((scan) => scan.caught)
  )
}

/** Records a family and its highest stage reached so far. */
export function recordFamily(player: Pick<PlayerSave, 'families'>, genome: Genome, stage: Stage) {
  const key = familyKeyOf(genome)
  const current = player.families[key]
  if (!current || stage > current) player.families[key] = stage
}

/** How many families count towards the base dex and, separately, the event dex. */
export function dexCounts(families: PlayerSave['families']): { base: number; event: number } {
  const keys = Object.keys(families) as FamilyKey[]
  const event = keys.filter(isEventFamily).length
  return { base: keys.length - event, event }
}

/** Highest unlocked dex title derived from collected family count, or null below the first milestone. */
export function dexTitleOf(familyCount: number): Localized | null {
  let title: Localized | null = null
  for (const milestone of DEX_MILESTONES) {
    if (familyCount >= milestone.count) title = milestone.title
  }
  return title
}

/** Number of milestones reached that have not yet been claimed. */
export function dexClaimableCount(familyCount: number, claimed: number): number {
  const eligible = DEX_MILESTONES.filter((milestone) => familyCount >= milestone.count).length
  return Math.max(0, eligible - claimed)
}

/**
 * Pure, idempotent save upgrade. Both FileStore and FirestoreStore pass every loaded record through
 * this single function so old saves missing newer fields work seamlessly.
 */
export function upgradeSave(raw: unknown): PlayerSave {
  const copy = structuredClone(raw) as Partial<PlayerSave> & Record<string, unknown>
  const families: Record<FamilyKey, Stage> = {}
  if (copy.families && typeof copy.families === 'object' && !Array.isArray(copy.families)) {
    for (const [key, stage] of Object.entries(copy.families)) {
      if (stage === 1 || stage === 2 || stage === 3) families[key as FamilyKey] = stage
    }
  }
  for (const monster of Object.values(copy.monsters ?? {})) {
    if (monster && typeof monster.genome === 'string' && typeof monster.level === 'number') {
      recordFamily({ families }, monster.genome, stageOf(monster.level))
    }
  }
  for (const [genome, scan] of Object.entries(copy.scans ?? {})) {
    if (scan?.caught) recordFamily({ families }, genome, 1)
  }

  const dexClaimed =
    typeof copy.dexClaimed === 'number' && Number.isInteger(copy.dexClaimed) && copy.dexClaimed >= 0
      ? copy.dexClaimed
      : 0

  const rawQuests = copy.quests as Partial<QuestsSave> | undefined
  const quests: QuestsSave = {
    day: typeof rawQuests?.day === 'string' ? rawQuests.day : (typeof copy.daily?.day === 'string' ? copy.daily.day : ''),
    progress: Array.from({ length: QUEST_COUNT }, (_, index) => {
      const value = Array.isArray(rawQuests?.progress) ? rawQuests.progress[index] : 0
      return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0
    }),
  }

  const lastSeenDay = typeof copy.lastSeenDay === 'string' ? copy.lastSeenDay : ''
  const towerFloor =
    typeof copy.towerFloor === 'number' &&
    Number.isInteger(copy.towerFloor) &&
    copy.towerFloor >= 0 &&
    copy.towerFloor < TOWER_FLOORS.length
      ? copy.towerFloor
      : 0
  const rawItems = (copy.items ?? {}) as Partial<Record<ItemId, unknown>>
  const nonNegInt = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0
  const items: Record<ItemId, number> = {
    potion: nonNegInt(rawItems.potion),
    potionBig: nonNegInt(rawItems.potionBig),
    tonic: nonNegInt(rawItems.tonic),
    // Existing saves that predate pebbles receive 5 once; present values (including 0) are preserved.
    pebble: rawItems.pebble === undefined ? 5 : nonNegInt(rawItems.pebble),
    cookie: nonNegInt(rawItems.cookie),
    capsule: nonNegInt(rawItems.capsule),
    capsulePlus: nonNegInt(rawItems.capsulePlus),
  }

  if (copy.scans && typeof copy.scans === 'object' && !Array.isArray(copy.scans)) {
    for (const scan of Object.values(copy.scans)) {
      if (!scan || typeof scan !== 'object') continue
      const record = scan as unknown as Record<string, unknown>
      if (record.misses === undefined) continue
      const misses = nonNegInt(record.misses)
      if (misses > 0) record.misses = misses
      else delete record.misses
    }
  }

  const rawShards = (copy.shards ?? {}) as Partial<Record<Element, unknown>>
  const shards: Shards = {
    fire: nonNegInt(rawShards.fire),
    water: nonNegInt(rawShards.water),
    electric: nonNegInt(rawShards.electric),
    wood: nonNegInt(rawShards.wood),
  }

  const rawGear = (copy.gear ?? {}) as Partial<Record<GearId, unknown>>
  const gear: Partial<Record<GearId, number>> = {}
  for (const id of GEAR_IDS) {
    const count = nonNegInt(rawGear[id])
    if (count > 0) gear[id] = count
  }

  const rawPresets: unknown[] = Array.isArray(copy.presets) ? copy.presets : []
  const presets: PartyPreset[] = Array.from({ length: PRESET_COUNT }, (_, index) => {
    const entry = rawPresets[index]
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return { name: '', ids: [] }
    const record = entry as Record<string, unknown>
    const rawName = typeof record.name === 'string' ? record.name.trim() : ''
    const name = [...rawName].length <= 12 && !/\p{C}/u.test(rawName) ? rawName : ''
    const seen = new Set<string>()
    const ids: string[] = []
    if (Array.isArray(record.ids)) {
      for (const item of record.ids) {
        if (typeof item === 'string' && item.length > 0 && item.length <= 64 && !seen.has(item)) {
          seen.add(item)
          ids.push(item)
          if (ids.length >= MAX_PARTY) break
        }
      }
    }
    return { name, ids }
  })

  if (copy.monsters && typeof copy.monsters === 'object' && !Array.isArray(copy.monsters)) {
    for (const monster of Object.values(copy.monsters)) {
      if (!monster || typeof monster !== 'object') continue
      const record = monster as unknown as Record<string, unknown>
      if (record.locked !== true) delete record.locked
      if (!GEAR_IDS.includes(record.gear as GearId)) delete record.gear
      const { genome, level, moves } = record
      const usable =
        isMonsterGenome(genome) && typeof level === 'number' && Array.isArray(moves) && isLoadout(genome, level, moves as MoveId[])
      if (!usable) delete record.moves
      const origin = normalizeOrigin(record.origin)
      if (origin !== undefined) record.origin = origin
      else delete record.origin
      const bond = normalizeBond(record.bond)
      if (bond !== undefined) record.bond = bond
      else delete record.bond
      const memories = normalizeMemories(record.memories)
      if (memories !== undefined) record.memories = memories
      else delete record.memories
    }
  }

  const monsterMap =
    copy.monsters && typeof copy.monsters === 'object' && !Array.isArray(copy.monsters)
      ? (copy.monsters as Record<string, unknown>)
      : {}
  const hasMonster = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && Object.hasOwn(monsterMap, id)
  const firstParty = Array.isArray(copy.party) && hasMonster(copy.party[0]) ? copy.party[0] : null
  const buddy: string | null =
    copy.buddy === null ? null : hasMonster(copy.buddy) ? copy.buddy : firstParty

  const normalizePairMap = (rawMap: unknown): Record<string, number> => {
    const out: Record<string, number> = {}
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return out
    for (const [key, value] of Object.entries(rawMap as Record<string, unknown>)) {
      if (/^[0-9a-f]{32}$/.test(key)) {
        const count = nonNegInt(value)
        if (count > 0) out[key] = count
      }
    }
    return out
  }

  const rawCard =
    copy.card && typeof copy.card === 'object' && !Array.isArray(copy.card)
      ? (copy.card as unknown as Record<string, unknown>)
      : {}
  const rawDef =
    rawCard.defense && typeof rawCard.defense === 'object' && !Array.isArray(rawCard.defense)
      ? (rawCard.defense as Record<string, unknown>)
      : {}
  const rawAtk =
    rawCard.attack && typeof rawCard.attack === 'object' && !Array.isArray(rawCard.attack)
      ? (rawCard.attack as Record<string, unknown>)
      : {}
  const blockedSeen = new Set<string>()
  const blocked: string[] = []
  if (Array.isArray(rawCard.blocked)) {
    for (const item of rawCard.blocked) {
      if (typeof item === 'string' && /^[0-9a-f]{32}$/.test(item) && !blockedSeen.has(item)) {
        blockedSeen.add(item)
        blocked.push(item)
        if (blocked.length >= MAX_BLOCKED_PLAYERS) break
      }
    }
  }
  const card: PlayerCardSave = {
    ...emptyCardSave(),
    id: isCardId(rawCard.id) ? rawCard.id : null,
    paused: rawCard.paused === true,
    blocked,
    defense: {
      day: typeof rawDef.day === 'string' ? rawDef.day : '',
      challenges: nonNegInt(rawDef.challenges),
      holds: nonNegInt(rawDef.holds),
      coins: nonNegInt(rawDef.coins),
      byAttacker: normalizePairMap(rawDef.byAttacker),
      unseenChallenges: nonNegInt(rawDef.unseenChallenges),
      unseenHolds: nonNegInt(rawDef.unseenHolds),
      unseenCoins: nonNegInt(rawDef.unseenCoins),
    },
    attack: {
      day: typeof rawAtk.day === 'string' ? rawAtk.day : '',
      rewards: nonNegInt(rawAtk.rewards),
      byDefender: normalizePairMap(rawAtk.byDefender),
    },
  }

  const events: Record<string, EventProgress> = {}
  if (copy.events && typeof copy.events === 'object' && !Array.isArray(copy.events)) {
    for (const [id, value] of Object.entries(copy.events as Record<string, unknown>)) {
      if (!EVENT_ID_PATTERN.test(id) || !value || typeof value !== 'object') continue
      const record = value as Record<string, unknown>
      events[id] = { captures: nonNegInt(record.captures), misses: nonNegInt(record.misses), endsAt: nonNegInt(record.endsAt) }
    }
    pruneEvents(events, 0)
  }

  const rawFestival = (copy.festival ?? {}) as unknown as Partial<Record<string, unknown>>
  const festival: FestivalSave = {
    key: typeof rawFestival.key === 'string' ? rawFestival.key : '',
    progress: [0, 1, 2].map((index) => nonNegInt(Array.isArray(rawFestival.progress) ? rawFestival.progress[index] : 0)),
    misses: nonNegInt(rawFestival.misses),
    claimed: rawFestival.claimed === true,
  }

  const routes: Record<string, RouteProgress> = {}
  if (copy.routes && typeof copy.routes === 'object' && !Array.isArray(copy.routes)) {
    for (const [id, value] of Object.entries(copy.routes as Record<string, unknown>)) {
      if (!EVENT_ID_PATTERN.test(id) || !value || typeof value !== 'object') continue
      const record = value as Record<string, unknown>
      const stamps = Array.isArray(record.stamps) ? record.stamps : []
      routes[id] = {
        stamps: [...new Set(stamps.filter((stamp): stamp is string => typeof stamp === 'string' && EVENT_ID_PATTERN.test(stamp)))].slice(0, MAX_ROUTE_STOPS),
        endsAt: nonNegInt(record.endsAt),
        completed: record.completed === true,
        misses: nonNegInt(record.misses),
        claimed: record.claimed === true,
      }
    }
    pruneRoutes(routes, 0)
  }
  const titles = (Array.isArray(copy.titles) ? copy.titles : [])
    .filter((entry) => entry && typeof entry.routeId === 'string' && entry.title)
    .slice(-MAX_ROUTE_TITLES)

  const rawFriends =
    copy.friends && typeof copy.friends === 'object' && !Array.isArray(copy.friends)
      ? (copy.friends as unknown as Record<string, unknown>)
      : {}
  const friendSeen = new Set<string>()
  const handleSeen = new Set<string>()
  const friendList: FriendRelationSave[] = []
  let friendCount = 0
  let pendingCount = 0
  if (Array.isArray(rawFriends.list)) {
    for (const item of rawFriends.list) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue
      const record = item as Record<string, unknown>
      const handle = isFriendHandle(record.handle) ? record.handle : null
      const playerId = typeof record.playerId === 'string' && /^[0-9a-f]{32}$/.test(record.playerId) ? record.playerId : null
      const status = record.status === 'friend' || record.status === 'pending' ? record.status : null
      if (!handle || !playerId || !status) continue
      if (friendSeen.has(playerId) || handleSeen.has(handle)) continue
      if (status === 'friend' && friendCount >= MAX_FRIENDS) continue
      if (status === 'pending' && pendingCount >= MAX_PENDING_FRIENDS) continue
      friendSeen.add(playerId)
      handleSeen.add(handle)
      if (status === 'friend') friendCount += 1
      else pendingCount += 1
      friendList.push({
        handle,
        playerId,
        status,
        addedAt: nonNegInt(record.addedAt),
      })
    }
  }
  const friends: PlayerFriendsSave = {
    ...emptyFriendsSave(),
    acceptInvites: rawFriends.acceptInvites !== false,
    list: friendList,
  }

  const rawRaid =
    copy.raid && typeof copy.raid === 'object' && !Array.isArray(copy.raid)
      ? (copy.raid as unknown as Record<string, unknown>)
      : {}
  const lastTitle: RaidTitleId | null =
    rawRaid.lastTitle === 'ally' || rawRaid.lastTitle === 'striker' || rawRaid.lastTitle === 'vanguard'
      ? rawRaid.lastTitle
      : null
  const lastBattleId =
    typeof rawRaid.lastBattleId === 'string' && rawRaid.lastBattleId.length <= 64 ? rawRaid.lastBattleId : ''
  const rawUnclaimed =
    rawRaid.unclaimed && typeof rawRaid.unclaimed === 'object' && !Array.isArray(rawRaid.unclaimed)
      ? (rawRaid.unclaimed as Record<string, unknown>)
      : null
  const unclaimed =
    rawUnclaimed &&
    typeof rawUnclaimed.weekId === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(rawUnclaimed.weekId) &&
    nonNegInt(rawUnclaimed.damage) > 0
      ? { weekId: rawUnclaimed.weekId, damage: nonNegInt(rawUnclaimed.damage) }
      : null
  const raid: PlayerRaidSave = {
    ...emptyRaidSave(),
    weekId: typeof rawRaid.weekId === 'string' ? rawRaid.weekId : '',
    damage: nonNegInt(rawRaid.damage),
    day: typeof rawRaid.day === 'string' ? rawRaid.day : '',
    attempts: nonNegInt(rawRaid.attempts),
    lastBattleId,
    claimedWeekId: typeof rawRaid.claimedWeekId === 'string' ? rawRaid.claimedWeekId : '',
    lastTitle,
    unclaimed,
  }

  const rawSeason =
    copy.season && typeof copy.season === 'object' && !Array.isArray(copy.season)
      ? (copy.season as unknown as Record<string, unknown>)
      : {}
  const seasonRating = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(SEASON_MIN_RATING, Math.floor(v)) : SEASON_BASE_RATING
  const recentBattles: string[] = []
  const seenRecent = new Set<string>()
  if (Array.isArray(rawSeason.recentBattles)) {
    for (const item of rawSeason.recentBattles) {
      if (typeof item === 'string' && item.length > 0 && item.length <= 64 && !seenRecent.has(item)) {
        seenRecent.add(item)
        recentBattles.push(item)
        if (recentBattles.length >= SEASON_RECENT_LIMIT) break
      }
    }
  }
  const owed: PlayerSeasonSave['owed'] = []
  for (const item of Array.isArray(rawSeason.owed) ? rawSeason.owed : []) {
    const plan = (item as PlayerSeasonSave['owed'][number] | null)?.plan
    if (plan && typeof plan.battleId === 'string' && plan.players?.length === 2 && plan.deltas?.length === 2) {
      owed.push(item as PlayerSeasonSave['owed'][number])
    }
  }
  const rawPending =
    rawSeason.pendingReward && typeof rawSeason.pendingReward === 'object' && !Array.isArray(rawSeason.pendingReward)
      ? (rawSeason.pendingReward as Record<string, unknown>)
      : null
  const pendingReward: SeasonRewardSnapshot | null =
    rawPending &&
    typeof rawPending.seasonId === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(rawPending.seasonId) &&
    isSeasonTier(rawPending.tier)
      ? {
          seasonId: rawPending.seasonId,
          tier: rawPending.tier,
          rating: seasonRating(rawPending.rating),
          wins: nonNegInt(rawPending.wins),
          losses: nonNegInt(rawPending.losses),
          draws: nonNegInt(rawPending.draws),
        }
      : null
  const unlockedSet = new Set<CardFrameId>(['default'])
  if (Array.isArray(rawSeason.unlockedFrames)) {
    for (const item of rawSeason.unlockedFrames) {
      if (isCardFrame(item)) unlockedSet.add(item)
    }
  }
  const frame: CardFrameId = isCardFrame(rawSeason.frame) && unlockedSet.has(rawSeason.frame) ? rawSeason.frame : 'default'
  const rating = seasonRating(rawSeason.rating)
  const season: PlayerSeasonSave = {
    ...emptySeasonSave(),
    seasonId: typeof rawSeason.seasonId === 'string' ? rawSeason.seasonId : '',
    rating,
    peakRating: Math.max(rating, seasonRating(rawSeason.peakRating)),
    wins: nonNegInt(rawSeason.wins),
    losses: nonNegInt(rawSeason.losses),
    draws: nonNegInt(rawSeason.draws),
    pairDay: typeof rawSeason.pairDay === 'string' ? rawSeason.pairDay : '',
    pairCounts: normalizePairMap(rawSeason.pairCounts),
    recentBattles,
    owed,
    claimedSeasonId: typeof rawSeason.claimedSeasonId === 'string' ? rawSeason.claimedSeasonId : '',
    pendingReward,
    title: isSeasonTier(rawSeason.title) ? rawSeason.title : null,
    frame,
    unlockedFrames: [...unlockedSet],
  }

  return {
    ...(copy as PlayerSave),
    buddy,
    items,
    shards,
    gear,
    presets,
    families,
    dexClaimed,
    quests,
    lastSeenDay,
    towerFloor,
    card,
    friends,
    raid,
    events,
    season,
    festival,
    routes,
    titles,
  }
}

export const STARTERS = {
  fire: '0000000f0f0f0f000001a3c5e7092b4d6f8192a3b4c5d6e7f8091a2b3c4d5e6f',
  water: '0100000f0f0f0f000101b4d6f8192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b',
  wood: '0300000f0f0f0f000001c5e7092b4d6f8192a3b4c5d6e7f8091a2b3c4d5e6f70',
} as const satisfies Record<string, Genome>
export type StarterId = keyof typeof STARTERS
export const STARTER_LEVEL = 5

export const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000

/** Calendar date in Asia/Taipei (UTC+8, no daylight saving). */
export function dayOf(timestamp: number): string {
  return new Date(timestamp + TAIPEI_OFFSET_MS).toISOString().slice(0, 10)
}
