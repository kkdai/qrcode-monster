import {
  DAILY_NEW_SCANS,
  FIRST_CATCH_MAX_LEVEL,
  MAX_LEVEL,
  MAX_MONSTERS,
  MAX_PARTY,
  RARITIES,
  REGIONS,
  SCAN_SURE_AFTER,
  TOWER_FLOORS,
  TOWN_WILD_EXP,
  TRAINERS,
  applyMonsterBond,
  applyQuestProgress,
  dayOf,
  gainExp,
  hasCaught,
  isGuardianTrainer,
  randomGenome,
  randomInt,
  recordFamily,
  recordMonsterMemory,
  regionOpen,
  speciesOf,
  stageOf,
  towerFloorIndex,
  type BattleResult,
  type BattleSource,
  type BattleState,
  type Element,
  type Genome,
  type PlayerSave,
  type Rewards,
  type Rng,
  type RuleId,
  type TeamInit,
} from '@qrm/shared'
import { GameError } from './errors.ts'
import { heal, partyOf, today } from './game.ts'

export interface Tally {
  /** False once nothing more may be captured. */
  open(): boolean
  miss(): void
  capture(): void
}

export interface Encounter {
  source: BattleSource
  kind: 'wild' | 'trainer'
  foe: TeamInit
  captureBlock: BattleState['captureBlock']
  rule: RuleId | null
  sureCapture?: boolean
  scanMisses?: number
  /** True when a single Seal Frame was lent for a guaranteed capture and must not be kept. */
  lent?: boolean
  /** Set for event and bonus encounters, which limit captures and promise one after enough misses. */
  special?: { lent: boolean; tally(player: PlayerSave): Tally }
}

function grassGenome(rng: Rng, element: Element | null = null): Genome {
  const preferMain = element !== null ? rng() < 0.7 : null
  for (;;) {
    const genome = randomGenome(rng)
    const species = speciesOf(genome)
    if (RARITIES.indexOf(species.rarity) > RARITIES.indexOf('rare')) continue
    if (preferMain !== null && (species.element === element) !== preferMain) continue
    return genome
  }
}

const storageBlock = (player: PlayerSave) =>
  Object.keys(player.monsters).length >= MAX_MONSTERS ? ('storage_full' as const) : null

function wild(genome: Genome, level: number, expScale?: number): TeamInit {
  return { name: 'wild', ai: true, members: [{ id: 'wild', genome, level }], ...(expScale !== undefined ? { expScale } : {}) }
}

/** Decides the opponent. Reads the save but never changes it: nothing is written until the battle ends. */
export function planEncounter(player: PlayerSave, source: Exclude<BattleSource, { type: 'card' | 'friend' | 'raid' | 'event' | 'bonus' }>, now: number, rng: Rng): Encounter {
  const firstCatch = !hasCaught(player)
  if (source.type === 'grass') {
    const captureBlock = storageBlock(player)
    const sureCapture = captureBlock === null && firstCatch
    if (source.region !== undefined) {
      if (!regionOpen(player, source.region)) throw new GameError('region_locked')
      const region = REGIONS[source.region]
      if (!region.wild) throw new GameError('bad_request')
      const [minLv, maxLv] = region.wild
      const expScale = 'wildExp' in region ? region.wildExp : undefined
      const foe = wild(grassGenome(rng, region.element), randomInt(rng, minLv, maxLv), expScale)
      return { source, kind: 'wild', foe, captureBlock, rule: null, ...(sureCapture ? { sureCapture: true } : {}) }
    }
    const foe = wild(grassGenome(rng), randomInt(rng, 2, 6), TOWN_WILD_EXP)
    return { source, kind: 'wild', foe, captureBlock, rule: null, ...(sureCapture ? { sureCapture: true } : {}) }
  }
  if (source.type === 'trainer') {
    const trainer = TRAINERS[source.id]
    if (trainer.region !== null && !regionOpen(player, trainer.region)) throw new GameError('region_locked')
    const floor = towerFloorIndex(source.id)
    if (floor >= 0 && floor !== player.towerFloor) throw new GameError('floor_locked')
    const members = trainer.team.map((member, index) => ({ id: `${source.id}-${index}`, ...member }))
    const rule = 'rule' in trainer ? trainer.rule : null
    // Higher-region trainer EXP bonus applies only on the first win so rematches cannot be farmed for 3x EXP.
    const expScale = !player.trainersBeaten.includes(source.id) && 'expScale' in trainer ? trainer.expScale : undefined
    return {
      source,
      kind: 'trainer',
      foe: { name: source.id, ai: true, members, ...(expScale !== undefined ? { expScale } : {}) },
      captureBlock: 'not_wild',
      rule,
    }
  }

  const highest = Math.max(...partyOf(player).map((monster) => monster.level))
  const known = Object.hasOwn(player.scans, source.genome) ? player.scans[source.genome] : undefined
  if (known?.lastDay === dayOf(now) && !(firstCatch && highest < FIRST_CATCH_MAX_LEVEL)) {
    throw new GameError('scan_cooldown')
  }
  const scansToday = player.daily.day === dayOf(now) ? player.daily.scans : 0
  if (!known && scansToday >= DAILY_NEW_SCANS) throw new GameError('scan_limit')

  const level = Math.min(MAX_LEVEL, Math.max(2, highest + randomInt(rng, -2, 1)))
  const captureBlock = known?.caught ? 'already_caught' : storageBlock(player)
  const misses = known?.misses ?? 0
  const sureCapture = captureBlock === null && (firstCatch || misses >= SCAN_SURE_AFTER)
  const scanMisses = captureBlock === null && misses > 0 ? misses : undefined
  return {
    source,
    kind: 'wild',
    foe: wild(source.genome, level),
    captureBlock,
    rule: null,
    ...(sureCapture ? { sureCapture: true } : {}),
    ...(scanMisses ? { scanMisses } : {}),
  }
}

export function resultFor(state: BattleState, side: 0 | 1): BattleResult {
  if (state.phase.type !== 'over') throw new Error('battle is not over')
  const { winner, reason } = state.phase
  if (reason === 'caught') return 'caught'
  if (reason === 'run') return 'run'
  return winner === null ? 'draw' : winner === side ? 'win' : 'lose'
}

/** Applies everything a finished PvE battle changes. */
export function settleEncounter(
  player: PlayerSave,
  encounter: Encounter,
  state: BattleState,
  now: number,
  caughtId: string,
): Rewards {
  const rewards: Rewards = { coins: 0, whiteout: null, growth: [], caught: null, firstClear: false, quests: null }
  const result = resultFor(state, 0)
  const team = state.teams[0]
  player.items = { ...team.items }
  // A capsule lent for a sure capture is not the player's to keep.
  if (encounter.lent || encounter.special?.lent) player.items.capsule = Math.max(0, player.items.capsule - 1)

  let levelsGained = 0
  team.members.forEach((fighter, index) => {
    const monster = player.monsters[fighter.id]
    if (!monster) return
    monster.hp = fighter.hp
    const earned = team.earned[index]!
    if (earned === 0) return
    const growth = gainExp(monster, earned)
    if (growth.to > growth.from) levelsGained += growth.to - growth.from
    recordFamily(player, monster.genome, stageOf(monster.level))
    if (growth.evolved) {
      const fromStage = stageOf(growth.from)
      const toStage = stageOf(growth.to)
      for (let stage = fromStage + 1; stage <= toStage; stage++) {
        if (stage === 2 || stage === 3) {
          recordMonsterMemory(monster, { kind: 'evolved', stage, at: now })
        }
      }
    }
    if (growth.from < MAX_LEVEL && growth.to >= MAX_LEVEL) {
      recordMonsterMemory(monster, { kind: 'maxed', at: now })
    }
    if (growth.exp > 0) rewards.growth.push({ id: monster.id, ...growth })
  })

  const { source } = encounter
  const foes = state.teams[1].members
  const whiteout = team.members.every((fighter) => fighter.hp <= 0)
  if (result === 'win') {
    const level = Math.max(...foes.map((foe) => foe.level))
    rewards.coins = (20 + 5 * level) * (source.type === 'trainer' ? 3 : 1)
    if (source.type === 'trainer' && !player.trainersBeaten.includes(source.id)) {
      player.trainersBeaten.push(source.id)
      rewards.firstClear = true
      rewards.coins += TRAINERS[source.id].bonus
    }
    player.coins += rewards.coins
    if (!whiteout) {
      for (const fighter of team.members) {
        if (fighter.hp <= 0) continue
        const monster = player.monsters[fighter.id]
        if (monster) applyMonsterBond(monster, 'win', now)
      }
    }
    if (rewards.firstClear && source.type === 'trainer' && isGuardianTrainer(source.id)) {
      for (const fighter of team.members) {
        const monster = player.monsters[fighter.id]
        if (monster) recordMonsterMemory(monster, { kind: 'guardian', trainer: source.id, at: now })
      }
    }
  }

  // Running and dropping the connection cost nothing; the start limiter covers retries.
  const reason = state.phase.type === 'over' ? state.phase.reason : null
  const tally = encounter.special && reason !== 'run' && reason !== 'disconnect' ? encounter.special.tally(player) : null
  // Checked again here so two battles finishing together cannot pass the limit.
  const full = tally !== null && !tally.open()
  if (tally && result !== 'caught') tally.miss()

  if (result === 'caught' && !full) {
    tally?.capture()
    const foe = foes[0]!
    player.monsters[caughtId] = {
      id: caughtId,
      genome: foe.genome,
      level: foe.level,
      exp: 0,
      hp: foe.hp,
      caughtAt: now,
    }
    if (player.party.length < MAX_PARTY) player.party.push(caughtId)
    recordFamily(player, foe.genome, stageOf(foe.level))
    rewards.caught = caughtId
  }

  let isNewScan = false
  if (source.type === 'scan') {
    const daily = today(player, now)
    const known = Object.hasOwn(player.scans, source.genome) ? player.scans[source.genome] : undefined
    if (!known) {
      daily.scans += 1
      isNewScan = true
    }
    const caught = result === 'caught' || (known?.caught ?? false)
    const prevMisses = known?.misses ?? 0
    const missed = !caught && state.threwCapsule === true && reason !== 'disconnect'
    const misses = caught ? 0 : missed ? prevMisses + 1 : prevMisses
    player.scans[source.genome] = {
      caught,
      lastDay: daily.day,
      ...(misses > 0 ? { misses } : {}),
    }
  }

  if (source.type === 'trainer') {
    const floor = towerFloorIndex(source.id)
    if (floor >= 0) {
      // Derived from the fought floor rather than `+= 1` so store.update retries stay idempotent.
      player.towerFloor = result === 'win' ? (floor + 1) % TOWER_FLOORS.length : 0
    }
  }

  if (whiteout) {
    rewards.whiteout = Math.floor(player.coins / 10)
    player.coins -= rewards.whiteout
    heal(player)
  }

  // Max-level winners also satisfy the level-up quest so Lv.50 teams are never stuck.
  const maxLevelWin = result === 'win' && team.members.some((fighter) => fighter.level >= MAX_LEVEL)
  rewards.quests = applyQuestProgress(
    player,
    {
      ...(isNewScan ? { scan: 1 } : {}),
      ...(result === 'caught' ? { catch: 1 } : {}),
      ...(result === 'win' ? { win: 1 } : {}),
      ...(result === 'win' && source.type === 'trainer' ? { trainer: 1 } : {}),
      ...(levelsGained > 0 || maxLevelWin ? { levelUp: Math.max(1, levelsGained) } : {}),
      ...(team.superHits > 0 ? { superHit: team.superHits } : {}),
    },
    dayOf(now),
  )
  return rewards
}
