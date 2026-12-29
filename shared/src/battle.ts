import { EFFECT_TURNS, MAX_ENERGY, START_ENERGY, RULES, hooksFor, hooksOfFighter, type Hooks, type Turn } from './effects.ts'
import { GEARS, type GearId } from './gear.ts'
import type { Genome } from './genome.ts'
import { effectiveness, loadoutOf, moveOf, movesOf, type Ailment, type Buff, type MoveId } from './moves.ts'
import { raidDamageScale } from './raid.ts'
import type { RuleId } from './regions.ts'
import type { Rng } from './rng.ts'
import { emptyItems, type ItemId } from './save.ts'
import { speciesOf } from './species.ts'
import { catchChance, expReward, statsOf } from './stats.ts'
import { activeTrait, type TraitId } from './traits.ts'

export const MAX_ROUNDS = 50
export const POTION_RATIO = 0.4
export const POTION_BIG_RATIO = 0.8
export const PEBBLE_RATIO = 0.15
export const COOKIE_TURNS = 3
export const COOKIE_MAX_USES = 2
export const COOKIE_MULTIPLIER = 1.3
export const CAPSULE_PLUS_MULTIPLIER = 1.5

/** Shared catch-rate bonus multiplier from seal frame grade and cookie distraction. */
export function catchBonus(plus: boolean, eating: boolean): number {
  return (plus ? CAPSULE_PLUS_MULTIPLIER : 1) * (eating ? COOKIE_MULTIPLIER : 1)
}

export type BattleKind = 'wild' | 'trainer' | 'pvp' | 'raid'
export type Side = 0 | 1

export type Action =
  | { type: 'move'; move: MoveId }
  | { type: 'switch'; index: number }
  | { type: 'potion' }
  | { type: 'potionBig' }
  | { type: 'tonic' }
  | { type: 'pebble' }
  | { type: 'cookie' }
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
  /** Optional shared HP ceiling (used only by weekly raid titans; omitted in normal battles). */
  maxHp?: number
  energy: number
  ailment: { kind: Ailment; turns: number } | null
  buff: { kind: Buff; turns: number } | null
  /** Set when the battle starts. null below the trait level. */
  trait: TraitId | null
  /** Times a once-per-battle trait has fired. */
  uses: number
  /** Has not acted since it last entered. */
  fresh: boolean
  /** 1 once it has rested on the bench, paid out as energy on entry. */
  charge: number
  /** null in PvP. */
  gear: GearId | null
  /** Times the gear has done something. */
  gearUses: number
  /** What it can use in this battle. */
  moves: MoveId[]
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
  /** The next capsule cannot fail: event players are not sent home empty-handed forever. */
  sureCapture?: boolean
  /** Prior failed capture battles on this scanned QR (for opening UI display). */
  scanMisses?: number
  /** Remaining rounds the wild foe spends eating a cookie (0 or absent when not eating). */
  cookieTurns?: number
  /** Cookies fed in this battle (max COOKIE_MAX_USES). */
  cookiesUsed?: number
  /** True once the player has thrown at least one Seal Frame in this battle. */
  threwCapsule?: boolean
  /** Optional guardian battle rule. null preserves standard battle rules. */
  rule: RuleId | null
  /** Increments after every resolution, so a resent action never applies twice. */
  turn: number
  rounds: number
  /** Optional round limit override (used by weekly raid battles). */
  maxRounds?: number
  phase: Phase
  teams: [Team, Team]
}

export type BattleEvent =
  | { type: 'switch'; side: Side; genome: Genome; level: number; hp: number; nickname?: string }
  | { type: 'move'; side: Side; move: MoveId }
  | { type: 'damage'; side: Side; amount: number; hp: number; effectiveness: number; crit: boolean; shielded: boolean }
  | { type: 'heal'; side: Side; amount: number; hp: number; source: 'potion' | 'move' | 'regen' }
  | { type: 'cure'; side: Side; ailment: Ailment }
  | { type: 'pebble'; side: Side; amount: number; hp: number }
  | { type: 'cookie'; side: Side; turns: number }
  | { type: 'eating'; side: Side }
  | { type: 'cookieEnd'; side: Side; interrupted: boolean }
  | { type: 'burnDamage'; side: Side; amount: number; hp: number }
  | { type: 'status'; side: Side; kind: Ailment | Buff }
  | { type: 'expire'; side: Side; kind: Ailment | Buff }
  | { type: 'paralyzed'; side: Side }
  | { type: 'faint'; side: Side }
  | { type: 'capture'; success: boolean; shakes: number; plus?: boolean }
  | { type: 'rule'; rule: RuleId; side: Side; amount?: number; hp?: number; energy?: number }
  | { type: 'trait'; side: Side; trait: TraitId }
  | { type: 'gear'; side: Side; gear: GearId; target?: Side; hp?: number }
  | { type: 'run'; side: Side }
  | { type: 'forfeit'; side: Side }

export interface FighterInit {
  id: string
  genome: Genome
  level: number
  nickname?: string
  /** Defaults to full. */
  hp?: number
  /** Optional shared HP ceiling override for weekly raid titans. */
  maxHp?: number
  /** Overrides what genome and level give. Only the balance simulation and tests use it. */
  trait?: TraitId | null
  gear?: GearId
  /** The player's chosen loadout. */
  moves?: readonly MoveId[]
}

export interface TeamInit {
  name: string
  members: FighterInit[]
  items?: Partial<Record<ItemId, number>>
  ai?: boolean
  expScale?: number
}

/** PvP is played without gear or chosen moves, whatever the caller passes. */
function createTeam(init: TeamInit, pvp: boolean): Team {
  const members = init.members.map((member): Fighter => ({
    id: member.id,
    genome: member.genome,
    level: member.level,
    ...(member.nickname ? { nickname: member.nickname } : {}),
    hp: member.hp ?? statsOf(member.genome, member.level).hp,
    ...(member.maxHp !== undefined ? { maxHp: member.maxHp } : {}),
    energy: START_ENERGY,
    ailment: null,
    buff: null,
    trait: member.trait === undefined ? activeTrait(member.genome, member.level) : member.trait,
    uses: 0,
    fresh: true,
    charge: 0,
    // A save may name gear this build does not have.
    gear: !pvp && member.gear && Object.hasOwn(GEARS, member.gear) ? member.gear : null,
    gearUses: 0,
    moves: pvp ? movesOf(member.genome, member.level) : loadoutOf(member.genome, member.level, member.moves),
  }))
  const active = members.findIndex((member) => member.hp > 0)
  if (active < 0) throw new Error('team has no conscious member')
  const lead = members[active]!
  for (const hooks of hooksOfFighter(lead)) hooks.start?.(lead)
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
  sureCapture?: boolean
  scanMisses?: number
  rule?: RuleId | null
  maxRounds?: number
}): BattleState {
  return {
    kind: init.kind,
    captureBlock: init.kind === 'wild' ? (init.captureBlock ?? null) : 'not_wild',
    ...(init.sureCapture ? { sureCapture: true } : {}),
    ...(init.scanMisses ? { scanMisses: init.scanMisses } : {}),
    rule: init.rule ?? null,
    turn: 1,
    rounds: 0,
    ...(init.maxRounds !== undefined ? { maxRounds: init.maxRounds } : {}),
    phase: { type: 'choose' },
    teams: [createTeam(init.teams[0], init.kind === 'pvp'), createTeam(init.teams[1], init.kind === 'pvp')],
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
  const actions: Action[] = fighter.moves
    .filter((move) => moveOf(move).cost <= fighter.energy)
    .map((move) => ({ type: 'move', move }))
  actions.push(...switches)
  if (state.kind === 'pvp' || state.kind === 'raid') return [...actions, { type: 'forfeit' }]
  const maxHp = statsOf(fighter.genome, fighter.level).hp
  if (team.items.potion > 0 && fighter.hp < maxHp) actions.push({ type: 'potion' })
  if (team.items.potionBig > 0 && fighter.hp < maxHp) actions.push({ type: 'potionBig' })
  if (team.items.tonic > 0 && fighter.ailment !== null) actions.push({ type: 'tonic' })
  if (state.kind === 'wild') {
    if (state.captureBlock === null) {
      if (team.items.pebble > 0 && activeOf(state.teams[other(side)]).hp > 1) actions.push({ type: 'pebble' })
      if (team.items.cookie > 0 && (state.cookieTurns ?? 0) === 0 && (state.cookiesUsed ?? 0) < COOKIE_MAX_USES) {
        actions.push({ type: 'cookie' })
      }
      if (team.items.capsule > 0) actions.push({ type: 'capsule' })
      if (team.items.capsulePlus > 0) actions.push({ type: 'capsulePlus' })
    }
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

/** structuredClone was a third of the balance simulation's time, so the copy is spelled out. */
function cloneState(state: BattleState): BattleState {
  const team = (from: Team): Team => ({
    ...from,
    items: { ...from.items },
    earned: [...from.earned],
    members: from.members.map((member) => ({
      ...member,
      ailment: member.ailment && { ...member.ailment },
      buff: member.buff && { ...member.buff },
      moves: [...member.moves],
    })),
  })
  const phase = state.phase.type === 'replace' ? { ...state.phase, sides: [...state.phase.sides] } : { ...state.phase }
  return { ...state, phase, teams: [team(state.teams[0]), team(state.teams[1])] }
}

const other = (side: Side): Side => (side === 0 ? 1 : 0)
const isOver = (state: BattleState) => state.phase.type === 'over'

/** Runs one damage step through every hook that has a say in it. */
function adjust(turn: Turn, side: Side, step: 'damage' | 'survive', amount: number) {
  return hooksFor(turn.state, activeOf(turn.state.teams[side])).reduce((left, hooks) => hooks[step]?.(turn, side, left) ?? left, amount)
}

function emit(turn: Turn, side: Side, run: (hooks: Hooks) => void) {
  for (const hooks of hooksFor(turn.state, activeOf(turn.state.teams[side]))) run(hooks)
}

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
  fighter.fresh = true
  events.push({
    type: 'switch',
    side,
    genome: fighter.genome,
    level: fighter.level,
    hp: fighter.hp,
    ...(fighter.nickname ? { nickname: fighter.nickname } : {}),
  })
  emit(turn, side, (hooks) => hooks.switchIn?.(turn, side))
  for (const hooks of hooksOfFighter(leaving)) hooks.switchOut?.(turn, side, leaving)
}

function awardExp(state: BattleState, fallen: Fighter) {
  if (state.kind === 'pvp' || state.kind === 'raid') return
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
  if (fighter.maxHp !== undefined) return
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
  const raw = defender.maxHp !== undefined ? base * multiplier * raidDamageScale(attacker.level) : base * multiplier
  return Math.max(1, Math.floor(raw))
}

function useMove(turn: Turn, side: Side, moveId: MoveId) {
  const { state, events, rng } = turn
  const attacker = activeOf(state.teams[side])
  const target = other(side)
  const defender = activeOf(state.teams[target])
  if (attacker.hp <= 0) return
  attacker.fresh = false
  if (attacker.ailment?.kind === 'paralyze' && rng() < 0.25) {
    events.push({ type: 'paralyzed', side })
    return
  }
  const move = moveOf(moveId)
  if (move.power > 0 && defender.hp <= 0) return
  attacker.energy -= move.cost
  events.push({ type: 'move', side, move: moveId })
  emit(turn, side, (hooks) => hooks.used?.(turn, side, moveId))

  if (move.power > 0) {
    const crit = rng() < 1 / 16 && !hooksOfFighter(defender).some((hooks) => hooks.blockCrit?.(turn, target))
    let amount = damageOf(attacker, defender, moveId, crit, 0.85 + rng() * 0.15)
    const eff = effectiveness(move.element, speciesOf(defender.genome).element)
    if (eff > 1) state.teams[side].superHits += 1
    amount = adjust(turn, target, 'damage', amount)
    let shielded = defender.buff?.kind === 'shield'
    if (shielded) {
      const pierced = hooksOfFighter(attacker).some((hooks) => hooks.pierce?.(turn, side))
      if (pierced) shielded = false
      else amount = Math.max(1, Math.floor(amount / 2))
      defender.buff = null
    }
    amount = adjust(turn, target, 'survive', amount)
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
    if (defender.hp > 0) emit(turn, target, (hooks) => hooks.struck?.(turn, target, eff))
    else emit(turn, side, (hooks) => hooks.knockOut?.(turn, side))
  }

  const effect = move.effect
  if (!effect) return
  if (effect.type === 'ailment') {
    if (defender.hp > 0 && !defender.ailment && rng() < effect.chance) {
      const turns = hooksFor(state, defender).reduce(
        (left, hooks) => (left > 0 ? (hooks.ailmentTurns?.(turn, target, effect.kind, left) ?? left) : 0),
        EFFECT_TURNS,
      )
      if (turns <= 0) return
      defender.ailment = { kind: effect.kind, turns }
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
  } else if (action.type === 'pebble') {
    // Ignores element, stats, shields, traits and gear, and always leaves at least 1 HP.
    team.items.pebble -= 1
    const target = other(side)
    const foe = activeOf(state.teams[target])
    const max = foe.maxHp ?? statsOf(foe.genome, foe.level).hp
    const amount = Math.min(Math.max(0, foe.hp - 1), Math.max(1, Math.floor(max * PEBBLE_RATIO)))
    foe.hp -= amount
    events.push({ type: 'pebble', side: target, amount, hp: foe.hp })
  } else if (action.type === 'cookie') {
    team.items.cookie -= 1
    state.cookieTurns = COOKIE_TURNS
    state.cookiesUsed = (state.cookiesUsed ?? 0) + 1
    events.push({ type: 'cookie', side: other(side), turns: COOKIE_TURNS })
  } else if (action.type === 'forfeit') {
    events.push({ type: 'forfeit', side })
    finish(state, other(side), 'forfeit')
  } else if (action.type === 'run') {
    events.push({ type: 'run', side })
    finish(state, null, 'run')
  } else if (action.type === 'capsule' || action.type === 'capsulePlus') {
    team.items[action.type] -= 1
    state.threwCapsule = true
    const wild = activeOf(state.teams[other(side)])
    const eating = (state.cookieTurns ?? 0) > 0
    const bonus = catchBonus(action.type === 'capsulePlus', eating)
    const chance = catchChance(wild.genome, wild.hp, statsOf(wild.genome, wild.level).hp, wild.ailment !== null, bonus)
    // The roll is drawn either way so the rest of the battle's randomness does not shift.
    const success = rng() < chance || state.sureCapture === true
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
    for (const hooks of hooksOfFighter(fighter)) hooks.roundEnd?.(turn, side)
    fighter.energy = Math.min(MAX_ENERGY, fighter.energy + 1)
  }
  for (const side of [0, 1] as const) {
    const team = state.teams[side]
    for (const member of team.members) {
      if (member === activeOf(team) || member.hp <= 0) continue
      for (const hooks of hooksOfFighter(member)) hooks.benchRoundEnd?.(member)
    }
  }
  if ((state.cookieTurns ?? 0) > 0) {
    state.cookieTurns = state.cookieTurns! - 1
    if (state.cookieTurns === 0 && activeOf(state.teams[1]).hp > 0) {
      events.push({ type: 'cookieEnd', side: 1, interrupted: false })
    }
  }
  if (state.rule) for (const side of [0, 1] as const) RULES[state.rule].roundEnd?.(turn, side)
}

/** Faster goes first; a tie is settled by the roll made when the move was chosen. */
function order(movers: Array<{ side: Side; move: MoveId; speed: number; tie: number }>) {
  return [...movers].sort((a, b) => b.speed - a.speed || a.tie - b.tie)
}

export function hpShare(team: Team): number {
  return team.members.reduce((sum, member) => sum + member.hp / statsOf(member.genome, member.level).hp, 0)
}

/** Decides what comes after damage: the end of the battle, a forced replacement, or the next round. */
function settlePhase(turn: Turn) {
  const { state } = turn
  const down = ([0, 1] as const).filter((side) => state.teams[side].members.every((member) => member.hp <= 0))
  if (down.length > 0) return finish(state, down.length === 2 ? null : other(down[0]!), 'faint')
  if (state.rounds >= (state.maxRounds ?? MAX_ROUNDS)) {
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
  const state = cloneState(previous)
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
  const fedCookie = commands.some(({ action }) => action.type === 'cookie')
  for (const { side, action } of commands) {
    if (!isOver(state)) useCommand(turn, side, action)
  }

  // Any player move interrupts cookie eating before moves run so the wild foe can act this round.
  if (!isOver(state) && (state.cookieTurns ?? 0) > 0 && actions[0]?.type === 'move') {
    state.cookieTurns = 0
    turn.events.push({ type: 'cookieEnd', side: 1, interrupted: true })
  }
  const eating = !isOver(state) && (state.cookieTurns ?? 0) > 0

  const movers = chosen.flatMap(({ side, action }) => {
    if (action.type !== 'move') return []
    if (side === 1 && eating) return []
    const fighter = activeOf(state.teams[side])
    const speed = statsOf(fighter.genome, fighter.level).spd
    const boosted = hooksOfFighter(fighter).reduce((value, hooks) => hooks.speed?.(fighter, value) ?? value, speed)
    return [{ side, move: action.move, speed: boosted, base: speed, tie: rng() }]
  })
  const sorted = order(movers)
  // Speed boosts are only worth announcing when they change who goes first.
  const usual = order(movers.map((mover) => ({ ...mover, speed: mover.base })))[0]
  if (sorted[0] && usual && sorted[0].side !== usual.side) {
    const first = activeOf(state.teams[sorted[0].side])
    if (first.trait) turn.events.push({ type: 'trait', side: sorted[0].side, trait: first.trait })
  }
  for (const mover of sorted) {
    if (!isOver(state)) useMove(turn, mover.side, mover.move)
  }
  if (eating && !fedCookie && !isOver(state) && activeOf(state.teams[1]).hp > 0) {
    turn.events.push({ type: 'eating', side: 1 })
  }

  if (!isOver(state)) endOfRound(turn)
  if (!isOver(state)) settlePhase(turn)
  return { state, events: turn.events }
}

/** Ends a battle from outside the turn loop, for disconnects. */
export function abandon(previous: BattleState, loser: Side): BattleState {
  const state = cloneState(previous)
  finish(state, other(loser), 'disconnect')
  state.turn += 1
  return state
}

/** Ends a PvP battle with no winner when both players are disconnected simultaneously. */
export function abandonBoth(previous: BattleState): BattleState {
  const state = cloneState(previous)
  finish(state, null, 'disconnect')
  state.turn += 1
  return state
}
