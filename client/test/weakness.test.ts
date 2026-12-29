import { describe, expect, it } from 'vitest'
import { IMPACT_TABLE } from '../src/ui/impact.ts'
import { WEAK_TABLE, calloutAnchor, computeWeakPlan, resolveWeakStyle } from '../src/ui/weakness.ts'

describe('weakness style resolution and parameter table', () => {
  it('defaults to hybrid d in production and ignores ?weak= without e2e/dev override', () => {
    expect(resolveWeakStyle('', false)).toBe('d')
    expect(resolveWeakStyle('?weak=a', false)).toBe('d')
    expect(resolveWeakStyle('?weak=b', false)).toBe('d')
    expect(resolveWeakStyle('?weak=c', false)).toBe('d')
    expect(resolveWeakStyle('?weak=off', false)).toBe('d')
  })

  it('allows ?weak=off|before|a|b|c|d when override is permitted', () => {
    expect(resolveWeakStyle('?e2e', true)).toBe('d')
    expect(resolveWeakStyle('?e2e&weak=off', true)).toBe('off')
    expect(resolveWeakStyle('?e2e&weak=before', true)).toBe('off')
    expect(resolveWeakStyle('?e2e&weak=a', true)).toBe('a')
    expect(resolveWeakStyle('?e2e&weak=b', true)).toBe('b')
    expect(resolveWeakStyle('?e2e&weak=c', true)).toBe('c')
    expect(resolveWeakStyle('?e2e&weak=d', true)).toBe('d')
    expect(resolveWeakStyle('?e2e&weak=invalid', true)).toBe('d')
  })

  it('configures hybrid d as A elemental + B dim/callout with softer ~1.06x zoom', () => {
    const { a, b, c, d, off } = WEAK_TABLE
    expect(off.zoom).toBe(1)
    expect(off.callout).toBe(false)

    expect(a.elementalBurst).toBe(true)
    expect(a.elementalSfx).toBe(true)
    expect(a.zoom).toBe(1)

    expect(b.zoom).toBeCloseTo(1.12, 2)
    expect(b.hitStopMs).toBe(120)
    expect(b.callout).toBe(true)
    expect(b.dimAlpha).toBeGreaterThan(0)
    expect(b.replacesEffStrongText).toBe(true)

    expect(c.chainStrike).toBe(true)
    expect(c.barCrack).toBe(true)
    expect(c.numberScale).toBeGreaterThan(1.2)

    expect(d.elementalBurst).toBe(true)
    expect(d.elementalSfx).toBe(true)
    expect(d.zoom).toBeCloseTo(1.06, 2)
    expect(d.zoom).toBeLessThan(b.zoom)
    expect(d.callout).toBe(true)
    expect(d.dimAlpha).toBeGreaterThan(0)
    expect(d.replacesEffStrongText).toBe(true)
  })
})

describe('weakness execution plan', () => {
  it('distinguishes normal, crit, weak, weak+crit, and weak+ko', () => {
    const normal = computeWeakPlan({
      style: 'd',
      weak: false,
      crit: false,
      ko: false,
      element: 'water',
      defenderSide: 'foe',
      weakHitIndex: 0,
      reducedMotion: false,
    })
    const critOnly = computeWeakPlan({
      style: 'd',
      weak: false,
      crit: true,
      ko: false,
      element: 'water',
      defenderSide: 'foe',
      weakHitIndex: 0,
      reducedMotion: false,
    })
    const weakOnly = computeWeakPlan({
      style: 'd',
      weak: true,
      crit: false,
      ko: false,
      element: 'water',
      defenderSide: 'foe',
      weakHitIndex: 1,
      reducedMotion: false,
    })
    const weakCrit = computeWeakPlan({
      style: 'd',
      weak: true,
      crit: true,
      ko: false,
      element: 'water',
      defenderSide: 'foe',
      weakHitIndex: 1,
      reducedMotion: false,
    })
    const weakKo = computeWeakPlan({
      style: 'd',
      weak: true,
      crit: false,
      ko: true,
      element: 'water',
      defenderSide: 'foe',
      weakHitIndex: 1,
      reducedMotion: false,
    })

    expect(normal.active).toBe(false)
    expect(normal.critFlare).toBe(false)
    expect(normal.numberColor).toBe(0xffffff)

    expect(critOnly.active).toBe(false)
    expect(critOnly.critFlare).toBe(true)
    expect(critOnly.callout).toBe(false)
    expect(critOnly.numberColor).not.toBe(normal.numberColor)

    expect(weakOnly.active).toBe(true)
    expect(weakOnly.critFlare).toBe(false)
    expect(weakOnly.calloutKey).toBe('weakSpot')
    expect(weakOnly.elementalSfx).toBe('weakWater')
    expect(weakOnly.zoom).toBeCloseTo(1.06, 3)

    expect(weakCrit.active).toBe(true)
    expect(weakCrit.critFlare).toBe(true)
    expect(weakCrit.calloutKey).toBe('weakCrit')
    expect(weakCrit.numberColor).not.toBe(weakOnly.numberColor)
    expect(weakCrit.zoom).toBeGreaterThan(weakOnly.zoom)
    expect(weakCrit.numberScale).toBeGreaterThan(weakOnly.numberScale)

    expect(weakKo.active).toBe(true)
    expect(weakKo.numberScale).toBeGreaterThan(weakOnly.numberScale)
    // KO also pairs with IMPACT_TABLE.finish (speedLines + larger shockwave).
    expect(IMPACT_TABLE.finish.speedLines).toBe(true)
  })

  it('compresses durations by half from the 3rd weakness hit onward in the same battle', () => {
    const first = computeWeakPlan({
      style: 'd',
      weak: true,
      crit: false,
      ko: false,
      element: 'fire',
      defenderSide: 'foe',
      weakHitIndex: 1,
      reducedMotion: false,
    })
    const second = computeWeakPlan({
      style: 'd',
      weak: true,
      crit: false,
      ko: false,
      element: 'fire',
      defenderSide: 'foe',
      weakHitIndex: 2,
      reducedMotion: false,
    })
    const third = computeWeakPlan({
      style: 'd',
      weak: true,
      crit: false,
      ko: false,
      element: 'fire',
      defenderSide: 'foe',
      weakHitIndex: 3,
      reducedMotion: false,
    })

    expect(first.timeScale).toBe(1)
    expect(second.timeScale).toBe(1)
    expect(third.timeScale).toBe(0.5)
    expect(third.hitStopMs).toBe(Math.round(first.hitStopMs * 0.5))
    expect(third.zoomMs).toBe(Math.round(first.zoomMs * 0.5))
    expect(third.calloutMs).toBe(Math.round(first.calloutMs * 0.5))
  })

  it('scales intensity to ~70% and shrinks callout when the player takes a weakness hit', () => {
    const onFoe = computeWeakPlan({
      style: 'd',
      weak: true,
      crit: false,
      ko: false,
      element: 'electric',
      defenderSide: 'foe',
      weakHitIndex: 1,
      reducedMotion: false,
    })
    const onYou = computeWeakPlan({
      style: 'd',
      weak: true,
      crit: false,
      ko: false,
      element: 'electric',
      defenderSide: 'you',
      weakHitIndex: 1,
      reducedMotion: false,
    })

    expect(onYou.intensityScale).toBeCloseTo(0.7, 3)
    expect(onYou.zoom - 1).toBeCloseTo((onFoe.zoom - 1) * 0.7, 4)
    expect(onYou.dimAlpha).toBeCloseTo(onFoe.dimAlpha * 0.7, 4)
    expect(onYou.calloutSize).toBeLessThan(onFoe.calloutSize)
    expect(onYou.calloutKey).toBe('weakSpot')
  })

  it('disables zoom and hit-stop under reducedMotion while preserving elemental burst, dim, and callout', () => {
    const reduced = computeWeakPlan({
      style: 'd',
      weak: true,
      crit: false,
      ko: false,
      element: 'wood',
      defenderSide: 'foe',
      weakHitIndex: 1,
      reducedMotion: true,
    })
    expect(reduced.zoom).toBe(1)
    expect(reduced.zoomMs).toBe(0)
    expect(reduced.hitStopMs).toBe(0)
    expect(reduced.elementalBurst).toBe(true)
    expect(reduced.callout).toBe(true)
    expect(reduced.dimAlpha).toBeGreaterThan(0)
  })

  it('keeps total style d weakness duration within +200ms of Phase 1 weakness hit', () => {
    const phase1WeakTotal = 325 + 700 // Phase 1 heavy impact + 700ms effStrong narration
    const plan = computeWeakPlan({
      style: 'd',
      weak: true,
      crit: false,
      ko: false,
      element: 'water',
      defenderSide: 'foe',
      weakHitIndex: 1,
      reducedMotion: false,
    })
    const newWeakTotal = plan.hitStopMs + Math.min(310, plan.zoomMs) + (plan.replacesEffStrongText ? 420 : 700)
    expect(newWeakTotal - phase1WeakTotal).toBeLessThanOrEqual(200)
  })

  it('anchors callout clear of message box and HP cards on 360x640 and 390x844', () => {
    for (const [foeDrop, youDrop] of [
      [0, 0],
      [49, 140],
    ] as const) {
      const foeAnchor = calloutAnchor('foe', foeDrop, youDrop)
      expect(foeAnchor.y).toBeGreaterThan(150) // well below message box & foe card
      expect(foeAnchor.y + 20).toBeLessThan(youDrop + 342) // well above player HP card

      const youAnchor = calloutAnchor('you', foeDrop, youDrop)
      expect(youAnchor.y).toBeGreaterThan(230) // clear of top HUD & left badges
      expect(youAnchor.x + youAnchor.maxWidth / 2).toBeLessThanOrEqual(178) // left of player HP card
    }
  })
})
