import { describe, expect, it } from 'vitest'
import {
  COOKIE_MAX_USES,
  COOKIE_MULTIPLIER,
  COOKIE_TURNS,
  ITEM_PRICES,
  PEBBLE_RATIO,
  STARTERS,
  activeOf,
  catchChance,
  createBattle,
  createRng,
  itemUnlocked,
  legalActions,
  moveOf,
  resolve,
  statsOf,
  upgradeSave,
  type BattleState,
  type TeamInit,
} from '../src/index.ts'

const steady = () => 0.5
const tackle = { type: 'move', move: 'tackle' } as const

function wildBattle(
  overrides: {
    myLevel?: number
    myHp?: number
    myItems?: TeamInit['items']
    myGear?: TeamInit['members'][number]['gear']
    foeGenome?: string
    foeLevel?: number
    foeHp?: number
    foeTrait?: TeamInit['members'][number]['trait']
    foeGear?: TeamInit['members'][number]['gear']
    captureBlock?: BattleState['captureBlock']
    kind?: BattleState['kind']
    sureCapture?: boolean
  } = {},
) {
  return createBattle({
    kind: overrides.kind ?? 'wild',
    captureBlock: overrides.captureBlock ?? null,
    ...(overrides.sureCapture ? { sureCapture: true } : {}),
    teams: [
      {
        name: 'me',
        items: overrides.myItems ?? { pebble: 5, cookie: 3, capsule: 5, capsulePlus: 2, potion: 2, tonic: 2 },
        members: [
          {
            id: 'm1',
            genome: STARTERS.fire,
            level: overrides.myLevel ?? 10,
            ...(overrides.myHp !== undefined ? { hp: overrides.myHp } : {}),
            ...(overrides.myGear ? { gear: overrides.myGear } : {}),
          },
          { id: 'm2', genome: STARTERS.water, level: overrides.myLevel ?? 10 },
        ],
      },
      {
        name: 'wild',
        ai: true,
        members: [
          {
            id: 'f1',
            genome: overrides.foeGenome ?? STARTERS.wood,
            level: overrides.foeLevel ?? 10,
            ...(overrides.foeHp !== undefined ? { hp: overrides.foeHp } : {}),
            ...(overrides.foeTrait !== undefined ? { trait: overrides.foeTrait } : {}),
            ...(overrides.foeGear ? { gear: overrides.foeGear } : {}),
          },
        ],
      },
    ],
  })
}

describe('pebble', () => {
  it('deals 15% of foe max HP (floored, min 1), always leaves at least 1 HP, and lets foe act', () => {
    const state = wildBattle({ foeLevel: 20 })
    const foeMax = statsOf(STARTERS.wood, 20).hp
    const expected = Math.max(1, Math.floor(foeMax * PEBBLE_RATIO))

    const step = resolve(state, [{ type: 'pebble' }, tackle], steady)
    expect(step.state.teams[0].items.pebble).toBe(4)
    expect(activeOf(step.state.teams[1]).hp).toBe(foeMax - expected)
    expect(step.events).toContainEqual({ type: 'pebble', side: 1, amount: expected, hp: foeMax - expected })
    // Opponent still acts normally.
    expect(step.events.some((e) => e.type === 'move' && e.side === 1)).toBe(true)

    // Leaves at least 1 HP when foe HP is lower than pebble damage.
    const low = wildBattle({ foeLevel: 20, foeHp: 3 })
    const lowStep = resolve(low, [{ type: 'pebble' }, tackle], steady)
    expect(activeOf(lowStep.state.teams[1]).hp).toBe(1)
    expect(lowStep.events).toContainEqual({ type: 'pebble', side: 1, amount: 2, hp: 1 })
    // Now at 1 HP: pebble is no longer legal.
    expect(legalActions(lowStep.state, 0)).not.toContainEqual({ type: 'pebble' })
  })

  it('ignores level/atk, shields, traits, and gear, and does not trigger or consume them', () => {
    // Same foe at Lv.25 with zip/reflector/sturdy/bubbleWrap/spikyCase and an active shield.
    const make = (myLevel: number) => {
      const s = wildBattle({
        myLevel,
        foeLevel: 25,
        foeHp: 20, // Below 1/3 HP so zip would normally trigger, and below 20% for bandaid.
        foeTrait: 'zip',
        foeGear: 'bubbleWrap',
      })
      activeOf(s.teams[1]).buff = { kind: 'shield', turns: 3 }
      return s
    }
    const lowAtk = resolve(make(2), [{ type: 'pebble' }, tackle], steady)
    const highAtk = resolve(make(50), [{ type: 'pebble' }, tackle], steady)
    const foeMax = statsOf(STARTERS.wood, 25).hp
    const expected = Math.floor(foeMax * PEBBLE_RATIO)

    expect(activeOf(lowAtk.state.teams[1]).hp).toBe(20 - expected)
    expect(activeOf(highAtk.state.teams[1]).hp).toBe(20 - expected)
    // Shield is still intact and neither trait nor gear fired.
    expect(activeOf(highAtk.state.teams[1]).buff?.kind).toBe('shield')
    expect(highAtk.events.some((e) => e.type === 'trait' || e.type === 'gear')).toBe(false)
  })

  it('is refused when foe HP is 1 or outside capturable wild battles', () => {
    expect(legalActions(wildBattle({ foeHp: 1 }), 0)).not.toContainEqual({ type: 'pebble' })
    expect(legalActions(wildBattle({ captureBlock: 'already_caught' }), 0)).not.toContainEqual({ type: 'pebble' })
    expect(legalActions(wildBattle({ captureBlock: 'storage_full' }), 0)).not.toContainEqual({ type: 'pebble' })
    expect(legalActions(wildBattle({ kind: 'trainer' }), 0)).not.toContainEqual({ type: 'pebble' })
    expect(legalActions(wildBattle({ kind: 'pvp' }), 0)).not.toContainEqual({ type: 'pebble' })
    expect(legalActions(wildBattle({ kind: 'raid' }), 0)).not.toContainEqual({ type: 'pebble' })
  })
})

describe('cookie', () => {
  it('distracts the wild foe for 3 turns (including use turn), blocks re-feeding while eating, and caps at 2 per battle', () => {
    let state = wildBattle({ myLevel: 10, foeLevel: 10, myItems: { cookie: 3, pebble: 5, potion: 2, capsule: 2 } })
    const startMyHp = activeOf(state.teams[0]).hp

    // Turn 1: feed cookie #1 -> foe does not move, ends turn with 2 turns left.
    const t1 = resolve(state, [{ type: 'cookie' }, tackle], steady)
    state = t1.state
    expect(state.teams[0].items.cookie).toBe(2)
    expect(state.cookieTurns).toBe(COOKIE_TURNS - 1)
    expect(state.cookiesUsed).toBe(1)
    expect(activeOf(state.teams[0]).hp).toBe(startMyHp)
    expect(t1.events.some((e) => e.type === 'move' && e.side === 1)).toBe(false)
    expect(legalActions(state, 0)).not.toContainEqual({ type: 'cookie' })

    // Turn 2: pebble does NOT interrupt; foe still does not move, ends turn with 1 turn left.
    const t2 = resolve(state, [{ type: 'pebble' }, tackle], steady)
    state = t2.state
    expect(state.cookieTurns).toBe(1)
    expect(activeOf(state.teams[0]).hp).toBe(startMyHp)
    expect(t2.events).toContainEqual({ type: 'eating', side: 1 })
    expect(t2.events.some((e) => e.type === 'move' && e.side === 1)).toBe(false)
    expect(legalActions(state, 0)).not.toContainEqual({ type: 'cookie' })

    // Turn 3: switch does NOT interrupt; foe still does not move, finishes eating at end of turn.
    const t3 = resolve(state, [{ type: 'switch', index: 1 }, tackle], steady)
    state = t3.state
    expect(state.cookieTurns).toBe(0)
    expect(t3.events).toContainEqual({ type: 'cookieEnd', side: 1, interrupted: false })
    expect(t3.events.some((e) => e.type === 'move' && e.side === 1)).toBe(false)

    // Turn 4: foe is done eating -> cookie #2 is legal again; if not fed, foe attacks normally.
    expect(legalActions(state, 0)).toContainEqual({ type: 'cookie' })
    const t4 = resolve(state, [{ type: 'pebble' }, tackle], steady)
    expect(t4.events.some((e) => e.type === 'move' && e.side === 1)).toBe(true)

    // Feed cookie #2, let it expire -> 3rd cookie is blocked by per-battle cap (2).
    state = resolve(t4.state, [{ type: 'cookie' }, tackle], steady).state
    expect(state.cookiesUsed).toBe(COOKIE_MAX_USES)
    state = resolve(state, [{ type: 'pebble' }, tackle], steady).state
    state = resolve(state, [{ type: 'pebble' }, tackle], steady).state
    expect(state.cookieTurns).toBe(0)
    expect(state.teams[0].items.cookie).toBe(1)
    expect(legalActions(state, 0)).not.toContainEqual({ type: 'cookie' })
  })

  it('interrupts immediately when the player uses any move, letting even a faster or slower foe act that round', () => {
    // Case 1: foe is much faster (Lv.30 vs Lv.5) -> player uses tackle, still interrupts before moves so foe acts!
    let state = wildBattle({ myLevel: 5, foeLevel: 30, myItems: { cookie: 2 } })
    state = resolve(state, [{ type: 'cookie' }, tackle], steady).state
    expect(state.cookieTurns).toBe(2)

    const interrupted = resolve(state, [tackle, tackle], steady)
    expect(interrupted.state.cookieTurns).toBe(0)
    expect(interrupted.events).toContainEqual({ type: 'cookieEnd', side: 1, interrupted: true })
    expect(interrupted.events.some((e) => e.type === 'move' && e.side === 1)).toBe(true)

    // Case 2: non-damaging support move (power 0) also interrupts.
    let s2 = wildBattle({ myLevel: 20, foeLevel: 10, myItems: { cookie: 2 } })
    s2 = resolve(s2, [{ type: 'cookie' }, tackle], steady).state
    const supportMove = activeOf(s2.teams[0]).moves.find((m) => moveOf(m).power === 0)
    expect(supportMove).toBeDefined()
    activeOf(s2.teams[0]).energy = 5
    const step = resolve(s2, [{ type: 'move', move: supportMove! }, tackle], steady)
    expect(step.state.cookieTurns).toBe(0)
    expect(step.events).toContainEqual({ type: 'cookieEnd', side: 1, interrupted: true })
    expect(step.events.some((e) => e.type === 'move' && e.side === 1)).toBe(true)
  })

  it('does not get interrupted by potion or capsule miss', () => {
    let state = wildBattle({ myLevel: 10, myHp: 10, foeLevel: 10, myItems: { cookie: 1, potion: 1, capsule: 2 } })
    state = resolve(state, [{ type: 'cookie' }, tackle], steady).state
    // Potion on turn 2: still eating.
    state = resolve(state, [{ type: 'potion' }, tackle], steady).state
    expect(state.cookieTurns).toBe(1)
    // Missed capsule on turn 3 (roll=0.99 guarantees miss): foe still doesn't attack, finishes at end of turn.
    const missStep = resolve(state, [{ type: 'capsule' }, tackle], () => 0.99)
    expect(missStep.state.phase.type).toBe('choose')
    expect(missStep.state.threwCapsule).toBe(true)
    expect(missStep.events.some((e) => e.type === 'move' && e.side === 1)).toBe(false)
    expect(missStep.state.cookieTurns).toBe(0)
  })

  it('multiplies catch rate by 1.3x, stacking with ailment and capsulePlus up to the 0.95 cap', () => {
    const state = wildBattle({ foeLevel: 10, myItems: { cookie: 1, capsule: 2, capsulePlus: 2 } })
    const foe = activeOf(state.teams[1])
    const max = statsOf(foe.genome, foe.level).hp
    const base = catchChance(foe.genome, foe.hp, max, false, 1)
    const boosted = catchChance(foe.genome, foe.hp, max, false, COOKIE_MULTIPLIER)
    expect(boosted).toBeGreaterThan(base)

    // Roll right between base and boosted: fails without cookie, succeeds with cookie!
    const midRoll = (base + boosted) / 2
    const withoutCookie = resolve(state, [{ type: 'capsule' }, tackle], () => midRoll)
    expect(withoutCookie.state.phase.type).toBe('choose')

    const eating = resolve(state, [{ type: 'cookie' }, tackle], steady).state
    const withCookie = resolve(eating, [{ type: 'capsule' }, tackle], () => midRoll)
    expect(withCookie.state.phase).toEqual({ type: 'over', winner: 0, reason: 'caught' })

    // Even with cookie + ailment + capsulePlus on a 1-HP common monster, roll 0.96 still misses (0.95 cap).
    const capState = wildBattle({ foeLevel: 10, foeHp: 1, myItems: { cookie: 1, capsulePlus: 1 } })
    activeOf(capState.teams[1]).ailment = { kind: 'paralyze', turns: 3 }
    const capEating = resolve(capState, [{ type: 'cookie' }, tackle], steady).state
    const cappedMiss = resolve(capEating, [{ type: 'capsulePlus' }, tackle], () => 0.96)
    expect(cappedMiss.state.phase.type).toBe('choose')
    const cappedHit = resolve(capEating, [{ type: 'capsulePlus' }, tackle], () => 0.94)
    expect(cappedHit.state.phase).toEqual({ type: 'over', winner: 0, reason: 'caught' })
  })

  it('is refused outside capturable wild battles', () => {
    expect(legalActions(wildBattle({ captureBlock: 'already_caught' }), 0)).not.toContainEqual({ type: 'cookie' })
    expect(legalActions(wildBattle({ captureBlock: 'storage_full' }), 0)).not.toContainEqual({ type: 'cookie' })
    expect(legalActions(wildBattle({ kind: 'trainer' }), 0)).not.toContainEqual({ type: 'cookie' })
    expect(legalActions(wildBattle({ kind: 'pvp' }), 0)).not.toContainEqual({ type: 'cookie' })
    expect(legalActions(wildBattle({ kind: 'raid' }), 0)).not.toContainEqual({ type: 'cookie' })
  })
})

describe('shop prices and save upgrade for catch items', () => {
  it('prices pebble at 20 and cookie at 120 and unlocks both from the start', () => {
    expect(ITEM_PRICES.pebble).toBe(20)
    expect(ITEM_PRICES.cookie).toBe(120)
    expect(itemUnlocked({ trainersBeaten: [] }, 'pebble')).toBe(true)
    expect(itemUnlocked({ trainersBeaten: [] }, 'cookie')).toBe(true)
  })

  it('grants 5 pebbles once to legacy saves without pebble, preserves explicit counts (including 0), and keeps scans intact', () => {
    const genome = 'ab'.repeat(32)
    const legacy = {
      id: 'a'.repeat(32),
      tokenHash: 'hash',
      name: 'Mei',
      coins: 100,
      items: { potion: 2, capsule: 4 },
      party: ['m1'],
      monsters: { m1: { id: 'm1', genome: STARTERS.fire, level: 5, exp: 0, hp: 20, caughtAt: 1 } },
      scans: { [genome]: { caught: false, lastDay: '2026-12-20' } },
      daily: { day: '2026-12-20', scans: 1, pvp: 0 },
      trainersBeaten: [],
      pvp: { wins: 0, losses: 0 },
      createdAt: 1,
    }
    const once = upgradeSave(legacy)
    expect(once.items.pebble).toBe(5)
    expect(once.items.cookie).toBe(0)
    expect(once.scans[genome]).toEqual({ caught: false, lastDay: '2026-12-20' })
    expect(upgradeSave(once)).toEqual(once)

    // Explicit 0 pebbles stays 0; explicit counts stay unchanged.
    const zeroed = upgradeSave({ ...once, items: { ...once.items, pebble: 0, cookie: 2 } })
    expect(zeroed.items.pebble).toBe(0)
    expect(zeroed.items.cookie).toBe(2)

    // Positive scan misses survive upgrade; invalid or zero misses are dropped without touching caught/lastDay.
    const withMisses = upgradeSave({
      ...once,
      scans: {
        [genome]: { caught: false, lastDay: '2026-12-20', misses: 2 },
        [STARTERS.water]: { caught: true, lastDay: '2026-12-21', misses: 0 },
        [STARTERS.wood]: { caught: false, lastDay: '2026-12-22', misses: -3 },
      },
    })
    expect(withMisses.scans[genome]).toEqual({ caught: false, lastDay: '2026-12-20', misses: 2 })
    expect(withMisses.scans[STARTERS.water]).toEqual({ caught: true, lastDay: '2026-12-21' })
    expect(withMisses.scans[STARTERS.wood]).toEqual({ caught: false, lastDay: '2026-12-22' })
  })

  it('keeps battle randomness deterministic when catch items are unused', () => {
    const rngA = createRng(42)
    const rngB = createRng(42)
    const a = resolve(wildBattle({ myItems: { capsule: 1 } }), [tackle, tackle], rngA)
    const b = resolve(wildBattle({ myItems: { capsule: 1, pebble: 0, cookie: 0 } }), [tackle, tackle], rngB)
    expect(a.events).toEqual(b.events)
  })
})
