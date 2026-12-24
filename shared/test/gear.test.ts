import { describe, expect, it } from 'vitest'
import {
  FIFTH_MOVE_LEVEL,
  GEAR_IDS,
  MAX_ENERGY,
  START_ENERGY,
  STARTERS,
  createBattle,
  createRng,
  gainExp,
  isLoadout,
  knownMoves,
  legalActions,
  loadoutOf,
  movesOf,
  randomGenome,
  resolve,
  statsOf,
  type Action,
  type BattleKind,
  type BattleState,
  type FighterInit,
  type GearId,
  type Genome,
  type MoveId,
  type TraitId,
} from '../src/index.ts'

const move = (id: MoveId): Action => ({ type: 'move', move: id })
const tackle = move('tackle')
/** Never paralyzes or crits, always rolls high. */
const steady = () => 0.99
/** Every chance comes true. */
const lucky = () => 0

const { fire, water, wood } = STARTERS

const member = (id: string, genome: Genome, gear?: GearId, extra: Partial<FighterInit> = {}): FighterInit => ({
  id,
  genome,
  level: 25,
  trait: null,
  ...(gear ? { gear } : {}),
  ...extra,
})

function battle(you: FighterInit[], foe: FighterInit[], kind: BattleKind = 'trainer'): BattleState {
  return createBattle({ kind, teams: [{ name: 'a', members: you }, { name: 'b', members: foe }] })
}

const lead = (state: BattleState, side: 0 | 1) => state.teams[side].members[state.teams[side].active]!
const used = (events: ReturnType<typeof resolve>['events']) => events.flatMap((e) => (e.type === 'gear' ? [`${e.side}:${e.gear}`] : []))
const damageTo = (events: ReturnType<typeof resolve>['events'], side: 0 | 1) =>
  events.flatMap((e) => (e.type === 'damage' && e.side === side ? [e.amount] : []))

/** A genome whose level-14 moves include `wanted`. */
function casterOf(wanted: MoveId): Genome {
  const rng = createRng(5)
  let genome = randomGenome(rng)
  while (!movesOf(genome, 25).includes(wanted)) genome = randomGenome(rng)
  return genome
}

describe('gear in battle', () => {
  it('cuts only the first ailment short with a sticky note', () => {
    const state = battle([member('a', water, 'stickyNote')], [member('b', casterOf('burn'))])
    lead(state, 1).energy = MAX_ENERGY
    const first = resolve(state, [tackle, move('burn')], lucky)
    // One turn, already over by the end of the round.
    expect(lead(first.state, 0).ailment).toBeNull()
    expect(used(first.events)).toEqual(['0:stickyNote'])
    lead(first.state, 1).energy = MAX_ENERGY
    expect(lead(resolve(first.state, [tackle, move('burn')], lucky).state, 0).ailment?.turns).toBe(2)
  })

  it('gives a power bank its energy to the lead only', () => {
    const state = battle([member('a', water, 'powerBank'), member('b', fire, 'powerBank')], [member('c', wood)])
    expect(lead(state, 0).energy).toBe(START_ENERGY + 1)
    // Switching in brings nothing extra: just the usual point at the end of the round.
    expect(lead(resolve(state, [{ type: 'switch', index: 1 }, tackle], steady).state, 0).energy).toBe(START_ENERGY + 1)
  })

  it('softens the first hit on bubble wrap only', () => {
    const wrapped = battle([member('a', water, 'bubbleWrap')], [member('b', fire)])
    const bare = battle([member('a', water)], [member('b', fire)])
    const full = damageTo(resolve(bare, [tackle, tackle], steady).events, 0)[0]!
    const first = resolve(wrapped, [tackle, tackle], steady)
    expect(damageTo(first.events, 0)[0]).toBe(Math.floor(full * 0.75))
    expect(damageTo(resolve(first.state, [tackle, tackle], steady).events, 0)[0]).toBe(full)
  })

  it('stops critical hits on a hard hat', () => {
    const state = battle([member('a', water, 'helmet')], [member('b', fire)])
    const crits = resolve(state, [tackle, tackle], lucky).events.flatMap((e) => (e.type === 'damage' ? [`${e.side}:${e.crit}`] : []))
    expect(crits).toContain('0:false')
    expect(crits).toContain('1:true')
  })

  it('heals a stamp card holder after a knockout', () => {
    const state = battle([member('a', water, 'coupon')], [member('b', fire), member('c', wood)])
    lead(state, 0).hp = 40
    lead(state, 1).hp = 1
    const out = resolve(state, [tackle, tackle], steady)
    expect(lead(out.state, 0).hp).toBeGreaterThan(40)
    expect(used(out.events)).toEqual(['0:coupon'])
  })

  it('refunds energy for tackle with an eco plug', () => {
    const state = battle([member('a', water, 'plug')], [member('b', fire)])
    expect(lead(resolve(state, [tackle, tackle], steady).state, 0).energy).toBe(START_ENERGY + 2)
  })

  it('hurts an attacker who hits a spiky case weak point, but never knocks it out', () => {
    // The holder switches in so that it cannot hit first and end the attacker on its own.
    const state = battle([member('a', wood), member('b', fire, 'spikyCase')], [member('c', water)])
    lead(state, 1).energy = MAX_ENERGY
    lead(state, 1).hp = 2
    const out = resolve(state, [{ type: 'switch', index: 1 }, move('freeze')], steady)
    expect(used(out.events)).toEqual(['0:spikyCase'])
    expect(lead(out.state, 1).hp).toBe(1)
  })

  it('gives a bandaged monster one energy when it is nearly down, once', () => {
    const state = battle([member('a', water, 'bandaid')], [member('b', fire)])
    const max = statsOf(water, 25).hp
    lead(state, 0).hp = Math.floor(max * 0.2) + 5
    lead(state, 0).energy = 0
    const out = resolve(state, [tackle, tackle], steady)
    expect(used(out.events)).toEqual(['0:bandaid'])
    expect(lead(out.state, 0).energy).toBe(2)
    lead(out.state, 0).hp = Math.floor(max * 0.2)
    expect(used(resolve(out.state, [tackle, tackle], steady).events)).toEqual([])
  })

  it('rings the alarm clock once, from round 15', () => {
    let state = battle([member('a', water, 'alarmClock')], [member('b', water)])
    const rang: number[] = []
    for (let round = 1; round <= 17; round++) {
      lead(state, 0).energy = 0
      for (const side of [0, 1] as const) lead(state, side).hp = statsOf(water, 25).hp
      const out = resolve(state, [tackle, tackle], steady)
      if (used(out.events).length) rang.push(round)
      state = out.state
    }
    expect(rang).toEqual([15])
  })

  it('burns whoever knocks out a sparkler holder', () => {
    const state = battle([member('a', water, 'sparkler'), member('b', fire)], [member('c', wood)])
    lead(state, 0).hp = 1
    const down = resolve(state, [tackle, tackle], steady).state
    const replaced = resolve(down, [{ type: 'switch', index: 1 }, null], steady)
    expect(lead(replaced.state, 1).ailment).toEqual({ kind: 'burn', turns: 1 })
    const out = resolve(replaced.state, [tackle, tackle], steady)
    expect(out.events.some((e) => e.type === 'burnDamage' && e.side === 1)).toBe(true)
    expect(lead(out.state, 1).ailment).toBeNull()
  })

  it('leaves trait immunity to act before a sticky note is spent', () => {
    const holder = member('a', water, 'stickyNote', { trait: 'fireproof' as TraitId })
    const state = battle([holder], [member('b', casterOf('burn'))])
    lead(state, 1).energy = MAX_ENERGY
    expect(used(resolve(state, [tackle, move('burn')], lucky).events)).toEqual([])
  })

  it('ignores gear a save names but this build does not know', () => {
    const state = battle([member('a', water, 'jetpack' as GearId)], [member('b', fire)])
    expect(lead(state, 0).gear).toBeNull()
  })

  it('switches every piece of gear off in PvP', () => {
    for (const gear of GEAR_IDS) {
      const state = battle([member('a', water, gear)], [member('b', fire)], 'pvp')
      expect(lead(state, 0).gear).toBeNull()
      expect(lead(state, 0).energy).toBe(START_ENERGY)
    }
  })
})

describe('the fifth move', () => {
  const chosen = () => {
    const known = knownMoves(water, FIFTH_MOVE_LEVEL)
    return ['tackle', ...known.slice(2)] as MoveId[]
  }

  it('is learned at level 35, without changing the default four', () => {
    expect(knownMoves(water, FIFTH_MOVE_LEVEL - 1)).toEqual(movesOf(water, FIFTH_MOVE_LEVEL - 1))
    expect(knownMoves(water, FIFTH_MOVE_LEVEL)).toHaveLength(5)
    expect(loadoutOf(water, FIFTH_MOVE_LEVEL)).toEqual(movesOf(water, FIFTH_MOVE_LEVEL))
  })

  it('is announced when a monster grows into it', () => {
    const monster = { genome: water, level: FIFTH_MOVE_LEVEL - 1, exp: 0, hp: 50 }
    expect(gainExp(monster, 100_000).learned).toHaveLength(1)
  })

  it('can replace any move but tackle', () => {
    expect(isLoadout(water, FIFTH_MOVE_LEVEL, chosen())).toBe(true)
    expect(isLoadout(water, FIFTH_MOVE_LEVEL - 1, chosen())).toBe(false)
    expect(isLoadout(water, FIFTH_MOVE_LEVEL, knownMoves(water, FIFTH_MOVE_LEVEL).slice(1))).toBe(false)
    expect(isLoadout(water, FIFTH_MOVE_LEVEL, ['tackle', 'tackle', ...chosen().slice(2)])).toBe(false)
  })

  it('is used in battle when chosen, and never in PvP', () => {
    const fifth = chosen().find((id) => !movesOf(water, FIFTH_MOVE_LEVEL).includes(id))!
    const holder = member('a', water, undefined, { level: FIFTH_MOVE_LEVEL, moves: chosen() })
    const offers = (kind: BattleKind) => {
      const state = battle([holder], [member('b', fire)], kind)
      lead(state, 0).energy = MAX_ENERGY
      return legalActions(state, 0).flatMap((a) => (a.type === 'move' ? [a.move] : []))
    }
    expect(offers('trainer')).toEqual(chosen())
    expect(offers('pvp')).toEqual(movesOf(water, FIFTH_MOVE_LEVEL))
  })
})
