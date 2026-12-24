import type { Genome } from './genome.ts'
import { effectiveness, moveOf, movesOf, type Ailment, type Buff, type MoveId } from './moves.ts'
import type { RuleId } from './regions.ts'
import type { Rng } from './rng.ts'
import { emptyItems, type ItemId } from './save.ts'
import { speciesOf } from './species.ts'
import { catchChance, expReward, statsOf } from './stats.ts'

// Present in every supported runtime, but not part of the ES lib this package compiles against.
declare function structuredClone<T>(value: T): T

export const START_ENERGY = 2
export const MAX_ENERGY = 5
export const MAX_ROUNDS = 50
export const EFFECT_TURNS = 3
export const POTION_RATIO = 0.4
export const POTION_BIG_RATIO = 0.8
export const CAPSULE_PLUS_MULTIPLIER = 1.5

export type BattleKind = 'wild' | 'trainer' | 'pvp'
export type Side = 0 | 1

export type Action =
  | { type: 'move'; move: MoveId }
  | { type: 'switch'; index: number }
  | { type: 'potion' }
  | { type: 'potionBig' }
  | { type: 'tonic' }
  | { type: 'capsule' }
  | { type: 'capsulePlus' }
  | { type: 'run' }
  | { type: 'forfeit' }

export interface Fighter {
  id: string
  genome: Genome
  level: number
  nickname?: string
  hp: number
  energy: number
  ailment: { kind: Ailment; turns: number } | null
  buff: { kind: Buff; turns: number } | null
}

export interface Team {
  name: string
  members: Fighter[]
  active: number
  items: Record<ItemId, number>
  /** AI teams replace fainted monsters without being asked. */
  ai: boolean
  /** Experience earned by each member, paid out when the battle ends. */
  earned: number[]
  /** Number of super-effective move hits landed by this team. */
  superHits: number
  /** Optional EXP multiplier paid when this team's members faint (regional trainers). */
  expScale?: number
}

export type EndReason = 'faint' | 'caught' | 'run' | 'forfeit' | 'turns' | 'disconnect'

export type Phase =
  | { type: 'choose' }
  | { type: 'replace'; sides: Side[] }
  | { type: 'over'; winner: Side | null; reason: EndReason }

export interface BattleState {
  kind: BattleKind
  /** Why capsules are refused, or null when the opponent can be captured. */
  captureBlock: 'not_wild' | 'already_caught' | 'storage_full' | null
  /** Optional guardian battle rule. null preserves standard battle rules. */
  rule: RuleId | null
  /** Increments after every resolution, so a resent action never applies twice. */
  turn: number
  rounds: number
  phase: Phase
  teams: [Team, Team]
}

export type BattleEvent =
  | { type: 'switch'; side: Side; genome: Genome; level: number; hp: number; nickname?: string }
  | { type: 'move'; side: Side; move: MoveId }
  | { type: 'damage'; side: Side; amount: number; hp: number; effectiveness: number; crit: boolean; shielded: boolean }
  | { type: 'heal'; side: Side; amount: number; hp: number; source: 'potion' | 'move' | 'regen' }
  | { type: 'cure'; side: Side; ailment: Ailment }
  | { type: 'burnDamage'; side: Side; amount: number; hp: number }
  | { type: 'status'; side: Side; kind: Ailment | Buff }
  | { type: 'expire'; side: Side; kind: Ailment | Buff }
  | { type: 'paralyzed'; side: Side }
  | { type: 'faint'; side: Side }
  | { type: 'capture'; success: boolean; shakes: number; plus?: boolean }
  | { type: 'rule'; rule: RuleId; side: Side; amount?: number; hp?: number; energy?: number }
  | { type: 'run'; side: Side }
  | { type: 'forfeit'; side: Side }

export interface FighterInit {
  id: string
  genome: Genome
  level: number
  nickname?: string
  /** Defaults to full. */
  hp?: number
}

export interface TeamInit {
  name: string
  members: FighterInit[]
  items?: Partial<Record<ItemId, number>>
  ai?: boolean
  expScale?: number
}

function createTeam(init: TeamInit): Team {
  const members = init.members.map((member): Fighter => ({
    id: member.id,
    genome: member.genome,
    level: member.level,
    ...(member.nickname ? { nickname: member.nickname } : {}),
    hp: member.hp ?? statsOf(member.genome, member.level).hp,
    energy: START_ENERGY,
    ailment: null,
    buff: null,
  }))
  const active = members.findIndex((member) => member.hp > 0)
  if (active < 0) throw new Error('team has no conscious member')
  return {
    name: init.name,
    members,
    active,
    items: { ...emptyItems(), ...init.items },
    ai: init.ai ?? false,
    earned: members.map(() => 0),
    superHits: 0,
    ...(init.expScale !== undefined ? { expScale: init.expScale } : {}),
  }
}

export function createBattle(init: {
  kind: BattleKind
  teams: [TeamInit, TeamInit]
  captureBlock?: BattleState['captureBlock']
  rule?: RuleId | null
}): BattleState {
  return {
    kind: init.kind,
    captureBlock: init.kind === 'wild' ? (init.captureBlock ?? null) : 'not_wild',
    rule: init.rule ?? null,
    turn: 1,
    rounds: 0,
    phase: { type: 'choose' },
    teams: [createTeam(init.teams[0]), createTeam(init.teams[1])],
  }
}

export function activeOf(team: Team): Fighter {
  return team.members[team.active]!
}

function benchOf(team: Team): number[] {
  return team.members.flatMap((member, index) => (index !== team.active && member.hp > 0 ? [index] : []))
}

export function legalActions(state: BattleState, side: Side): Action[] {
  const team = state.teams[side]
  const switches = benchOf(team).map((index): Action => ({ type: 'switch', index }))
  const { phase } = state
  if (phase.type === 'over') return []
  if (phase.type === 'replace') return phase.sides.includes(side) ? switches : []

  const fighter = activeOf(team)
  const actions: Action[] = movesOf(fighter.genome, fighter.level)
    .filter((move) => moveOf(move).cost <= fighter.energy)
    .map((move) => ({ type: 'move', move }))
  actions.push(...switches)
  if (state.kind === 'pvp') return [...actions, { type: 'forfeit' }]
  const maxHp = statsOf(fighter.genome, fighter.level).hp
  if (team.items.potion > 0 && fighter.hp < maxHp) actions.push({ type: 'potion' })
  if (team.items.potionBig > 0 && fighter.hp < maxHp) actions.push({ type: 'potionBig' })
  if (team.items.tonic > 0 && fighter.ailment !== null) actions.push({ type: 'tonic' })
  if (state.kind === 'wild') {
    if (state.captureBlock === null && team.items.capsule > 0) actions.push({ type: 'capsule' })
    if (state.captureBlock === null && team.items.capsulePlus > 0) actions.push({ type: 'capsulePlus' })
    actions.push({ type: 'run' })
  }
  if (state.kind === 'trainer' && !team.ai) actions.push({ type: 'forfeit' })
  return actions
}

export function sameAction(a: Action, b: Action): boolean {
  if (a.type === 'move') return b.type === 'move' && a.move === b.move
  if (a.type === 'switch') return b.type === 'switch' && a.index === b.index
  return a.type === b.type
}

/** What the server plays for a side that did not answer in time. */
export function defaultAction(state: BattleState, side: Side): Action {
  if (state.phase.type === 'replace') return legalActions(state, side)[0]!
  return { type: 'move', move: 'tackle' }
}

interface Turn {
  state: BattleState
  events: BattleEvent[]
  rng: Rng
  fogUsed: boolean
}

interface RuleHooks {
  every: number | null
  onSwitch?(turn: Turn, side: Side): void
  modifyDamage?(turn: Turn, target: Side, amount: number): number
  onRoundEnd?(turn: Turn): void
}

export const NOISE_CYCLE = ['hearth', 'fog', 'overload'] as const
export type NoiseSubRule = (typeof NOISE_CYCLE)[number]

/** Sub-rule active during a 1-indexed combat round of a `noise` battle. */
function noiseSubRuleAtRound(round: number): NoiseSubRule {
  return NOISE_CYCLE[Math.floor((round - 1) / 3) % NOISE_CYCLE.length]!
}

const RULES: Record<RuleId, RuleHooks> = {
  hearth: {
    every: 3,
    onRoundEnd(turn) {
      if (turn.state.rounds % 3 !== 0) return
      for (const side of [0, 1] as const) {
        const fighter = activeOf(turn.state.teams[side])
        if (fighter.hp <= 1 || speciesOf(fighter.genome).element === 'fire') continue
        const max = statsOf(fighter.genome, fighter.level).hp
        const amount = Math.min(fighter.hp - 1, Math.max(1, Math.floor(max / 16)))
        if (amount <= 0) continue
        fighter.hp -= amount
        turn.events.push({ type: 'rule', rule: 'hearth', side, amount, hp: fighter.hp })
      }
    },
  },
  fog: {
    every: 3,
    modifyDamage(turn, target, amount) {
      if (turn.state.rounds % 3 !== 0 || turn.fogUsed) return amount
      turn.fogUsed = true
      turn.events.push({ type: 'rule', rule: 'fog', side: target })
      return Math.max(1, Math.floor(amount / 2))
    },
  },
  overload: {
    every: 3,
    onRoundEnd(turn) {
      if (turn.state.rounds % 3 !== 0) return
      for (const side of [0, 1] as const) {
        const fighter = activeOf(turn.state.teams[side])
        if (fighter.hp <= 0) continue
        fighter.energy = Math.min(MAX_ENERGY, fighter.energy + 1)
        turn.events.push({ type: 'rule', rule: 'overload', side, energy: fighter.energy })
      }
    },
  },
  vines: {
    every: null,
    onSwitch(turn, side) {
      const fighter = activeOf(turn.state.teams[side])
      if (fighter.hp <= 0) return
      fighter.buff = { kind: 'regen', turns: EFFECT_TURNS }
      turn.events.push({ type: 'rule', rule: 'vines', side })
    },
  },
  noise: {
    every: 3,
    modifyDamage(turn, target, amount) {
      return RULES[noiseSubRuleAtRound(turn.state.rounds)].modifyDamage?.(turn, target, amount) ?? amount
    },
    onRoundEnd(turn) {
      RULES[noiseSubRuleAtRound(turn.state.rounds)].onRoundEnd?.(turn)
    },
  },
}

const ruleOf = (state: BattleState) => (state.rule ? RULES[state.rule] : null)

/** Rounds remaining until a periodic guardian rule triggers (1 = triggers on the next round), or null. */
export function ruleCountdown(state: Pick<BattleState, 'rule' | 'rounds'>): number | null {
  if (!state.rule) return null
  const every = RULES[state.rule].every
  return every === null ? null : every - (state.rounds % every)
}

/** Next rule that will trigger (for `noise`, rotates hearth -> fog -> overload), or null when no rule is active. */
export function nextRuleOf(state: Pick<BattleState, 'rule' | 'rounds'>): RuleId | null {
  if (!state.rule) return null
  if (state.rule !== 'noise') return state.rule
  return NOISE_CYCLE[Math.floor(state.rounds / 3) % NOISE_CYCLE.length]!
}

const other = (side: Side): Side => (side === 0 ? 1 : 0)
const isOver = (state: BattleState) => state.phase.type === 'over'

function finish(state: BattleState, winner: Side | null, reason: EndReason) {
  state.phase = { type: 'over', winner, reason }
}

function switchTo(turn: Turn, side: Side, index: number) {
  const { state, events } = turn
  const team = state.teams[side]
  const leaving = activeOf(team)
  leaving.ailment = null
  leaving.buff = null
  team.active = index
  const fighter = activeOf(team)
  fighter.energy = START_ENERGY
  events.push({
    type: 'switch',
    side,
    genome: fighter.genome,
    level: fighter.level,
    hp: fighter.hp,
    ...(fighter.nickname ? { nickname: fighter.nickname } : {}),
  })
  ruleOf(state)?.onSwitch?.(turn, side)
}

function awardExp(state: BattleState, fallen: Fighter) {
  if (state.kind === 'pvp') return
  const team = state.teams[0]
  const scale = state.teams[1].expScale ?? 1
  const full = Math.floor(expReward(fallen.genome, fallen.level, state.kind === 'trainer') * scale)
  team.members.forEach((member, index) => {
    if (member.hp <= 0) return
    team.earned[index]! += index === team.active ? full : Math.floor(full / 2)
  })
}

function hurt({ state, events }: Turn, side: Side, amount: number) {
  const fighter = activeOf(state.teams[side])
  fighter.hp = Math.max(0, fighter.hp - amount)
  return () => {
    if (fighter.hp > 0) return
    fighter.ailment = null
    fighter.buff = null
    events.push({ type: 'faint', side })
    if (side === 1) awardExp(state, fighter)
  }
}

function heal({ state, events }: Turn, side: Side, ratio: number, source: 'potion' | 'move' | 'regen') {
  const fighter = activeOf(state.teams[side])
  const max = statsOf(fighter.genome, fighter.level).hp
  const amount = Math.min(max - fighter.hp, Math.max(1, Math.floor(max * ratio)))
  fighter.hp += amount
  events.push({ type: 'heal', side, amount, hp: fighter.hp, source })
}

export function damageOf(attacker: Fighter, defender: Fighter, moveId: MoveId, crit: boolean, roll: number): number {
  const move = moveOf(moveId)
  const element = speciesOf(attacker.genome).element
  const atk = statsOf(attacker.genome, attacker.level).atk
  const def = statsOf(defender.genome, defender.level).def
  const base = (((2 * attacker.level) / 5 + 2) * move.power * (atk / def)) / 50 + 2
  const multiplier =
    effectiveness(move.element, speciesOf(defender.genome).element) *
    (move.element === element ? 1.2 : 1) *
    (crit ? 1.5 : 1) *
    roll
  return Math.max(1, Math.floor(base * multiplier))
}

function useMove(turn: Turn, side: Side, moveId: MoveId) {
  const { state, events, rng } = turn
  const attacker = activeOf(state.teams[side])
  const target = other(side)
  const defender = activeOf(state.teams[target])
  if (attacker.hp <= 0) return
  if (attacker.ailment?.kind === 'paralyze' && rng() < 0.25) {
    events.push({ type: 'paralyzed', side })
    return
  }
  const move = moveOf(moveId)
  if (move.power > 0 && defender.hp <= 0) return
  attacker.energy -= move.cost
  events.push({ type: 'move', side, move: moveId })

  if (move.power > 0) {
    const crit = rng() < 1 / 16
    let amount = damageOf(attacker, defender, moveId, crit, 0.85 + rng() * 0.15)
    const eff = effectiveness(move.element, speciesOf(defender.genome).element)
    if (eff > 1) state.teams[side].superHits += 1
    const rule = ruleOf(state)
    if (rule?.modifyDamage) amount = rule.modifyDamage(turn, target, amount)
    const shielded = defender.buff?.kind === 'shield'
    if (shielded) {
      amount = Math.max(1, Math.floor(amount / 2))
      defender.buff = null
    }
    const settle = hurt(turn, target, amount)
    events.push({
      type: 'damage',
      side: target,
      amount,
      hp: defender.hp,
      effectiveness: eff,
      crit,
      shielded,
    })
    settle()
  }

  const effect = move.effect
  if (!effect) return
  if (effect.type === 'ailment') {
    if (defender.hp > 0 && !defender.ailment && rng() < effect.chance) {
      defender.ailment = { kind: effect.kind, turns: EFFECT_TURNS }
      events.push({ type: 'status', side: target, kind: effect.kind })
    }
  } else if (effect.type === 'buff') {
    attacker.buff = { kind: effect.kind, turns: EFFECT_TURNS }
    events.push({ type: 'status', side, kind: effect.kind })
  } else if (effect.type === 'heal') {
    heal(turn, side, effect.ratio, 'move')
  } else {
    attacker.energy = Math.min(MAX_ENERGY, attacker.energy + effect.amount)
  }
}

/** Switches, items, escapes: everything that happens before moves. */
function useCommand(turn: Turn, side: Side, action: Action) {
  const { state, events, rng } = turn
  const team = state.teams[side]
  if (action.type === 'switch') {
    switchTo(turn, side, action.index)
  } else if (action.type === 'potion') {
    team.items.potion -= 1
    heal(turn, side, POTION_RATIO, 'potion')
  } else if (action.type === 'potionBig') {
    team.items.potionBig -= 1
    heal(turn, side, POTION_BIG_RATIO, 'potion')
  } else if (action.type === 'tonic') {
    team.items.tonic -= 1
    const fighter = activeOf(team)
    const ailment = fighter.ailment!.kind
    fighter.ailment = null
    events.push({ type: 'cure', side, ailment })
  } else if (action.type === 'forfeit') {
    events.push({ type: 'forfeit', side })
    finish(state, other(side), 'forfeit')
  } else if (action.type === 'run') {
    events.push({ type: 'run', side })
    finish(state, null, 'run')
  } else if (action.type === 'capsule' || action.type === 'capsulePlus') {
    team.items[action.type] -= 1
    const wild = activeOf(state.teams[other(side)])
    const bonus = action.type === 'capsulePlus' ? CAPSULE_PLUS_MULTIPLIER : 1
    const chance = catchChance(wild.genome, wild.hp, statsOf(wild.genome, wild.level).hp, wild.ailment !== null, bonus)
    const success = rng() < chance
    events.push({
      type: 'capture',
      success,
      shakes: success ? 3 : 1 + Math.floor(rng() * 3),
      ...(action.type === 'capsulePlus' ? { plus: true } : {}),
    })
    if (success) finish(state, side, 'caught')
  }
}

function endOfRound(turn: Turn) {
  const { state, events } = turn
  for (const side of [0, 1] as const) {
    const fighter = activeOf(state.teams[side])
    if (fighter.hp <= 0) continue
    const max = statsOf(fighter.genome, fighter.level).hp
    if (fighter.ailment?.kind === 'burn') {
      const amount = Math.max(1, Math.floor(max / 12))
      const settle = hurt(turn, side, amount)
      events.push({ type: 'burnDamage', side, amount, hp: fighter.hp })
      settle()
      if (fighter.hp <= 0) continue
    }
    if (fighter.buff?.kind === 'regen' && fighter.hp < max) heal(turn, side, 1 / 12, 'regen')
    for (const slot of ['ailment', 'buff'] as const) {
      const effect = fighter[slot]
      if (effect && --effect.turns <= 0) {
        fighter[slot] = null
        events.push({ type: 'expire', side, kind: effect.kind })
      }
    }
    fighter.energy = Math.min(MAX_ENERGY, fighter.energy + 1)
  }
  ruleOf(state)?.onRoundEnd?.(turn)
}

export function hpShare(team: Team): number {
  return team.members.reduce((sum, member) => sum + member.hp / statsOf(member.genome, member.level).hp, 0)
}

/** Decides what comes after damage: the end of the battle, a forced replacement, or the next round. */
function settlePhase(turn: Turn) {
  const { state } = turn
  const down = ([0, 1] as const).filter((side) => state.teams[side].members.every((member) => member.hp <= 0))
  if (down.length > 0) return finish(state, down.length === 2 ? null : other(down[0]!), 'faint')
  if (state.rounds >= MAX_ROUNDS) {
    const [a, b] = [hpShare(state.teams[0]), hpShare(state.teams[1])]
    return finish(state, a === b ? null : a > b ? 0 : 1, 'turns')
  }
  const waiting: Side[] = []
  for (const side of [0, 1] as const) {
    const team = state.teams[side]
    if (activeOf(team).hp > 0) continue
    if (team.ai) switchTo(turn, side, benchOf(team)[0]!)
    else waiting.push(side)
  }
  state.phase = waiting.length > 0 ? { type: 'replace', sides: waiting } : { type: 'choose' }
}

/**
 * Applies one step. `actions[side]` must be legal for every side that legalActions offers choices to.
 * The input state is not modified.
 */
export function resolve(
  previous: BattleState,
  actions: readonly [Action | null, Action | null],
  rng: Rng,
): { state: BattleState; events: BattleEvent[] } {
  const state = structuredClone(previous)
  const turn: Turn = { state, events: [], rng, fogUsed: false }
  for (const side of [0, 1] as const) {
    const legal = legalActions(previous, side)
    const action = actions[side]
    if (legal.length === 0) continue
    if (!action || !legal.some((candidate) => sameAction(candidate, action))) {
      throw new Error(`illegal action for side ${side}`)
    }
  }
  if (previous.phase.type === 'over') throw new Error('battle is over')
  state.turn += 1

  if (previous.phase.type === 'replace') {
    for (const side of previous.phase.sides) {
      const action = actions[side]!
      if (action.type === 'switch') switchTo(turn, side, action.index)
    }
    state.phase = { type: 'choose' }
    return { state, events: turn.events }
  }

  state.rounds += 1
  const chosen = ([0, 1] as const).map((side) => ({ side, action: actions[side]! }))
  const commands = chosen.filter(({ action }) => action.type !== 'move')
  commands.sort((a, b) => Number(b.action.type === 'forfeit') - Number(a.action.type === 'forfeit'))
  for (const { side, action } of commands) {
    if (!isOver(state)) useCommand(turn, side, action)
  }

  const movers = chosen.flatMap(({ side, action }) => {
    if (action.type !== 'move') return []
    const fighter = activeOf(state.teams[side])
    return [{ side, move: action.move, speed: statsOf(fighter.genome, fighter.level).spd, tie: rng() }]
  })
  movers.sort((a, b) => b.speed - a.speed || a.tie - b.tie)
  for (const mover of movers) {
    if (!isOver(state)) useMove(turn, mover.side, mover.move)
  }

  if (!isOver(state)) endOfRound(turn)
  if (!isOver(state)) settlePhase(turn)
  return { state, events: turn.events }
}

/** Ends a battle from outside the turn loop, for disconnects. */
export function abandon(previous: BattleState, loser: Side): BattleState {
  const state = structuredClone(previous)
  finish(state, other(loser), 'disconnect')
  state.turn += 1
  return state
}
