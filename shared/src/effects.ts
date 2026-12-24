/**
 * Everything that bends the standard rules hangs off one set of hooks: guardian field rules, traits
 * and gear. battle.ts only says when an event happens.
 */
import type { BattleState, BattleEvent, Fighter, Side } from './battle.ts'
import type { GearId } from './gear.ts'
import type { Ailment, MoveId } from './moves.ts'
import type { RuleId } from './regions.ts'
import type { Rng } from './rng.ts'
import { speciesOf } from './species.ts'
import { statsOf } from './stats.ts'
import type { TraitId } from './traits.ts'

export const START_ENERGY = 2
export const MAX_ENERGY = 5
export const EFFECT_TURNS = 3

export interface Turn {
  state: BattleState
  events: BattleEvent[]
  rng: Rng
  fogUsed: boolean
}

/**
 * `side` is whose monster the hook is about. A field rule hears every side; a trait only hears its
 * holder's. Hooks change the draft directly and never start another event, so they cannot loop.
 */
export interface Hooks {
  /** The holder leads its team. Runs while the battle is being built, before any event. */
  start?(holder: Fighter): void
  /** The holder has just become the active monster. */
  switchIn?(turn: Turn, side: Side): void
  /** The holder left the field, by choice or by fainting. Its replacement is already active. */
  switchOut?(turn: Turn, side: Side, holder: Fighter): void
  /** Action order. */
  speed?(holder: Fighter, speed: number): number
  /** Damage the side's active monster is about to take, before any shield. */
  damage?(turn: Turn, side: Side, amount: number): number
  /** The last word on damage, after the shield. */
  survive?(turn: Turn, side: Side, amount: number): number
  /** The holder is attacking a shielded monster. True ignores the shield. */
  pierce?(turn: Turn, side: Side): boolean
  /** How many turns an ailment about to land lasts. 0 shrugs it off. */
  ailmentTurns?(turn: Turn, side: Side, kind: Ailment, turns: number): number
  /** True stops a critical hit on the holder. */
  blockCrit?(turn: Turn, side: Side): boolean
  /** The holder has just used a move. */
  used?(turn: Turn, side: Side, move: MoveId): void
  /** The holder survived a move hit. */
  struck?(turn: Turn, side: Side, effectiveness: number): void
  knockOut?(turn: Turn, side: Side): void
  /** End of round, for the active monster, before the usual energy gain. */
  roundEnd?(turn: Turn, side: Side): void
  benchRoundEnd?(holder: Fighter): void
  /** HP or damage a field rule is about to take from the holder. */
  ruleHarm?(turn: Turn, side: Side, loss: number): number
}

const active = (turn: Turn, side: Side): Fighter => turn.state.teams[side].members[turn.state.teams[side].active]!
const maxHpOf = (fighter: Fighter) => statsOf(fighter.genome, fighter.level).hp

function announce(turn: Turn, side: Side, trait: TraitId) {
  turn.events.push({ type: 'trait', side, trait })
}

function giveEnergy(turn: Turn, side: Side, trait: TraitId, amount: number) {
  const fighter = active(turn, side)
  const energy = Math.min(MAX_ENERGY, fighter.energy + amount)
  if (energy === fighter.energy) return false
  fighter.energy = energy
  announce(turn, side, trait)
  return true
}

/** Balance numbers, tuned with `npm run sim`. */
const FIRST_STRIKE_SPEED = 1.5
const STURDY_ABOVE = 0.115
const ZIP_DAMAGE = 0.9

export const TRAIT_HOOKS: Record<TraitId, Hooks> = {
  // Announced by the turn loop, and only when the boost actually changes who goes first.
  firstStrike: {
    speed: (holder, speed) => (holder.fresh ? speed * FIRST_STRIKE_SPEED : speed),
  },
  sturdy: {
    survive(turn, side, amount) {
      const fighter = active(turn, side)
      if (fighter.hp <= maxHpOf(fighter) * STURDY_ABOVE || amount < fighter.hp) return amount
      announce(turn, side, 'sturdy')
      return fighter.hp - 1
    },
  },
  powerSave: {
    benchRoundEnd(holder) {
      holder.charge = 1
    },
    switchIn(turn, side) {
      const fighter = active(turn, side)
      if (fighter.charge > 0) giveEnergy(turn, side, 'powerSave', 1)
      fighter.charge = 0
    },
  },
  insulated: {
    ailmentTurns(turn, side, kind, turns) {
      if (kind !== 'paralyze') return turns
      announce(turn, side, 'insulated')
      return 0
    },
  },
  fireproof: {
    ailmentTurns(turn, side, kind, turns) {
      if (kind !== 'burn') return turns
      announce(turn, side, 'fireproof')
      return 0
    },
  },
  reflector: {
    struck(turn, side, effectiveness) {
      const fighter = active(turn, side)
      if (effectiveness <= 1 || fighter.uses > 0 || fighter.buff?.kind === 'shield') return
      fighter.uses += 1
      fighter.buff = { kind: 'shield', turns: EFFECT_TURNS }
      announce(turn, side, 'reflector')
    },
  },
  recycle: {
    knockOut(turn, side) {
      giveEnergy(turn, side, 'recycle', 1)
    },
  },
  zip: {
    damage(turn, side, amount) {
      const fighter = active(turn, side)
      if (fighter.hp * 3 >= maxHpOf(fighter)) return amount
      announce(turn, side, 'zip')
      return Math.max(1, Math.floor(amount * ZIP_DAMAGE))
    },
  },
  baton: {
    switchOut(turn, side) {
      giveEnergy(turn, side, 'baton', 1)
    },
  },
  breaker: {
    pierce(turn, side) {
      announce(turn, side, 'breaker')
      return true
    },
  },
  backup: {
    roundEnd(turn, side) {
      const fighter = active(turn, side)
      if (fighter.energy > 0 || fighter.uses > 0) return
      fighter.uses += 1
      giveEnergy(turn, side, 'backup', 1)
    },
  },
  noiseGuard: {
    ailmentTurns(turn, side, _kind, turns) {
      announce(turn, side, 'noiseGuard')
      return turns - 1
    },
    ruleHarm(turn, side, loss) {
      announce(turn, side, 'noiseGuard')
      return Math.ceil(loss / 2)
    },
  },
}

const opponent = (side: Side): Side => (side === 0 ? 1 : 0)

/** Spends one use of the holder's gear. `target` and `hp` report a monster whose HP it changed. */
function useGear(turn: Turn, side: Side, holder: Fighter, gear: GearId, change: { target?: Side; hp?: number } = {}) {
  holder.gearUses += 1
  turn.events.push({ type: 'gear', side, gear, ...change })
}

/** Gear numbers, tuned with `npm run sim`. */
const BUBBLE_DAMAGE = 0.75
const COUPON_HEAL = 0.08
const SPIKE_DAMAGE = 0.125
const BANDAID_BELOW = 0.2
const ALARM_ROUND = 15

export const GEAR_HOOKS: Record<GearId, Hooks> = {
  stickyNote: {
    ailmentTurns(turn, side, _kind, turns) {
      const fighter = active(turn, side)
      if (fighter.gearUses > 0) return turns
      useGear(turn, side, fighter, 'stickyNote')
      return Math.min(1, turns)
    },
  },
  powerBank: {
    // Leading only: on every entry it was far too strong.
    start(holder) {
      holder.energy = Math.min(MAX_ENERGY, holder.energy + 1)
      holder.gearUses += 1
    },
  },
  bubbleWrap: {
    damage(turn, side, amount) {
      const fighter = active(turn, side)
      if (fighter.gearUses > 0) return amount
      useGear(turn, side, fighter, 'bubbleWrap')
      return Math.max(1, Math.floor(amount * BUBBLE_DAMAGE))
    },
  },
  helmet: {
    blockCrit(turn, side) {
      useGear(turn, side, active(turn, side), 'helmet')
      return true
    },
  },
  coupon: {
    knockOut(turn, side) {
      const fighter = active(turn, side)
      const max = maxHpOf(fighter)
      const amount = Math.min(max - fighter.hp, Math.floor(max * COUPON_HEAL))
      if (amount <= 0) return
      fighter.hp += amount
      useGear(turn, side, fighter, 'coupon', { target: side, hp: fighter.hp })
    },
  },
  plug: {
    used(turn, side, move) {
      const fighter = active(turn, side)
      if (move !== 'tackle' || fighter.energy >= MAX_ENERGY) return
      fighter.energy += 1
      useGear(turn, side, fighter, 'plug')
    },
  },
  spikyCase: {
    struck(turn, side, effectiveness) {
      if (effectiveness <= 1) return
      const holder = active(turn, side)
      const attacker = active(turn, opponent(side))
      // Never the last point: a knockout from outside a move would need its own faint handling.
      const amount = Math.min(attacker.hp - 1, Math.floor(maxHpOf(holder) * SPIKE_DAMAGE))
      if (amount <= 0) return
      attacker.hp -= amount
      useGear(turn, side, holder, 'spikyCase', { target: opponent(side), hp: attacker.hp })
    },
  },
  bandaid: {
    struck(turn, side) {
      const fighter = active(turn, side)
      if (fighter.gearUses > 0 || fighter.energy >= MAX_ENERGY || fighter.hp >= maxHpOf(fighter) * BANDAID_BELOW) return
      fighter.energy += 1
      useGear(turn, side, fighter, 'bandaid')
    },
  },
  alarmClock: {
    roundEnd(turn, side) {
      const fighter = active(turn, side)
      if (fighter.gearUses > 0 || turn.state.rounds < ALARM_ROUND || fighter.energy >= MAX_ENERGY) return
      fighter.energy += 1
      useGear(turn, side, fighter, 'alarmClock')
    },
  },
  sparkler: {
    switchOut(turn, side, holder) {
      if (holder.hp > 0) return
      const foe = active(turn, opponent(side))
      if (foe.hp <= 0 || foe.ailment) return
      const turns = hooksOfFighter(foe).reduce(
        (left, hooks) => (left > 0 ? (hooks.ailmentTurns?.(turn, opponent(side), 'burn', left) ?? left) : 0),
        1,
      )
      if (turns <= 0) return
      foe.ailment = { kind: 'burn', turns }
      useGear(turn, side, holder, 'sparkler')
      turn.events.push({ type: 'status', side: opponent(side), kind: 'burn' })
    },
  },
}

export interface RuleHooks extends Pick<Hooks, 'switchIn' | 'damage' | 'roundEnd'> {
  /** Rounds between triggers, or null when the rule is not periodic. */
  every: number | null
}

export const NOISE_CYCLE = ['hearth', 'fog', 'overload'] as const
export type NoiseSubRule = (typeof NOISE_CYCLE)[number]

/** Sub-rule active during a 1-indexed combat round of a `noise` battle. */
function noiseSubRuleAtRound(round: number): NoiseSubRule {
  return NOISE_CYCLE[Math.floor((round - 1) / 3) % NOISE_CYCLE.length]!
}

/** What a rule's harm comes to once the victim's own hooks have had their say. */
function ruleHarm(turn: Turn, side: Side, loss: number) {
  return hooksOfFighter(active(turn, side)).reduce((left, hooks) => hooks.ruleHarm?.(turn, side, left) ?? left, loss)
}

export const RULES: Record<RuleId, RuleHooks> = {
  hearth: {
    every: 3,
    roundEnd(turn, side) {
      if (turn.state.rounds % 3 !== 0) return
      const fighter = active(turn, side)
      if (fighter.hp <= 1 || speciesOf(fighter.genome).element === 'fire') return
      const full = Math.min(fighter.hp - 1, Math.max(1, Math.floor(maxHpOf(fighter) / 16)))
      if (full <= 0) return
      const amount = ruleHarm(turn, side, full)
      if (amount <= 0) return
      fighter.hp -= amount
      turn.events.push({ type: 'rule', rule: 'hearth', side, amount, hp: fighter.hp })
    },
  },
  fog: {
    every: 3,
    damage(turn, target, amount) {
      if (turn.state.rounds % 3 !== 0 || turn.fogUsed) return amount
      turn.fogUsed = true
      turn.events.push({ type: 'rule', rule: 'fog', side: target })
      // The one who loses out to the fog is the attacker.
      const attacker = target === 0 ? 1 : 0
      return amount - ruleHarm(turn, attacker, amount - Math.max(1, Math.floor(amount / 2)))
    },
  },
  overload: {
    every: 3,
    roundEnd(turn, side) {
      if (turn.state.rounds % 3 !== 0) return
      const fighter = active(turn, side)
      if (fighter.hp <= 0) return
      fighter.energy = Math.min(MAX_ENERGY, fighter.energy + 1)
      turn.events.push({ type: 'rule', rule: 'overload', side, energy: fighter.energy })
    },
  },
  vines: {
    every: null,
    switchIn(turn, side) {
      const fighter = active(turn, side)
      if (fighter.hp <= 0) return
      fighter.buff = { kind: 'regen', turns: EFFECT_TURNS }
      turn.events.push({ type: 'rule', rule: 'vines', side })
    },
  },
  noise: {
    every: 3,
    damage(turn, target, amount) {
      return RULES[noiseSubRuleAtRound(turn.state.rounds)].damage?.(turn, target, amount) ?? amount
    },
    roundEnd(turn, side) {
      RULES[noiseSubRuleAtRound(turn.state.rounds)].roundEnd?.(turn, side)
    },
  },
}

export function hooksOfFighter(fighter: Fighter): Hooks[] {
  const hooks: Hooks[] = []
  if (fighter.trait) hooks.push(TRAIT_HOOKS[fighter.trait])
  if (fighter.gear) hooks.push(GEAR_HOOKS[fighter.gear])
  return hooks
}

/** The field rule first, then the monster's trait, then its gear. */
export function hooksFor(state: BattleState, fighter: Fighter): Hooks[] {
  return state.rule ? [RULES[state.rule], ...hooksOfFighter(fighter)] : hooksOfFighter(fighter)
}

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
