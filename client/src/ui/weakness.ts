import type { Element } from '@qrm/shared'

export type WeakStyle = 'off' | 'a' | 'b' | 'c' | 'd'

export interface WeakStyleProfile {
  style: WeakStyle
  /** Procedural pixel burst shapes & motion per element (A, D). */
  elementalBurst: boolean
  /** Dedicated elemental weakness SFX layer (A, D). */
  elementalSfx: boolean
  /** Battlefield zoom scale during hit (1 = disabled; 1.12 for B, 1.06 for D). */
  zoom: number
  zoomMs: number
  /** Background dim overlay alpha behind sprites (0 = disabled). */
  dimAlpha: number
  dimMs: number
  /** Hit-stop duration in ms (0 = defer to IMPACT_TABLE). */
  hitStopMs: number
  /** Show big trilingual callout text on screen (B, D). */
  callout: boolean
  /** Base logical font size when hitting foe. */
  calloutSize: number
  calloutMs: number
  /** Two-stage light -> heavy chain strike (C). */
  chainStrike: boolean
  chainDelayMs: number
  /** Multiplier applied to the popped damage number scale. */
  numberScale: number
  /** Flash a pixel crack across the target HP bar before draining (C). */
  barCrack: boolean
  barCrackMs: number
  /** Suppress the redundant 700ms effStrong message-box wait when callout replaces it. */
  replacesEffStrongText: boolean
  /** Multiplier applied to battlefield shake amplitude. */
  shakeScale: number
}

/**
 * Centralized weakness feedback parameter table (separate from IMPACT_TABLE).
 * Production defaults to hybrid style `d`; tune intensity solely via this table.
 */
export const WEAK_TABLE: Readonly<Record<WeakStyle, WeakStyleProfile>> = {
  off: {
    style: 'off',
    elementalBurst: false,
    elementalSfx: false,
    zoom: 1,
    zoomMs: 0,
    dimAlpha: 0,
    dimMs: 0,
    hitStopMs: 0,
    callout: false,
    calloutSize: 0,
    calloutMs: 0,
    chainStrike: false,
    chainDelayMs: 0,
    numberScale: 1,
    barCrack: false,
    barCrackMs: 0,
    replacesEffStrongText: false,
    shakeScale: 1,
  },
  a: {
    style: 'a',
    elementalBurst: true,
    elementalSfx: true,
    zoom: 1,
    zoomMs: 0,
    dimAlpha: 0,
    dimMs: 0,
    hitStopMs: 80,
    callout: false,
    calloutSize: 0,
    calloutMs: 0,
    chainStrike: false,
    chainDelayMs: 0,
    numberScale: 1.12,
    barCrack: false,
    barCrackMs: 0,
    replacesEffStrongText: false,
    shakeScale: 1.08,
  },
  b: {
    style: 'b',
    elementalBurst: false,
    elementalSfx: false,
    zoom: 1.12,
    zoomMs: 340,
    dimAlpha: 0.34,
    dimMs: 340,
    hitStopMs: 120,
    callout: true,
    calloutSize: 28,
    calloutMs: 640,
    chainStrike: false,
    chainDelayMs: 0,
    numberScale: 1.12,
    barCrack: false,
    barCrackMs: 0,
    replacesEffStrongText: true,
    shakeScale: 1.1,
  },
  c: {
    style: 'c',
    elementalBurst: false,
    elementalSfx: false,
    zoom: 1,
    zoomMs: 0,
    dimAlpha: 0,
    dimMs: 0,
    hitStopMs: 65,
    callout: false,
    calloutSize: 0,
    calloutMs: 0,
    chainStrike: true,
    chainDelayMs: 90,
    numberScale: 1.32,
    barCrack: true,
    barCrackMs: 220,
    replacesEffStrongText: false,
    shakeScale: 1.2,
  },
  d: {
    style: 'd',
    elementalBurst: true,
    elementalSfx: true,
    zoom: 1.06,
    zoomMs: 290,
    dimAlpha: 0.26,
    dimMs: 290,
    hitStopMs: 95,
    callout: true,
    calloutSize: 26,
    calloutMs: 600,
    chainStrike: false,
    chainDelayMs: 0,
    numberScale: 1.16,
    barCrack: false,
    barCrackMs: 0,
    replacesEffStrongText: true,
    shakeScale: 1.1,
  },
}

const VALID_OVERRIDES: Record<string, WeakStyle> = {
  off: 'off',
  before: 'off',
  a: 'a',
  b: 'b',
  c: 'c',
  d: 'd',
}

/** Resolves active weakness style. Production always defaults to `d`; `?weak=` only works under `?e2e` or DEV. */
export function resolveWeakStyle(search: string, allowOverride: boolean): WeakStyle {
  if (!allowOverride) return 'd'
  const raw = new URLSearchParams(search).get('weak')?.toLowerCase() ?? ''
  return VALID_OVERRIDES[raw] ?? 'd'
}

export function currentWeakStyle(): WeakStyle {
  if (typeof location === 'undefined') return 'd'
  const params = new URLSearchParams(location.search)
  const allow = params.has('e2e') || Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV)
  return resolveWeakStyle(location.search, allow)
}

export interface WeakPlanInput {
  style: WeakStyle
  weak: boolean
  crit: boolean
  ko: boolean
  element: Element | 'none'
  defenderSide: 'foe' | 'you'
  /** 1-based count of weakness hits in the current battle (3+ compresses durations by half). */
  weakHitIndex: number
  reducedMotion: boolean
}

export interface WeakPlan {
  active: boolean
  style: WeakStyle
  element: Element | 'none'
  /** Intensity multiplier: 0.7 when player is hit, +12% on weak+crit. */
  intensityScale: number
  /** Duration multiplier: 0.5 from the 3rd weakness hit onward in the same battle. */
  timeScale: number
  elementalBurst: boolean
  elementalSfx: 'weakFire' | 'weakWater' | 'weakElectric' | 'weakWood' | null
  zoom: number
  zoomMs: number
  dimAlpha: number
  dimMs: number
  hitStopMs: number
  callout: boolean
  calloutKey: 'weakSpot' | 'weakCrit' | null
  calloutSize: number
  calloutMs: number
  chainStrike: boolean
  chainDelayMs: number
  barCrack: boolean
  barCrackMs: number
  replacesEffStrongText: boolean
  shakeScale: number
  numberScale: number
  numberColor: number
  critFlare: boolean
}

const WEAK_SFX_BY_ELEMENT: Record<Element, 'weakFire' | 'weakWater' | 'weakElectric' | 'weakWood'> = {
  fire: 'weakFire',
  water: 'weakWater',
  electric: 'weakElectric',
  wood: 'weakWood',
}

/**
 * Computes exact per-hit weakness & crit execution parameters.
 * Guarantees normal, crit, weak, weak+crit, and weak+ko each have distinct visuals and timing.
 */
export function computeWeakPlan(input: WeakPlanInput): WeakPlan {
  const { style, weak, crit, ko, element, defenderSide, weakHitIndex, reducedMotion } = input
  const profile = WEAK_TABLE[style]
  const active = weak && style !== 'off'

  // Distinct damage-number colors for all 5 combinations.
  let numberColor = 0xffffff
  let numberScale = 1
  if (weak && crit) {
    numberColor = 0xff922b
    numberScale = active ? Math.max(1.24, profile.numberScale * 1.08) : 1.15
  } else if (weak && ko) {
    numberColor = 0xffe066
    numberScale = active ? Math.max(1.22, profile.numberScale * 1.06) : 1.1
  } else if (weak) {
    numberColor = 0xffe066
    numberScale = active ? profile.numberScale : 1
  } else if (crit) {
    numberColor = 0xffd23c
    numberScale = 1.14
  } else if (ko) {
    numberColor = 0xffd23c
    numberScale = 1.08
  }

  if (!active) {
    return {
      active: false,
      style,
      element,
      intensityScale: 1,
      timeScale: 1,
      elementalBurst: false,
      elementalSfx: null,
      zoom: 1,
      zoomMs: 0,
      dimAlpha: 0,
      dimMs: 0,
      hitStopMs: 0,
      callout: false,
      calloutKey: null,
      calloutSize: 0,
      calloutMs: 0,
      chainStrike: false,
      chainDelayMs: 0,
      barCrack: false,
      barCrackMs: 0,
      replacesEffStrongText: false,
      shakeScale: 1,
      numberScale,
      numberColor,
      critFlare: crit,
    }
  }

  const sideScale = defenderSide === 'you' ? 0.7 : 1
  const critBoost = crit ? 1.12 : 1
  const intensityScale = sideScale * critBoost
  const timeScale = weakHitIndex >= 3 ? 0.5 : 1

  const zoomDelta = (profile.zoom - 1) * intensityScale
  const zoom = reducedMotion ? 1 : 1 + zoomDelta
  const zoomMs = reducedMotion ? 0 : Math.round(profile.zoomMs * timeScale)
  const dimAlpha = Math.min(0.45, profile.dimAlpha * sideScale * (crit ? 1.08 : 1))
  const dimMs = Math.round(profile.dimMs * timeScale)
  const hitStopMs = reducedMotion ? 0 : Math.round(profile.hitStopMs * timeScale)
  const calloutSize = Math.max(18, Math.round(profile.calloutSize * (defenderSide === 'you' ? 0.78 : 1)))
  const calloutMs = Math.round(profile.calloutMs * timeScale)
  const chainStrike = !reducedMotion && profile.chainStrike
  const chainDelayMs = chainStrike ? Math.round(profile.chainDelayMs * timeScale) : 0
  const barCrack = profile.barCrack
  const barCrackMs = barCrack ? Math.round(profile.barCrackMs * timeScale) : 0
  const elementalSfx = profile.elementalSfx && element !== 'none' ? WEAK_SFX_BY_ELEMENT[element] : null

  return {
    active: true,
    style,
    element,
    intensityScale,
    timeScale,
    elementalBurst: profile.elementalBurst && element !== 'none',
    elementalSfx,
    zoom,
    zoomMs,
    dimAlpha,
    dimMs,
    hitStopMs,
    callout: profile.callout,
    calloutKey: profile.callout ? (crit ? 'weakCrit' : 'weakSpot') : null,
    calloutSize,
    calloutMs,
    chainStrike,
    chainDelayMs,
    barCrack,
    barCrackMs,
    replacesEffStrongText: profile.replacesEffStrongText,
    shakeScale: 1 + (profile.shakeScale - 1) * sideScale * (crit ? 1.15 : 1),
    numberScale,
    numberColor,
    critFlare: crit,
  }
}

/**
 * Safe logical anchor for the weakness callout text so it never overlaps
 * the top message box, either HP card, badges, or the popped damage number.
 */
export function calloutAnchor(
  defenderSide: 'foe' | 'you',
  foeDrop: number,
  youDrop: number,
): { x: number; y: number; maxWidth: number } {
  if (defenderSide === 'foe') {
    // Open band right below foe's platform (foeDrop + 242) and above player HP card (youDrop + 342).
    return { x: 256, y: foeDrop + 266, maxWidth: 176 }
  }
  // Open band above player's head, clear of left badges (<= 230), damage number (~310..358), and player HP card (x >= 178).
  return { x: 96, y: youDrop + 252, maxWidth: 158 }
}
