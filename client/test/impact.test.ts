import { describe, expect, it } from 'vitest'
import { IMPACT_TABLE, classifyImpact, impactProfileOf, resolveImpact, shakeOffset, triggerHaptic } from '../src/ui/impact.ts'

describe('attack impact classification', () => {
  it('caps minor chip damage (burn, hearth, pebble) at light even on KO', () => {
    expect(classifyImpact({ damageRatio: 0.06, effectiveness: 1, crit: false, ko: false, minor: true })).toBe('light')
    expect(classifyImpact({ damageRatio: 0.5, effectiveness: 2, crit: true, ko: true, minor: true })).toBe('light')
  })

  it('classifies KO hits as finish', () => {
    expect(classifyImpact({ damageRatio: 0.1, effectiveness: 0.5, crit: false, ko: true })).toBe('finish')
    expect(classifyImpact({ damageRatio: 0.8, effectiveness: 2, crit: true, ko: true })).toBe('finish')
  })

  it('classifies super effective, crit, or high-ratio hits as heavy', () => {
    expect(classifyImpact({ damageRatio: 0.25, effectiveness: 1.5, crit: false, ko: false })).toBe('heavy')
    expect(classifyImpact({ damageRatio: 0.2, effectiveness: 1, crit: true, ko: false })).toBe('heavy')
    expect(classifyImpact({ damageRatio: 0.45, effectiveness: 1, crit: false, ko: false })).toBe('heavy')
  })

  it('classifies resisted or tiny hits as light, and standard hits as normal', () => {
    expect(classifyImpact({ damageRatio: 0.25, effectiveness: 0.5, crit: false, ko: false })).toBe('light')
    expect(classifyImpact({ damageRatio: 0.06, effectiveness: 1, crit: false, ko: false })).toBe('light')
    expect(classifyImpact({ damageRatio: 0.12, effectiveness: 1, crit: false, ko: false })).toBe('normal')
    expect(classifyImpact({ damageRatio: 0.25, effectiveness: 1, crit: false, ko: false })).toBe('normal')
    expect(classifyImpact({ damageRatio: 0.44, effectiveness: 1, crit: false, ko: false })).toBe('normal')
  })

  it('keeps weak (effectiveness > 1) and crit as two independent flags', () => {
    const weakOnly = resolveImpact({ damageRatio: 0.25, effectiveness: 1.5, crit: false, ko: false })
    expect(weakOnly.tier).toBe('heavy')
    expect(weakOnly.weak).toBe(true)
    expect(weakOnly.crit).toBe(false)

    const critOnly = resolveImpact({ damageRatio: 0.25, effectiveness: 1, crit: true, ko: false })
    expect(critOnly.tier).toBe('heavy')
    expect(critOnly.weak).toBe(false)
    expect(critOnly.crit).toBe(true)

    const both = resolveImpact({ damageRatio: 0.25, effectiveness: 1.5, crit: true, ko: false })
    expect(both.weak).toBe(true)
    expect(both.crit).toBe(true)

    const minor = resolveImpact({ damageRatio: 0.1, effectiveness: 1.5, crit: true, ko: true, minor: true })
    expect(minor.tier).toBe('light')
    expect(minor.weak).toBe(false)
    expect(minor.crit).toBe(false)
    expect(minor.ko).toBe(false)
  })

  it('enforces table invariants for shake, hit-stop, haptics, and ducking', () => {
    const { light, normal, heavy, finish } = IMPACT_TABLE
    expect(light.shakePx).toBeLessThan(normal.shakePx)
    expect(normal.shakePx).toBeLessThan(heavy.shakePx)
    expect(heavy.shakePx).toBeLessThan(finish.shakePx)

    expect(light.hitStopMs).toBe(0)
    expect(normal.hitStopMs).toBe(0)
    expect(heavy.hitStopMs).toBeGreaterThanOrEqual(60)
    expect(heavy.hitStopMs).toBeLessThanOrEqual(90)
    expect(finish.hitStopMs).toBeGreaterThanOrEqual(60)
    expect(finish.hitStopMs).toBeLessThanOrEqual(90)
    expect(finish.flashCount).toBeLessThanOrEqual(2)
    // Finish impact must stay within +150ms of the previous 220ms strong impact.
    const finishAwaitedMs = finish.hitStopMs + Math.min(265, Math.max(finish.shakeMs, finish.knockbackMs, finish.cardShakeMs))
    expect(finishAwaitedMs - 220).toBeLessThanOrEqual(150)

    expect(light.vibrateMs).toBe(0)
    expect(normal.vibrateMs).toBe(15)
    expect(heavy.vibrateMs).toBe(35)
    expect(finish.vibrateMs).toBe(60)

    expect(light.shockwave).toBe(false)
    expect(normal.shockwave).toBe(false)
    expect(heavy.shockwave).toBe(true)
    expect(finish.shockwave).toBe(true)
    expect(finish.speedLines).toBe(true)

    expect(light.duckMusic).toBe(false)
    expect(normal.duckMusic).toBe(false)
    expect(heavy.duckMusic).toBe(true)
    expect(finish.duckMusic).toBe(true)

    expect(impactProfileOf({ damageRatio: 0.3, effectiveness: 1, crit: false, ko: false })).toBe(normal)
  })
})

describe('damped shakeOffset and haptics', () => {
  it('punches on t=0, decays over time, and returns exact (0, 0) at end', () => {
    const start = shakeOffset(0, 200, 10, 1, 0)
    expect(start.x).toBeCloseTo(10, 4)
    expect(start.y).toBeCloseTo(0, 4)

    const earlyMag = Math.hypot(start.x, start.y)
    let lateMax = 0
    for (let t = 150; t < 200; t += 2) {
      const p = shakeOffset(t, 200, 10, 1, 0)
      lateMax = Math.max(lateMax, Math.hypot(p.x, p.y))
    }
    expect(lateMax).toBeLessThan(earlyMag * 0.35)

    expect(shakeOffset(200, 200, 10, 1, 0)).toEqual({ x: 0, y: 0 })
    expect(shakeOffset(250, 200, 10, 1, 0)).toEqual({ x: 0, y: 0 })
    expect(shakeOffset(-1, 200, 10, 1, 0)).toEqual({ x: 0, y: 0 })
  })

  it('skips haptics safely when muted, reducedMotion, or unsupported', () => {
    expect(triggerHaptic(0, false, false)).toBe(false)
    expect(triggerHaptic(35, true, false)).toBe(false)
    expect(triggerHaptic(35, false, true)).toBe(false)
    // Node test environment has no navigator.vibrate: must return false without throwing.
    expect(triggerHaptic(35, false, false)).toBe(false)
  })
})
