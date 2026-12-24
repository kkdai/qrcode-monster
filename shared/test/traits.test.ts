import { describe, expect, it } from 'vitest'
import {
  ELEMENTS,
  MAX_ENERGY,
  STARTERS,
  TRAIT_IDS,
  TRAIT_LEVEL,
  activeTrait,
  createBattle,
  createRng,
  familyKeyOf,
  movesOf,
  randomGenome,
  resolve,
  speciesOf,
  statsOf,
  traitOf,
  type Action,
  type BattleState,
  type FighterInit,
  type Genome,
  type MoveId,
  type RuleId,
  type TraitId,
} from '../src/index.ts'

const move = (id: MoveId): Action => ({ type: 'move', move: id })
const tackle = move('tackle')
/** Never paralyzes or crits, always rolls high. */
const steady = () => 0.99
/** Every chance comes true. */
const lucky = () => 0

const member = (id: string, genome: Genome, trait: TraitId | null = null, level = 25): FighterInit => ({ id, genome, level, trait })

function battle(you: FighterInit[], foe: FighterInit[], rule: RuleId | null = null): BattleState {
  return createBattle({ kind: 'pvp', rule, teams: [{ name: 'a', members: you }, { name: 'b', members: foe }] })
}

const fired = (events: ReturnType<typeof resolve>['events']) => events.flatMap((e) => (e.type === 'trait' ? [`${e.side}:${e.trait}`] : []))
const hits = (events: ReturnType<typeof resolve>['events'], side: 0 | 1) =>
  events.flatMap((e) => (e.type === 'damage' && e.side === side ? [e] : []))
const lead = (state: BattleState, side: 0 | 1) => state.teams[side].members[state.teams[side].active]!

const { fire, water, wood } = STARTERS

describe('trait derivation', () => {
  it('wakes at level 20', () => {
    expect(activeTrait(fire, TRAIT_LEVEL - 1)).toBeNull()
    expect(activeTrait(fire, TRAIT_LEVEL)).toBe(traitOf(fire))
    expect(createBattle({ kind: 'pvp', teams: [{ name: 'a', members: [{ id: 'a', genome: fire, level: 19 }] }, { name: 'b', members: [{ id: 'b', genome: water, level: 25 }] }] }).teams.map((t) => t.members[0]!.trait)).toEqual([null, traitOf(water)])
  })

  it('spreads the twelve traits evenly and independently of rarity, element and family', () => {
    const rng = createRng(3)
    const genomes = Array.from({ length: 60_000 }, () => randomGenome(rng))
    const share = (group: Genome[]) => TRAIT_IDS.map((id) => group.filter((g) => traitOf(g) === id).length / group.length)
    for (const rate of share(genomes)) expect(Math.abs(rate - 1 / 12)).toBeLessThan(0.008)
    const groups = [
      ...ELEMENTS.map((element) => genomes.filter((g) => speciesOf(g).element === element)),
      ...(['common', 'rare', 'epic'] as const).map((rarity) => genomes.filter((g) => speciesOf(g).rarity === rarity)),
      genomes.filter((g) => familyKeyOf(g).endsWith('-0')),
      genomes.filter((g) => familyKeyOf(g).endsWith('-11')),
    ]
    for (const group of groups) for (const rate of share(group)) expect(Math.abs(rate - 1 / 12)).toBeLessThan(0.025)
  })
})

describe('traits in battle', () => {
  it('lets a quick starter overtake a slightly faster foe on its first move only', () => {
    const rng = createRng(1)
    let pair: [Genome, Genome] | null = null
    while (!pair) {
      const [a, b] = [randomGenome(rng), randomGenome(rng)]
      const [sa, sb] = [statsOf(a, 25).spd, statsOf(b, 25).spd]
      if (sa < sb && sa * 1.1 > sb) pair = [a, b]
    }
    const first = resolve(battle([member('a', pair[0], 'firstStrike')], [member('b', pair[1])]), [tackle, tackle], steady)
    expect(first.events[0]).toEqual({ type: 'trait', side: 0, trait: 'firstStrike' })
    expect(first.events[1]).toMatchObject({ type: 'move', side: 0 })
    const second = resolve(first.state, [tackle, tackle], steady)
    expect(second.events[0]).toMatchObject({ type: 'move', side: 1 })
  })

  it('keeps a healthy sturdy monster at 1 HP', () => {
    const state = battle([member('a', water, 'sturdy', 5)], [member('b', fire, null, 50)])
    const first = resolve(state, [tackle, tackle], steady)
    expect(lead(first.state, 0).hp).toBe(1)
    expect(fired(first.events)).toContain('0:sturdy')
    // At 1 HP it is no longer healthy enough to hang on.
    expect(lead(resolve(first.state, [tackle, tackle], steady).state, 0).hp).toBe(0)
  })

  it('gives one extra energy to a monster that rested on the bench', () => {
    let state = battle([member('a', fire), member('b', water, 'powerSave')], [member('d', fire)])
    state = resolve(state, [tackle, tackle], steady).state
    const out = resolve(state, [{ type: 'switch', index: 1 }, tackle], steady)
    expect(fired(out.events)).toEqual(['0:powerSave'])
    // 2 on entry, 1 saved, 1 at the end of the round.
    expect(lead(out.state, 0).energy).toBe(4)
  })

  it.each([
    ['insulated', 'paralyze'],
    ['fireproof', 'burn'],
  ] as const)('%s against %s', (trait, ailment) => {
    const inflict = ailment === 'paralyze' ? 'paralyze' : 'burn'
    // Find a monster that knows the ailment move.
    const rng = createRng(5)
    let caster = randomGenome(rng)
    while (!legalMoves(caster).includes(inflict)) caster = randomGenome(rng)
    const state = battle([member('a', water, trait)], [member('b', caster)])
    lead(state, 1).energy = MAX_ENERGY
    const out = resolve(state, [tackle, move(inflict)], steady)
    expect(fired(out.events)).toEqual([`0:${trait}`])
    expect(lead(out.state, 0).ailment).toBeNull()
    expect(out.events.some((e) => e.type === 'status' || e.type === 'burnDamage')).toBe(false)
  })

  it('raises a mirror shield after the first weak-point hit only', () => {
    // Water beats fire.
    const state = battle([member('a', fire, 'reflector')], [member('b', water)])
    const first = resolve(state, [tackle, move('freeze')], steady)
    expect(fired(first.events)).toEqual(['0:reflector'])
    const second = resolve(first.state, [tackle, move('freeze')], steady)
    expect(hits(second.events, 0)[0]!.shielded).toBe(true)
    expect(fired(second.events)).toEqual([])
  })

  it('refills an empty recycler that knocks a foe out', () => {
    const state = battle([member('a', fire, 'recycle', 50)], [member('b', water, null, 5), member('c', water, null, 5)])
    lead(state, 0).energy = 1
    const out = resolve(state, [move('flameStrike'), tackle], steady)
    expect(fired(out.events)).toContain('0:recycle')
    expect(lead(out.state, 0).energy).toBe(2)
  })

  it('softens hits on a nearly fainted zip file', () => {
    const state = battle([member('a', fire, 'zip', 50)], [member('b', water, null, 50)])
    const plain = battle([member('a', fire, null, 50)], [member('b', water, null, 50)])
    for (const s of [state, plain]) lead(s, 0).hp = Math.floor(statsOf(fire, 50).hp / 4)
    const out = resolve(state, [tackle, tackle], steady)
    const full = hits(resolve(plain, [tackle, tackle], steady).events, 0)[0]!.amount
    expect(hits(out.events, 0)[0]!.amount).toBe(Math.floor(full * 0.9))
    expect(fired(out.events)).toEqual(['0:zip'])
  })

  it('hands one energy to whoever replaces the baton holder', () => {
    const state = battle([member('a', fire, 'baton'), member('b', water)], [member('c', fire)])
    const out = resolve(state, [{ type: 'switch', index: 1 }, tackle], steady)
    expect(fired(out.events)).toEqual(['0:baton'])
    expect(lead(out.state, 0).energy).toBe(4)
  })

  it('cracks every shield it hits', () => {
    let state = battle([member('a', fire, 'breaker')], [member('b', water)])
    for (let i = 0; i < 2; i++) {
      lead(state, 1).buff = { kind: 'shield', turns: 3 }
      const out = resolve(state, [tackle, tackle], steady)
      expect(hits(out.events, 1)[0]!.shielded).toBe(false)
      expect(fired(out.events)).toEqual(['0:breaker'])
      state = out.state
    }
  })

  it('refills an empty monster once per battle', () => {
    let state = battle([member('a', fire, 'backup')], [member('b', water)])
    const energies: number[] = []
    for (let i = 0; i < 2; i++) {
      lead(state, 0).energy = 0
      state = resolve(state, [tackle, tackle], steady).state
      energies.push(lead(state, 0).energy)
    }
    expect(energies).toEqual([2, 1])
  })

  it('shortens ailments and halves the harm of a field rule', () => {
    const state = battle([member('a', water, 'noiseGuard')], [member('b', fire)], 'hearth')
    state.rounds = 2
    const plain = battle([member('a', water)], [member('b', fire)], 'hearth')
    plain.rounds = 2
    const harm = (s: BattleState) => resolve(s, [tackle, tackle], steady).events.find((e) => e.type === 'rule')!
    const full = (harm(plain) as { amount: number }).amount
    expect((harm(state) as { amount: number }).amount).toBe(Math.ceil(full / 2))

    const sick = battle([member('a', water, 'noiseGuard')], [member('b', wood)])
    const rng = createRng(5)
    let caster = randomGenome(rng)
    while (!legalMoves(caster).includes('burn')) caster = randomGenome(rng)
    sick.teams[1].members[0]!.genome = caster
    lead(sick, 1).energy = MAX_ENERGY
    // Two turns instead of three, one of which has just passed.
    expect(lead(resolve(sick, [tackle, move('burn')], lucky).state, 0).ailment).toEqual({ kind: 'burn', turns: 1 })
  })

  it('does not touch the outcome of a battle while nobody has a trait', () => {
    const state = battle([member('a', fire)], [member('b', water)])
    expect(fired(resolve(state, [tackle, tackle], steady).events)).toEqual([])
  })
})

function legalMoves(genome: Genome): MoveId[] {
  return movesOf(genome, 25)
}
