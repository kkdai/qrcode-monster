export type ImpactTier = 'light' | 'normal' | 'heavy' | 'finish'

export interface ImpactInput {
  /** Damage divided by target's max HP (0..1+). */
  damageRatio: number
  /** Type effectiveness multiplier (<1 weak, 1 neutral, >1 super). */
  effectiveness: number
  crit: boolean
  /** True when this hit reduces target HP to 0. */
  ko: boolean
  /** Burn, hearth, pebble, or other minor chip damage: always capped at light. */
  minor?: boolean
}

export interface ImpactProfile {
  tier: ImpactTier
  /** Peak battlefield displacement in 360-wide logical pixels. */
  shakePx: number
  shakeMs: number
  /** Hit-stop freeze duration in ms (0 for light/normal, 60-90ms for heavy/finish). */
  hitStopMs: number
  /** Target recoil distance in logical pixels. */
  knockbackPx: number
  knockbackMs: number
  /** Target HP card horizontal shake amplitude in logical pixels. */
  cardShakePx: number
  cardShakeMs: number
  shockwave: boolean
  speedLines: boolean
  /** Haptic vibration duration in ms when supported, unmuted, and motion allowed. */
  vibrateMs: number
  sfx: 'hitLight' | 'hit' | 'super'
  duckMusic: boolean
  flashCount: number
}

export const IMPACT_TABLE: Readonly<Record<ImpactTier, ImpactProfile>> = {
  light: {
    tier: 'light',
    shakePx: 3,
    shakeMs: 120,
    hitStopMs: 0,
    knockbackPx: 7,
    knockbackMs: 120,
    cardShakePx: 2,
    cardShakeMs: 110,
    shockwave: false,
    speedLines: false,
    vibrateMs: 0,
    sfx: 'hitLight',
    duckMusic: false,
    flashCount: 1,
  },
  normal: {
    tier: 'normal',
    shakePx: 6,
    shakeMs: 180,
    hitStopMs: 0,
    knockbackPx: 12,
    knockbackMs: 160,
    cardShakePx: 4,
    cardShakeMs: 160,
    shockwave: false,
    speedLines: false,
    vibrateMs: 15,
    sfx: 'hit',
    duckMusic: false,
    flashCount: 2,
  },
  heavy: {
    tier: 'heavy',
    shakePx: 11,
    shakeMs: 260,
    hitStopMs: 65,
    knockbackPx: 18,
    knockbackMs: 200,
    cardShakePx: 6,
    cardShakeMs: 210,
    shockwave: true,
    speedLines: false,
    vibrateMs: 35,
    sfx: 'super',
    duckMusic: true,
    flashCount: 2,
  },
  finish: {
    tier: 'finish',
    shakePx: 14,
    shakeMs: 340,
    hitStopMs: 75,
    knockbackPx: 22,
    knockbackMs: 240,
    cardShakePx: 8,
    cardShakeMs: 250,
    shockwave: true,
    speedLines: true,
    vibrateMs: 60,
    sfx: 'super',
    duckMusic: true,
    flashCount: 2,
  },
}

export interface ImpactFlags {
  weak: boolean
  crit: boolean
  ko: boolean
}

export interface ImpactDecision extends ImpactFlags {
  tier: ImpactTier
  profile: ImpactProfile
}

export function impactFlagsOf(input: ImpactInput): ImpactFlags {
  return {
    weak: !input.minor && input.effectiveness > 1,
    crit: !input.minor && input.crit,
    ko: !input.minor && input.ko,
  }
}

export function classifyImpact(input: ImpactInput): ImpactTier {
  if (input.minor) return 'light'
  const { weak, crit, ko } = impactFlagsOf(input)
  if (ko) return 'finish'
  if (weak || crit || input.damageRatio >= 0.45) return 'heavy'
  if (input.effectiveness < 1 || input.damageRatio < 0.08) return 'light'
  return 'normal'
}

export function impactProfileOf(input: ImpactInput): ImpactProfile {
  return IMPACT_TABLE[classifyImpact(input)]
}

export function resolveImpact(input: ImpactInput): ImpactDecision {
  const flags = impactFlagsOf(input)
  const tier = classifyImpact(input)
  return { tier, profile: IMPACT_TABLE[tier], ...flags }
}

/**
 * Decaying directional oscillation: punches along (dirX, dirY) on impact
 * and smoothly damps to exact (0, 0) by durationMs.
 */
export function shakeOffset(
  elapsedMs: number,
  durationMs: number,
  amplitudePx: number,
  dirX: number,
  dirY: number,
): { x: number; y: number } {
  if (elapsedMs < 0 || elapsedMs >= durationMs || durationMs <= 0 || amplitudePx <= 0) {
    return { x: 0, y: 0 }
  }
  const p = elapsedMs / durationMs
  const decay = (1 - p) * Math.exp(-1.1 * p)
  const cycles = Math.max(2.5, durationMs / 55)
  const primary = Math.cos(p * cycles * Math.PI * 2)
  const cross = Math.sin(p * cycles * Math.PI * 2 * 1.37) * 0.42
  return {
    x: (dirX * primary - dirY * cross) * amplitudePx * decay,
    y: (dirY * primary + dirX * cross) * amplitudePx * decay,
  }
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

export function triggerHaptic(ms: number, muted: boolean, reducedMotion: boolean): boolean {
  if (ms <= 0 || muted || reducedMotion) return false
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false
  try {
    navigator.vibrate(ms)
    return true
  } catch {
    return false
  }
}
