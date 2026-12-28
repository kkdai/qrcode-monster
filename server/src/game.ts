import {
  DAILY_PVP_REWARDS,
  DEX_MILESTONES,
  ELEMENTS,
  GEARS,
  ITEM_PRICES,
  MAX_BATCH_RELEASE,
  MAX_PARTY,
  PRESET_COUNT,
  QUEST_COUNT,
  STARTERS,
  STARTER_LEVEL,
  applyMonsterBond,
  applyQuestProgress,
  dayOf,
  emptyCardSave,
  emptyFriendsSave,
  emptyItems,
  emptyPresets,
  emptyRaidSave,
  emptyFestivalSave,
  emptySeasonSave,
  emptyShards,
  dexCounts,
  familyKeyOf,
  gearOwned,
  gearShortfall,
  isLoadout,
  itemUnlocked,
  publicCardState,
  publicFriendsState,
  publicRaidState,
  publicSeasonState,
  releaseBlockOf,
  shardYield,
  stageOf,
  statsOf,
  type GearId,
  type ItemId,
  type MonsterSave,
  type MoveId,
  type PlayerSave,
  type PublicPlayer,
  type QuestReward,
  type Shards,
  type StarterId,
} from '@qrm/shared'
import { GameError } from './errors.ts'

export function newPlayer(init: {
  id: string
  tokenHash: string
  name: string
  starter: StarterId
  monsterId: string
  now: number
}): PlayerSave {
  const genome = STARTERS[init.starter]
  return {
    id: init.id,
    tokenHash: init.tokenHash,
    name: init.name,
    coins: 200,
    items: { ...emptyItems(), potion: 3, pebble: 3, capsule: 5 },
    shards: emptyShards(),
    gear: {},
    party: [init.monsterId],
    buddy: init.monsterId,
    presets: emptyPresets(),
    monsters: {
      [init.monsterId]: {
        id: init.monsterId,
        genome,
        level: STARTER_LEVEL,
        exp: 0,
        hp: statsOf(genome, STARTER_LEVEL).hp,
        caughtAt: init.now,
      },
    },
    scans: {},
    families: { [familyKeyOf(genome)]: stageOf(STARTER_LEVEL) },
    dexClaimed: 0,
    quests: { day: dayOf(init.now), progress: Array.from({ length: QUEST_COUNT }, () => 0) },
    daily: { day: dayOf(init.now), scans: 0, pvp: 0 },
    lastSeenDay: '',
    trainersBeaten: [],
    towerFloor: 0,
    card: emptyCardSave(),
    friends: emptyFriendsSave(),
    raid: emptyRaidSave(),
    events: {},
    season: emptySeasonSave(),
    festival: emptyFestivalSave(),
    routes: {},
    titles: [],
    pvp: { wins: 0, losses: 0 },
    createdAt: init.now,
  }
}

export function publicPlayer({ tokenHash: _secret, backupHash, lastSeenDay: _seen, card, friends, raid, season, events: _events, ...player }: PlayerSave): PublicPlayer {
  return {
    ...player,
    card: publicCardState(card),
    friends: publicFriendsState(friends),
    raid: publicRaidState(raid),
    season: publicSeasonState(season),
    hasBackup: Boolean(backupHash),
  }
}

export interface Activity {
  active: boolean
  returnedNextDay: boolean
}

const DAY_MS = 86_400_000

/** Marks today's first activity on the draft. Pure wrt draft so store.update retries stay safe. */
export function markSeen(player: PlayerSave, now: number): Activity {
  const day = dayOf(now)
  if (player.lastSeenDay === day) return { active: false, returnedNextDay: false }
  player.lastSeenDay = day
  return { active: true, returnedNextDay: dayOf(player.createdAt) === dayOf(now - DAY_MS) }
}

export function ownedMonster(player: PlayerSave, id: string): MonsterSave {
  const monster = Object.hasOwn(player.monsters, id) ? player.monsters[id] : undefined
  if (!monster) throw new GameError('not_found')
  return monster
}

export function partyOf(player: PlayerSave): MonsterSave[] {
  return player.party.map((id) => ownedMonster(player, id))
}

/** Resets the daily counters when the Asia/Taipei date has changed. */
export function today(player: PlayerSave, now: number): PlayerSave['daily'] {
  const day = dayOf(now)
  if (player.daily.day !== day) player.daily = { day, scans: 0, pvp: 0 }
  return player.daily
}

export function heal(player: PlayerSave) {
  for (const monster of Object.values(player.monsters)) {
    monster.hp = statsOf(monster.genome, monster.level).hp
  }
  // Using the clinic (directly or via whiteout) resets any in-progress Signal Tower run.
  player.towerFloor = 0
}

export function buy(player: PlayerSave, item: ItemId, qty: number) {
  if (!itemUnlocked(player, item)) throw new GameError('item_locked')
  const cost = ITEM_PRICES[item] * qty
  if (cost > player.coins) throw new GameError('not_enough_coins')
  player.coins -= cost
  player.items[item] += qty
}

export function setParty(player: PlayerSave, ids: string[]) {
  if (new Set(ids).size !== ids.length) throw new GameError('invalid_party')
  for (const id of ids) ownedMonster(player, id)
  player.party = ids
}

export function rename(player: PlayerSave, id: string, nickname: string | null) {
  const monster = ownedMonster(player, id)
  if (nickname) monster.nickname = nickname
  else delete monster.nickname
}

export function setLocked(player: PlayerSave, id: string, locked: boolean) {
  const monster = ownedMonster(player, id)
  if (locked) monster.locked = true
  else delete monster.locked
}

export function setBuddy(player: PlayerSave, id: string | null) {
  if (id === null) {
    player.buddy = null
    return
  }
  ownedMonster(player, id)
  player.buddy = id
}

export function setOrigin(player: PlayerSave, id: string, origin: string | null) {
  const monster = ownedMonster(player, id)
  if (origin) monster.origin = origin
  else delete monster.origin
}

export function bondWithBuddy(player: PlayerSave, id: string, kind: 'pet' | 'snack', now: number) {
  const monster = ownedMonster(player, id)
  if (player.buddy !== id) throw new GameError('bad_request')
  return applyMonsterBond(monster, kind, now)
}

/** Releases one or more monsters atomically and grants their element shards. Dex history stays untouched. */
export function releaseMany(player: PlayerSave, ids: readonly string[]): Shards {
  if (ids.length === 0 || ids.length > MAX_BATCH_RELEASE || new Set(ids).size !== ids.length) {
    throw new GameError('bad_request')
  }
  const targets = ids.map((id) => ownedMonster(player, id))
  for (const monster of targets) {
    const block = releaseBlockOf(player, monster.id)
    if (block) throw new GameError(block)
  }
  if (Object.keys(player.monsters).length - targets.length < 1) {
    throw new GameError('last_monster')
  }
  const gained = emptyShards()
  for (const monster of targets) {
    const { element, count } = shardYield(monster)
    gained[element] += count
    player.shards[element] += count
    if (monster.gear) returnGear(player, monster.gear)
    delete player.monsters[monster.id]
  }
  return gained
}

export function release(player: PlayerSave, id: string): Shards {
  return releaseMany(player, [id])
}

function returnGear(player: PlayerSave, gear: GearId) {
  player.gear[gear] = (player.gear[gear] ?? 0) + 1
}

/**
 * `owned` is how many the player had when they asked. A request sent twice finds that count already
 * passed and costs nothing.
 */
export function craft(player: PlayerSave, gear: GearId, owned: number) {
  const current = gearOwned(player, gear)
  if (owned < current) return
  if (owned > current) throw new GameError('bad_request')
  if (gearShortfall(player.shards, gear)) throw new GameError('not_enough_shards')
  for (const element of ELEMENTS) player.shards[element] -= GEARS[gear].cost[element] ?? 0
  returnGear(player, gear)
}

/** Puts `gear` on a monster, or takes off what it wears when null. The old piece goes back to the bag. */
export function equip(player: PlayerSave, id: string, gear: GearId | null) {
  const monster = ownedMonster(player, id)
  if ((monster.gear ?? null) === gear) return
  if (gear) {
    const count = player.gear[gear] ?? 0
    if (count < 1) throw new GameError('no_gear')
    if (count === 1) delete player.gear[gear]
    else player.gear[gear] = count - 1
  }
  if (monster.gear) returnGear(player, monster.gear)
  if (gear) monster.gear = gear
  else delete monster.gear
}

export function chooseMoves(player: PlayerSave, id: string, moves: MoveId[]) {
  const monster = ownedMonster(player, id)
  if (!isLoadout(monster.genome, monster.level, moves)) throw new GameError('illegal_action')
  monster.moves = moves
}

export function savePreset(player: PlayerSave, slot: number, name?: string) {
  if (slot < 0 || slot >= PRESET_COUNT) throw new GameError('bad_request')
  const preset = player.presets[slot]!
  preset.ids = [...player.party]
  if (name !== undefined) preset.name = name
}

export function renamePreset(player: PlayerSave, slot: number, name: string) {
  if (slot < 0 || slot >= PRESET_COUNT) throw new GameError('bad_request')
  player.presets[slot]!.name = name
}

export function clearPreset(player: PlayerSave, slot: number) {
  if (slot < 0 || slot >= PRESET_COUNT) throw new GameError('bad_request')
  player.presets[slot]!.ids = []
}

/** Applies a saved preset to the active party, skipping any missing members or failing if none remain. */
export function applyPreset(player: PlayerSave, slot: number): { missing: number } {
  if (slot < 0 || slot >= PRESET_COUNT) throw new GameError('bad_request')
  const preset = player.presets[slot]!
  const valid: string[] = []
  const seen = new Set<string>()
  for (const id of preset.ids) {
    if (!seen.has(id) && Object.hasOwn(player.monsters, id)) {
      seen.add(id)
      valid.push(id)
      if (valid.length >= MAX_PARTY) break
    }
  }
  const missing = preset.ids.length - valid.length
  if (valid.length === 0) throw new GameError('preset_empty')
  player.party = valid
  if (missing > 0) preset.ids = valid
  return { missing }
}

export function claimDexMilestones(player: PlayerSave): { claimed: number; coins: number; capsules: number } {
  const count = dexCounts(player.families).base
  const eligible = DEX_MILESTONES.filter((milestone) => count >= milestone.count).length
  if (eligible <= player.dexClaimed) throw new GameError('bad_request')
  let coins = 0
  let capsules = 0
  for (let i = player.dexClaimed; i < eligible; i++) {
    const milestone = DEX_MILESTONES[i]!
    coins += milestone.coins
    capsules += milestone.capsules
  }
  const claimed = eligible - player.dexClaimed
  player.dexClaimed = eligible
  player.coins += coins
  player.items.capsule += capsules
  return { claimed, coins, capsules }
}

export function settlePvp(
  player: PlayerSave,
  outcome: 'win' | 'lose' | 'draw',
  superHits: number,
  now: number,
): { coins: number; quests: QuestReward | null } {
  const daily = today(player, now)
  if (outcome === 'win') player.pvp.wins += 1
  if (outcome === 'lose') player.pvp.losses += 1
  let coins = 0
  if (daily.pvp < DAILY_PVP_REWARDS) {
    daily.pvp += 1
    coins = outcome === 'win' ? 100 : 30
    player.coins += coins
  }
  const quests = applyQuestProgress(
    player,
    {
      ...(outcome === 'win' ? { win: 1 } : {}),
      ...(superHits > 0 ? { superHit: superHits } : {}),
    },
    daily.day,
  )
  return { coins, quests }
}
