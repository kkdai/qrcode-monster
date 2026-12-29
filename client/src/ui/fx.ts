import type Phaser from 'phaser'
import type { Element } from '@qrm/shared'
import { canvasTexture, rect, stamp } from '../art/pixel.ts'
import { sound } from '../audio.ts'
import { HEIGHT, WIDTH, type BaseScene } from './base.ts'
import {
  IMPACT_TABLE,
  prefersReducedMotion,
  shakeOffset,
  triggerHaptic,
  type ImpactProfile,
  type ImpactTier,
} from './impact.ts'
import { ELEMENT_COLORS } from './monster-info.ts'
import type { WeakPlan, WeakStyle } from './weakness.ts'
import { label, wait } from './widgets.ts'

type Kind = Element | 'none' | 'heal'

const SHAPES: Record<Kind, [rows: string[], palette: Record<string, string>]> = {
  fire: [['...r...', '..ror..', '.rooor.', 'rooyoor', 'royyyor', '.royor.', '..rrr..'], { r: '#d8382a', o: '#ff8a2a', y: '#ffe45c' }],
  water: [['...b...', '..bwb..', '..bcb..', '.bccwb.', 'bcccccb', 'bcccccb', '.bbbbb.'], { b: '#1f6fc0', c: '#58c4f4', w: '#eaffff' }],
  electric: [['....yy.', '...yy..', '..yy...', '.yyyyy.', '...yy..', '..yy...', '.yy....'], { y: '#ffe63a' }],
  wood: [['.....gg', '...gggg', '..glgg.', '.gglgg.', '.glgg..', 'gggg...', 'd......'], { g: '#4aa84a', l: '#b8f070', d: '#2f6a30' }],
  none: [['...w...', '...w...', '..www..', 'wwwwwww', '..www..', '...w...', '...w...'], { w: '#ffffff' }],
  heal: [['.......', '..ggg..', '..gwg..', 'gggwggg', 'gwwwwwg', 'gggwggg', '..ggg..'], { g: '#2faa60', w: '#c8ffd8' }],
}

const WEAK_SHAPES: Record<Element, [rows: string[], palette: Record<string, string>]> = {
  fire: [
    ['...y...', '..ywy..', '.oywyo.', 'roywyor', 'rooyoor', '.roror.', '..rrr..'],
    { r: '#c82820', o: '#ff7a20', y: '#ffe048', w: '#fffbe0' },
  ],
  water: [
    ['...w...', '..cwc..', '.bcwcb.', 'bccwccb', 'bcccccb', '.bbbbb.', '..bbb..'],
    { b: '#1860b8', c: '#48c8ff', w: '#f2ffff' },
  ],
  electric: [
    ['...w...', '..ywy..', '.yywyy.', 'wwwywww', '.yywyy.', '..ywy..', '...w...'],
    { y: '#ffe428', w: '#ffffff' },
  ],
  wood: [
    ['.....ll', '...llgl', '..lgggl', '.ggdgg.', 'ggdgg..', 'dgg....', 'd......'],
    { d: '#225e28', g: '#46b248', l: '#d4ff78' },
  ],
}

function particle(scene: Phaser.Scene, kind: Kind) {
  const [rows, palette] = SHAPES[kind]
  return canvasTexture(scene, `fx:${kind}`, 7, 7, (ctx) => stamp(ctx, rows, palette))
}

function weakParticle(scene: Phaser.Scene, element: Element) {
  const [rows, palette] = WEAK_SHAPES[element]
  return canvasTexture(scene, `fx:weak:${element}`, 7, 7, (ctx) => stamp(ctx, rows, palette))
}

/** Each element moves differently: fire rises, water splashes and falls, sparks jitter, leaves swirl. */
const MOTION: Record<Kind, Phaser.Types.GameObjects.Particles.ParticleEmitterConfig> = {
  fire: { speed: { min: 30, max: 110 }, angle: { min: 230, max: 310 }, gravityY: -120, lifespan: 600, scale: { start: 3, end: 0.5 }, quantity: 22 },
  water: { speed: { min: 90, max: 220 }, angle: { min: 200, max: 340 }, gravityY: 520, lifespan: 650, scale: { start: 2.6, end: 1 }, quantity: 24 },
  electric: { speed: { min: 160, max: 320 }, lifespan: 260, scale: { min: 1.5, max: 3.5 }, rotate: { min: -40, max: 40 }, quantity: 20 },
  wood: { speed: { min: 50, max: 150 }, gravityY: 110, lifespan: 800, scale: { start: 2.6, end: 1 }, rotate: { start: 0, end: 540 }, quantity: 16 },
  none: { speed: { min: 100, max: 180 }, lifespan: 260, scale: { start: 3, end: 0 }, quantity: 10 },
  heal: { speed: { min: 20, max: 60 }, angle: { min: 250, max: 290 }, gravityY: -60, lifespan: 700, scale: { start: 2.4, end: 1 }, quantity: 14 },
}

export function burst(
  scene: Phaser.Scene,
  x: number,
  y: number,
  kind: Kind,
  depth = 20,
  parent?: Phaser.GameObjects.Container,
) {
  const { quantity, ...config } = MOTION[kind]
  const emitter = scene.add.particles(x, y, particle(scene, kind), { ...config, emitting: false }).setDepth(depth)
  if (parent) parent.add(emitter)
  emitter.explode(quantity as number)
  scene.time.delayedCall(1000, () => {
    if (emitter.active) emitter.destroy()
  })
}

/** Distinct procedural pixel-art elemental bursts for weakness styles A and D. */
export function weakElementalBurst(
  scene: Phaser.Scene,
  cx: number,
  cy: number,
  element: Element,
  intensity = 1,
  parent?: Phaser.GameObjects.Container,
) {
  const tex = weakParticle(scene, element)
  const qty = (base: number) => Math.max(8, Math.round(base * intensity))

  if (element === 'fire') {
    // Rising pixel flame columns + intense upward ember burst.
    const g = scene.add.graphics().setDepth(23)
    if (parent) parent.add(g)
    const state = { p: 0 }
    const draw = () => {
      if (!g.active) return
      g.clear()
      const alpha = Math.max(0, 1 - state.p * 0.95)
      const rise = state.p * 52 * intensity
      for (const [ox, delay, w] of [
        [-24, 0.08, 12],
        [0, 0, 16],
        [24, 0.12, 12],
      ] as const) {
        const lp = Math.max(0, Math.min(1, (state.p - delay) / (1 - delay)))
        if (lp <= 0) continue
        const h = (18 + 34 * Math.sin(lp * Math.PI)) * intensity
        const bx = cx + ox - w / 2
        const by = cy + 28 - rise * 0.6 - h
        g.fillStyle(0xd8382a, alpha * 0.85).fillRect(bx, by, w, h)
        g.fillStyle(0xff8a2a, alpha * 0.92).fillRect(bx + 2, by + 4, w - 4, Math.max(4, h - 6))
        g.fillStyle(0xfff4a8, alpha).fillRect(bx + 4, by + 8, Math.max(2, w - 8), Math.max(4, h - 14))
      }
    }
    draw()
    scene.tweens.add({
      targets: state,
      p: 1,
      duration: 310,
      ease: 'Quad.out',
      onUpdate: draw,
      onComplete: () => {
        if (g.active) g.destroy()
      },
    })
    const emitter = scene.add
      .particles(cx, cy + 16, tex, {
        speed: { min: 70, max: 190 },
        angle: { min: 235, max: 305 },
        gravityY: -180,
        lifespan: 460,
        scale: { start: 3.2 * intensity, end: 0.6 },
        emitting: false,
      })
      .setDepth(24)
    if (parent) parent.add(emitter)
    emitter.explode(qty(20))
    scene.time.delayedCall(600, () => {
      if (emitter.active) emitter.destroy()
    })
    return
  }

  if (element === 'water') {
    // Pressurized twin splash wave crests + expanding cyan-white ripples + arching droplets.
    const g = scene.add.graphics().setDepth(23)
    if (parent) parent.add(g)
    const state = { p: 0 }
    const draw = () => {
      if (!g.active) return
      g.clear()
      const alpha = Math.max(0, 1 - state.p)
      const spread = (14 + state.p * 52) * intensity
      const arch = Math.sin(state.p * Math.PI) * 26 * intensity
      // Horizontal splash wave crests sweeping left & right.
      for (const dir of [-1, 1] as const) {
        g.fillStyle(0x1f6fc0, alpha * 0.85).fillRect(cx + dir * spread - 10, cy - arch, 20, 10)
        g.fillStyle(0x58c4f4, alpha * 0.92).fillRect(cx + dir * spread - 8, cy - arch - 4, 16, 8)
        g.fillStyle(0xeaffff, alpha).fillRect(cx + dir * spread - 5, cy - arch - 6, 10, 4)
      }
      g.lineStyle(3, 0x58c4f4, alpha * 0.9).strokeEllipse(cx, cy + 18, spread * 1.9, spread * 0.55)
      g.lineStyle(2, 0xeaffff, alpha * 0.8).strokeEllipse(cx, cy + 18, spread * 1.35, spread * 0.38)
    }
    draw()
    scene.tweens.add({
      targets: state,
      p: 1,
      duration: 310,
      ease: 'Quad.out',
      onUpdate: draw,
      onComplete: () => {
        if (g.active) g.destroy()
      },
    })
    const emitter = scene.add
      .particles(cx, cy, tex, {
        speed: { min: 120, max: 260 },
        angle: { min: 195, max: 345 },
        gravityY: 560,
        lifespan: 500,
        scale: { start: 3 * intensity, end: 1 },
        emitting: false,
      })
      .setDepth(24)
    if (parent) parent.add(emitter)
    emitter.explode(qty(22))
    scene.time.delayedCall(650, () => {
      if (emitter.active) emitter.destroy()
    })
    return
  }

  if (element === 'electric') {
    // Jagged diagonal pixel lightning bolt + forked arcs + star sparks.
    const g = scene.add.graphics().setDepth(24)
    if (parent) parent.add(g)
    const state = { p: 0 }
    const pts: Array<[number, number]> = [
      [cx - 34 * intensity, cy - 68 * intensity],
      [cx - 10 * intensity, cy - 34 * intensity],
      [cx - 22 * intensity, cy - 16 * intensity],
      [cx + 6 * intensity, cy + 4 * intensity],
      [cx - 8 * intensity, cy + 20 * intensity],
      [cx + 26 * intensity, cy + 44 * intensity],
    ]
    const draw = () => {
      if (!g.active) return
      g.clear()
      const alpha = Math.max(0, 1 - state.p)
      const jitter = state.p < 0.45 ? (state.p * 10) % 2 < 1 ? 2 : -2 : 0
      g.lineStyle(7 * intensity, 0xffe63a, alpha * 0.9)
      for (let i = 0; i < pts.length - 1; i++) {
        g.lineBetween(pts[i]![0] + jitter, pts[i]![1], pts[i + 1]![0] - jitter, pts[i + 1]![1])
      }
      g.lineStyle(3 * intensity, 0xffffff, alpha)
      for (let i = 0; i < pts.length - 1; i++) {
        g.lineBetween(pts[i]![0] + jitter, pts[i]![1], pts[i + 1]![0] - jitter, pts[i + 1]![1])
      }
      // Side forks.
      g.lineStyle(3 * intensity, 0xffe63a, alpha * 0.85)
      g.lineBetween(pts[1]![0], pts[1]![1], pts[1]![0] + 28 * intensity, pts[1]![1] - 12 * intensity)
      g.lineBetween(pts[3]![0], pts[3]![1], pts[3]![0] - 32 * intensity, pts[3]![1] + 14 * intensity)
    }
    draw()
    scene.tweens.add({
      targets: state,
      p: 1,
      duration: 240,
      ease: 'Quad.out',
      onUpdate: draw,
      onComplete: () => {
        if (g.active) g.destroy()
      },
    })
    const emitter = scene.add
      .particles(cx, cy, tex, {
        speed: { min: 170, max: 340 },
        lifespan: 260,
        scale: { start: 2.8 * intensity, end: 0.6 },
        rotate: { min: -45, max: 45 },
        emitting: false,
      })
      .setDepth(24)
    if (parent) parent.add(emitter)
    emitter.explode(qty(18))
    scene.time.delayedCall(450, () => {
      if (emitter.active) emitter.destroy()
    })
    return
  }

  // Wood: spiraling razor pixel leaf vortex + emerald-lime slash arcs.
  const g = scene.add.graphics().setDepth(23)
  if (parent) parent.add(g)
  const state = { p: 0 }
  const draw = () => {
    if (!g.active) return
    g.clear()
    const alpha = Math.max(0, 1 - state.p)
    const r = (16 + state.p * 44) * intensity
    const baseAngle = state.p * Math.PI * 2.1
    for (let i = 0; i < 6; i++) {
      const a = baseAngle + (i * Math.PI) / 3
      const lx = cx + Math.cos(a) * r
      const ly = cy + Math.sin(a) * r * 0.72
      g.fillStyle(0x2f6a30, alpha * 0.85).fillRect(lx - 5, ly - 5, 10, 10)
      g.fillStyle(0x4aa84a, alpha * 0.95).fillRect(lx - 4, ly - 4, 8, 8)
      g.fillStyle(0xd4ff78, alpha).fillRect(lx - 2, ly - 2, 4, 4)
    }
    // Crisp diagonal slash arcs.
    g.lineStyle(4, 0xb8f070, alpha * 0.9)
    g.lineBetween(cx - r * 0.9, cy + r * 0.55, cx + r * 0.9, cy - r * 0.55)
    g.lineStyle(2, 0xe8ffd0, alpha)
    g.lineBetween(cx - r * 0.75, cy - r * 0.45, cx + r * 0.75, cy + r * 0.45)
  }
  draw()
  scene.tweens.add({
    targets: state,
    p: 1,
    duration: 320,
    ease: 'Quad.out',
    onUpdate: draw,
    onComplete: () => {
      if (g.active) g.destroy()
    },
  })
  const emitter = scene.add
    .particles(cx, cy, tex, {
      speed: { min: 90, max: 200 },
      gravityY: 60,
      lifespan: 520,
      scale: { start: 3 * intensity, end: 0.8 },
      rotate: { start: 0, end: 540 },
      emitting: false,
    })
    .setDepth(24)
  if (parent) parent.add(emitter)
  emitter.explode(qty(18))
  scene.time.delayedCall(650, () => {
    if (emitter.active) emitter.destroy()
  })
}

/** Crisp 4-point golden-white pixel starburst distinguishing critical hits. */
export function critStarFlare(
  scene: Phaser.Scene,
  cx: number,
  cy: number,
  parent?: Phaser.GameObjects.Container,
) {
  const g = scene.add.graphics().setDepth(25)
  if (parent) parent.add(g)
  const state = { p: 0 }
  const draw = () => {
    if (!g.active) return
    g.clear()
    const alpha = Math.max(0, 1 - state.p)
    const arm = 18 + state.p * 36
    const thin = 5 + state.p * 4
    g.fillStyle(0xffb830, alpha * 0.9)
      .fillRect(cx - arm, cy - thin / 2, arm * 2, thin)
      .fillRect(cx - thin / 2, cy - arm, thin, arm * 2)
    g.fillStyle(0xffffff, alpha)
      .fillRect(cx - arm * 0.72, cy - 2, arm * 1.44, 4)
      .fillRect(cx - 2, cy - arm * 0.72, 4, arm * 1.44)
  }
  draw()
  scene.tweens.add({
    targets: state,
    p: 1,
    duration: 240,
    ease: 'Quad.out',
    onUpdate: draw,
    onComplete: () => {
      if (g.active) g.destroy()
    },
  })
}

export interface RectBounds {
  x: number
  y: number
  w: number
  h: number
  text: string
}

export function popNumber(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  color: number,
  scale = 1,
): RectBounds {
  const number = label(scene, x, y, text, { size: Math.round(24 * scale), color, align: 'center', stroke: 0x1b1630 })
    .setOrigin(0.5)
    .setDepth(30)
    .setScale(1.8)
  const bounds: RectBounds = {
    x: x - number.width / 2,
    y: y - number.height / 2,
    w: number.width,
    h: number.height,
    text,
  }
  scene.tweens.add({ targets: number, scale: 1, duration: 160, ease: 'Back.out' })
  scene.tweens.add({ targets: number, y: y - 34, alpha: 0, delay: 520, duration: 320, onComplete: () => number.destroy() })
  return bounds
}

export interface CalloutHandle {
  bounds: RectBounds
  destroy(): void
}

/** Big trilingual weakness callout on the UI layer (never zooms or shakes, clamped clear of HUD & edges). */
export function spawnWeakCallout(
  scene: Phaser.Scene,
  text: string,
  anchor: { x: number; y: number; maxWidth: number },
  size: number,
  color: number,
  durationMs: number,
  onDone?: () => void,
): CalloutHandle {
  const txt = label(scene, anchor.x, anchor.y, text, { size, color, align: 'center', stroke: 0x1b1630 })
    .setOrigin(0.5)
    .setDepth(32)
  txt.setStroke('#1b1630', 5)
  const fitScale = txt.width > anchor.maxWidth ? anchor.maxWidth / txt.width : 1
  const renderedW = txt.width * fitScale
  const renderedH = txt.height * fitScale
  const clampedX = Math.max(10 + renderedW / 2, Math.min(WIDTH - 10 - renderedW / 2, anchor.x))
  txt.setPosition(clampedX, anchor.y)

  const bounds: RectBounds = {
    x: clampedX - renderedW / 2,
    y: anchor.y - renderedH / 2,
    w: renderedW,
    h: renderedH,
    text,
  }

  let alive = true
  const destroy = () => {
    if (!alive) return
    alive = false
    scene.tweens.killTweensOf(txt)
    if (txt.active) txt.destroy()
    onDone?.()
  }

  txt.setScale(fitScale * 1.45)
  scene.tweens.add({
    targets: txt,
    scale: fitScale,
    duration: Math.min(110, Math.round(durationMs * 0.2)),
    ease: 'Back.out',
  })
  scene.tweens.add({
    targets: txt,
    alpha: 0,
    y: anchor.y - 8,
    delay: Math.max(120, durationMs - 140),
    duration: 140,
    onComplete: destroy,
  })

  return { bounds, destroy }
}

export interface ImpactRecord {
  tier: ImpactTier
  weak: boolean
  crit: boolean
  weakStyle: WeakStyle
  weakHitIndex: number
  zoom: number
  shakePx: number
  hitStopMs: number
  vibrateMs: number
  reducedMotion: boolean
}

export interface ImpactOptions {
  profile: ImpactProfile
  weak?: boolean
  crit?: boolean
  weakPlan?: WeakPlan
  weakHitIndex?: number
  stage?: Phaser.GameObjects.Container
  dimOverlay?: Phaser.GameObjects.Rectangle
  card?: Phaser.GameObjects.Container
  element?: Element | 'none'
  dirX?: number
  dirY?: number
  homeX?: number
  homeY?: number
  homeScale?: number
  centre?: [number, number]
  onCrackBar?: (durationMs: number) => void
  isCancelled?: () => boolean
  onRecord?: (record: ImpactRecord) => void
}

function spawnShockwave(
  scene: Phaser.Scene,
  cx: number,
  cy: number,
  color: number,
  finish: boolean,
  parent?: Phaser.GameObjects.Container,
) {
  const g = scene.add.graphics().setDepth(22)
  if (parent) parent.add(g)
  const state = { p: 0 }
  const maxR = finish ? 78 : 60
  const draw = () => {
    if (!g.active) return
    g.clear()
    const r = 10 + (maxR - 10) * state.p
    const alpha = Math.max(0, 1 - state.p)
    g.lineStyle(finish ? 5 : 4, color, alpha * 0.92).strokeCircle(cx, cy, r)
    g.lineStyle(2, 0xffffff, alpha * 0.78).strokeCircle(cx, cy, r * 0.72)
  }
  draw()
  scene.tweens.add({
    targets: state,
    p: 1,
    duration: finish ? 290 : 230,
    ease: 'Quad.out',
    onUpdate: draw,
    onComplete: () => {
      if (g.active) g.destroy()
    },
  })
}

function spawnSpeedLines(
  scene: Phaser.Scene,
  cx: number,
  cy: number,
  color: number,
  parent?: Phaser.GameObjects.Container,
) {
  const g = scene.add.graphics().setDepth(21)
  if (parent) parent.add(g)
  const rays = 12
  const state = { p: 0 }
  const draw = () => {
    if (!g.active) return
    g.clear()
    const alpha = Math.max(0, 1 - state.p)
    const inner = 24 + state.p * 28
    const outer = 68 + state.p * 54
    for (let i = 0; i < rays; i++) {
      const angle = (i / rays) * Math.PI * 2 + 0.14
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      g.lineStyle(i % 2 === 0 ? 3 : 2, i % 2 === 0 ? color : 0xffffff, alpha * 0.85)
      g.lineBetween(cx + cos * inner, cy + sin * inner, cx + cos * outer, cy + sin * outer)
    }
  }
  draw()
  scene.tweens.add({
    targets: state,
    p: 1,
    duration: 240,
    ease: 'Quad.out',
    onUpdate: draw,
    onComplete: () => {
      if (g.active) g.destroy()
    },
  })
}

/**
 * Unified attack hit feedback: white flash, directional recoil, damped battlefield shake,
 * weakness zoom/dim/elemental bursts/chain strike, HP card jitter, hit-stop, and haptics.
 */
export async function impact(
  scene: Phaser.Scene,
  target: Phaser.GameObjects.Image,
  spec: boolean | ImpactOptions,
) {
  const options: ImpactOptions =
    typeof spec === 'boolean' ? { profile: spec ? IMPACT_TABLE.heavy : IMPACT_TABLE.normal } : spec
  const {
    profile,
    weak = false,
    crit = false,
    weakPlan,
    weakHitIndex = 0,
    stage,
    dimOverlay,
    card,
    element = 'none',
    dirX = 0.86,
    dirY = -0.51,
    homeX = target.x,
    homeY = target.y,
    homeScale = target.scaleX,
    centre = [homeX, homeY - homeScale * 22],
    onCrackBar,
    isCancelled,
    onRecord,
  } = options

  const reduced = prefersReducedMotion()
  const cancelled = () => Boolean(isCancelled?.()) || !scene.scene.isActive() || !target.active

  const activeWeak = Boolean(weakPlan?.active)
  const effectiveHitStopMs = reduced
    ? 0
    : activeWeak && weakPlan!.hitStopMs > 0
      ? weakPlan!.hitStopMs
      : profile.hitStopMs
  const effectiveShakePx = reduced
    ? 0
    : Math.round(profile.shakePx * (activeWeak ? weakPlan!.shakeScale : 1) * 10) / 10
  const effectiveZoom = reduced || !activeWeak ? 1 : weakPlan!.zoom
  const effectiveZoomMs = reduced || !activeWeak ? 0 : weakPlan!.zoomMs

  onRecord?.({
    tier: profile.tier,
    weak,
    crit,
    weakStyle: weakPlan?.style ?? 'off',
    weakHitIndex,
    zoom: effectiveZoom,
    shakePx: effectiveShakePx,
    hitStopMs: effectiveHitStopMs,
    vibrateMs: reduced ? 0 : profile.vibrateMs,
    reducedMotion: reduced,
  })

  triggerHaptic(profile.vibrateMs, sound.muted, reduced)

  const restoreAll = (stopStage: boolean) => {
    if (stopStage && stage?.active) {
      scene.tweens.killTweensOf(stage)
      stage.setScale(1).setPosition(0, 0)
    }
    if (stopStage && dimOverlay?.active) {
      scene.tweens.killTweensOf(dimOverlay)
      dimOverlay.setAlpha(0)
    }
    if (card?.active) {
      scene.tweens.killTweensOf(card)
      card.setPosition(0, 0)
    }
    if (target.active) {
      target.clearTint()
      if (target.visible) {
        target.setPosition(homeX, homeY).setScale(homeScale)
      }
    }
  }

  // Style C two-stage chain strike: quick light snap before the main heavy blow.
  if (activeWeak && weakPlan!.chainStrike && !reduced) {
    target.setTintFill(0xffffff)
    if (stage?.active) {
      stage.setPosition(dirX * 3.5, dirY * 3.5)
    }
    if (target.active) {
      target.setPosition(homeX + dirX * 6, homeY + dirY * 6)
    }
    await wait(scene, Math.max(40, weakPlan!.chainDelayMs))
    if (cancelled()) {
      restoreAll(true)
      return
    }
    if (stage?.active) stage.setPosition(0, 0)
    if (target.active) target.clearTint().setPosition(homeX, homeY)
  }

  target.setTintFill(0xffffff)

  // Gentle background dim (single smooth fade, photosensitive-safe, preserved in reduced-motion).
  let dimTween: Phaser.Tweens.Tween | null = null
  if (activeWeak && dimOverlay?.active && weakPlan!.dimAlpha > 0 && weakPlan!.dimMs > 0) {
    scene.tweens.killTweensOf(dimOverlay)
    dimOverlay.setAlpha(weakPlan!.dimAlpha)
    dimTween = scene.tweens.add({
      targets: dimOverlay,
      alpha: 0,
      delay: Math.max(30, Math.round(weakPlan!.dimMs * 0.42)),
      duration: Math.max(60, Math.round(weakPlan!.dimMs * 0.58)),
      ease: 'Quad.out',
      onComplete: () => {
        if (dimOverlay.active) dimOverlay.setAlpha(0)
      },
    })
  }

  // Hit-stop freezes active motion briefly for heavy, weakness, and finishing blows.
  if (!reduced && effectiveHitStopMs > 0) {
    scene.tweens.pauseAll()
    let timerId: number | undefined
    const onShutdown = () => {
      if (timerId !== undefined) window.clearTimeout(timerId)
      if (scene.sys && scene.tweens) scene.tweens.resumeAll()
    }
    scene.events.once('shutdown', onShutdown)
    try {
      await new Promise<void>((done) => {
        timerId = window.setTimeout(() => done(), effectiveHitStopMs)
      })
    } finally {
      scene.events.off('shutdown', onShutdown)
      if (scene.sys && scene.tweens) scene.tweens.resumeAll()
    }
    if (cancelled()) {
      dimTween?.stop()
      restoreAll(true)
      return
    }
  }

  // Elemental weakness burst and crit star flare (preserved under reduced-motion).
  if (activeWeak && weakPlan!.elementalBurst && element !== 'none') {
    weakElementalBurst(scene, centre[0], centre[1], element, weakPlan!.intensityScale, stage)
  }
  if (crit || weakPlan?.critFlare) {
    critStarFlare(scene, centre[0], centre[1], stage)
  }
  if (activeWeak && weakPlan!.barCrack && weakPlan!.barCrackMs > 0) {
    onCrackBar?.(weakPlan!.barCrackMs)
  }

  const activeTweens: Phaser.Tweens.Tween[] = []
  let stageTween: Phaser.Tweens.Tween | null = null
  const cleanupTweens = (stopStage: boolean) => {
    for (const tw of activeTweens.splice(0)) tw.stop()
    if (stopStage) {
      stageTween?.stop()
      stageTween = null
      dimTween?.stop()
      dimTween = null
    }
    restoreAll(stopStage)
  }

  const stageDurationMs = Math.max(profile.shakeMs, effectiveZoomMs)

  if (!reduced) {
    const color = ELEMENT_COLORS[element]
    if (profile.shockwave) spawnShockwave(scene, centre[0], centre[1], color, profile.tier === 'finish', stage)
    if (profile.speedLines) spawnSpeedLines(scene, centre[0], centre[1], color, stage)

    // Unified battlefield transform: composes zoom pivot around target with damped directional shake.
    if (stage && (effectiveShakePx > 0 || effectiveZoom > 1) && stageDurationMs > 0) {
      const applyStageTransform = (t: number) => {
        if (!stage.active || cancelled()) return
        let s = 1
        if (effectiveZoom > 1 && effectiveZoomMs > 0 && t < effectiveZoomMs) {
          const zp = t / effectiveZoomMs
          const ease = zp < 0.25 ? zp / 0.25 : 1 - (zp - 0.25) / 0.75
          s = 1 + (effectiveZoom - 1) * Math.max(0, Math.min(1, ease))
        }
        const off = shakeOffset(t, profile.shakeMs, effectiveShakePx, dirX, dirY)
        const px = centre[0] * (1 - s)
        const py = centre[1] * (1 - s)
        stage.setScale(s).setPosition(px + off.x, py + off.y)
      }
      applyStageTransform(0)
      const state = { t: 0 }
      stageTween = scene.tweens.add({
        targets: state,
        t: stageDurationMs,
        duration: stageDurationMs,
        onUpdate: () => applyStageTransform(state.t),
        onComplete: () => {
          if (stage.active) stage.setScale(1).setPosition(0, 0)
        },
      })
    }

    // Target recoil away from attacker and elastic bounce back to exact home pose.
    const kbPx = Math.round(profile.knockbackPx * (activeWeak ? weakPlan!.intensityScale : 1))
    if (kbPx > 0 && profile.knockbackMs > 0) {
      const outMs = Math.round(profile.knockbackMs * 0.36)
      const backMs = Math.max(40, profile.knockbackMs - outMs)
      activeTweens.push(
        scene.tweens.add({
          targets: target,
          x: homeX + dirX * kbPx,
          y: homeY + dirY * kbPx,
          scaleX: homeScale * 0.92,
          scaleY: homeScale * 1.08,
          duration: outMs,
          ease: 'Quad.out',
          onComplete: () => {
            if (!target.active || cancelled()) return
            activeTweens.push(
              scene.tweens.add({
                targets: target,
                x: homeX,
                y: homeY,
                scaleX: homeScale,
                scaleY: homeScale,
                duration: backMs,
                ease: 'Back.out',
                onComplete: () => {
                  if (target.active) target.setPosition(homeX, homeY).setScale(homeScale)
                },
              }),
            )
          },
        }),
      )
    }

    // Subtle damped horizontal jitter on the target's HP card only.
    if (card && profile.cardShakePx > 0 && profile.cardShakeMs > 0) {
      const initialCard = shakeOffset(0, profile.cardShakeMs, profile.cardShakePx, 1, 0)
      card.setPosition(Math.round(initialCard.x), 0)
      const state = { t: 0 }
      activeTweens.push(
        scene.tweens.add({
          targets: state,
          t: profile.cardShakeMs,
          duration: profile.cardShakeMs,
          onUpdate: () => {
            if (!card.active || cancelled()) return
            const off = shakeOffset(state.t, profile.cardShakeMs, profile.cardShakePx, 1, 0)
            card.setPosition(Math.round(off.x), 0)
          },
          onComplete: () => {
            if (card.active) card.setPosition(0, 0)
          },
        }),
      )
    }
  }

  // White flash cadence runs under both full and reduced motion (max 2 flashes, never full-screen).
  const startAt = performance.now()
  for (let i = 0; i < profile.flashCount; i++) {
    if (cancelled()) {
      cleanupTweens(true)
      return
    }
    if (i > 0) target.setTintFill(0xffffff)
    await wait(scene, 55)
    if (cancelled()) {
      cleanupTweens(true)
      return
    }
    target.clearTint()
    if (i + 1 < profile.flashCount) await wait(scene, 45)
  }

  if (!reduced) {
    // Keep total impact duration within budget (<= +150ms for finish, <= +200ms for weakness vs Phase 1).
    const maxAwait = activeWeak && weakPlan!.zoomMs > 265 ? Math.min(310, weakPlan!.zoomMs) : 265
    const settleMs = Math.min(maxAwait, Math.max(stageDurationMs, profile.knockbackMs, profile.cardShakeMs))
    const elapsed = performance.now() - startAt
    const remain = Math.max(0, settleMs - elapsed)
    if (remain > 8 && !cancelled()) {
      await wait(scene, remain)
    }
  }

  cleanupTweens(cancelled() || stageDurationMs <= 265)
}

/** Flashes, then closes the screen with interlocking bars before the battle scene appears. */
export async function encounterTransition(scene: BaseScene) {
  sound.play('encounter')
  const flash = scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0xffffff).setOrigin(0).setDepth(300).setAlpha(0)
  await new Promise<void>((done) => scene.tweens.add({ targets: flash, alpha: 0.9, yoyo: true, repeat: 2, duration: 80, onComplete: () => done() }))
  const rows = 10
  const bars = Array.from({ length: rows }, (_, row) =>
    scene.add.rectangle(row % 2 ? WIDTH : -WIDTH, (row * HEIGHT) / rows, WIDTH, HEIGHT / rows + 1, 0x140f2a).setOrigin(0).setDepth(301),
  )
  await new Promise<void>((done) => scene.tweens.add({ targets: bars, x: 0, duration: 330, ease: 'Quad.in', onComplete: () => done() }))
}

/** A square of QR-like modules, used by the capture and evolution effects. */
export function qrTexture(scene: Phaser.Scene) {
  return canvasTexture(scene, 'fx:qr', 21, 21, (ctx) => {
    let seed = 11
    for (let y = 0; y < 21; y++) {
      for (let x = 0; x < 21; x++) {
        seed = (seed * 1103515245 + 12345) % 2147483648
        if ((seed >> 16) & 1) rect(ctx, '#ffe27a', x, y, 1, 1)
      }
    }
    for (const [x, y] of [[0, 0], [14, 0], [0, 14]] as const) {
      ctx.clearRect(x, y, 7, 7)
      rect(ctx, '#ffe27a', x, y, 7, 7)
      ctx.clearRect(x + 1, y + 1, 5, 5)
      rect(ctx, '#ffe27a', x + 2, y + 2, 3, 3)
    }
  })
}
