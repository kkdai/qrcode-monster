import {
  DAILY_NEW_SCANS,
  MAX_LEVEL,
  MAX_MONSTERS,
  MAX_PARTY,
  RARITIES,
  TRAINERS,
  dayOf,
  gainExp,
  randomGenome,
  randomInt,
  speciesOf,
  type BattleResult,
  type BattleSource,
  type BattleState,
  type Genome,
  type PlayerSave,
  type Rewards,
  type Rng,
  type TeamInit,
} from '@qrm/shared'
import { GameError } from './errors.ts'
import { heal, partyOf, today } from './game.ts'

export interface Encounter {
  source: BattleSource
  kind: 'wild' | 'trainer'
  foe: TeamInit
  captureBlock: BattleState['captureBlock']
}

function grassGenome(rng: Rng): Genome {
  for (;;) {
    const genome = randomGenome(rng)
    if (RARITIES.indexOf(speciesOf(genome).rarity) <= RARITIES.indexOf('rare')) return genome
  }
}

const storageBlock = (player: PlayerSave) =>
  Object.keys(player.monsters).length >= MAX_MONSTERS ? ('storage_full' as const) : null

function wild(genome: Genome, level: number): TeamInit {
  return { name: 'wild', ai: true, members: [{ id: 'wild', genome, level }] }
}

/** Decides the opponent. Reads the save but never changes it: nothing is written until the battle ends. */
export function planEncounter(player: PlayerSave, source: BattleSource, now: number, rng: Rng): Encounter {
  if (source.type === 'grass') {
    const foe = wild(grassGenome(rng), randomInt(rng, 2, 6))
    return { source, kind: 'wild', foe, captureBlock: storageBlock(player) }
  }
  if (source.type === 'trainer') {
    const trainer = TRAINERS[source.id]
    const members = trainer.team.map((member, index) => ({ id: `${source.id}-${index}`, ...member }))
    return { source, kind: 'trainer', foe: { name: source.id, ai: true, members }, captureBlock: 'not_wild' }
  }

  const known = Object.hasOwn(player.scans, source.genome) ? player.scans[source.genome] : undefined
  if (known?.lastDay === dayOf(now)) throw new GameError('scan_cooldown')
  const scansToday = player.daily.day === dayOf(now) ? player.daily.scans : 0
  if (!known && scansToday >= DAILY_NEW_SCANS) throw new GameError('scan_limit')

  const highest = Math.max(...partyOf(player).map((monster) => monster.level))
  const level = Math.min(MAX_LEVEL, Math.max(2, highest + randomInt(rng, -2, 1)))
  const captureBlock = known?.caught ? 'already_caught' : storageBlock(player)
  return { source, kind: 'wild', foe: wild(source.genome, level), captureBlock }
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
  const rewards: Rewards = { coins: 0, whiteout: null, growth: [], caught: null, firstClear: false }
  const result = resultFor(state, 0)
  const team = state.teams[0]
  player.items = { ...team.items }

  team.members.forEach((fighter, index) => {
    const monster = player.monsters[fighter.id]
    if (!monster) return
    monster.hp = fighter.hp
    const earned = team.earned[index]!
    if (earned === 0) return
    const growth = gainExp(monster, earned)
    if (growth.exp > 0) rewards.growth.push({ id: monster.id, ...growth })
  })

  const { source } = encounter
  const foes = state.teams[1].members
  if (result === 'win') {
    const level = Math.max(...foes.map((foe) => foe.level))
    rewards.coins = (20 + 5 * level) * (source.type === 'trainer' ? 3 : 1)
    if (source.type === 'trainer' && !player.trainersBeaten.includes(source.id)) {
      player.trainersBeaten.push(source.id)
      rewards.firstClear = true
      rewards.coins += TRAINERS[source.id].bonus
    }
    player.coins += rewards.coins
  }

  if (result === 'caught') {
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
    rewards.caught = caughtId
  }

  if (source.type === 'scan') {
    const daily = today(player, now)
    const known = player.scans[source.genome]
    if (!known) daily.scans += 1
    player.scans[source.genome] = { caught: result === 'caught' || (known?.caught ?? false), lastDay: daily.day }
  }

  if (team.members.every((fighter) => fighter.hp <= 0)) {
    rewards.whiteout = Math.floor(player.coins / 10)
    player.coins -= rewards.whiteout
    heal(player)
  }
  return rewards
}
