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

function particle(scene: Phaser.Scene, kind: Kind) {
  const [rows, palette] = SHAPES[kind]
  return canvasTexture(scene, `fx:${kind}`, 7, 7, (ctx) => stamp(ctx, rows, palette))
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

export function popNumber(scene: Phaser.Scene, x: number, y: number, text: string, color: number) {
  const number = label(scene, x, y, text, { size: 24, color, align: 'center', stroke: 0x1b1630 }).setOrigin(0.5).setDepth(30).setScale(1.8)
  scene.tweens.add({ targets: number, scale: 1, duration: 160, ease: 'Back.out' })
  scene.tweens.add({ targets: number, y: y - 34, alpha: 0, delay: 520, duration: 320, onComplete: () => number.destroy() })
}

export interface ImpactRecord {
  tier: ImpactTier
  weak: boolean
  crit: boolean
  shakePx: number
  hitStopMs: number
  vibrateMs: number
  reducedMotion: boolean
}

export interface ImpactOptions {
  profile: ImpactProfile
  weak?: boolean
  crit?: boolean
  stage?: Phaser.GameObjects.Container
  card?: Phaser.GameObjects.Container
  element?: Element | 'none'
  dirX?: number
  dirY?: number
  homeX?: number
  homeY?: number
  homeScale?: number
  centre?: [number, number]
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
 * HP card jitter, optional hit-stop, element shockwave/speed lines, and haptics.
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
    stage,
    card,
    element = 'none',
    dirX = 0.86,
    dirY = -0.51,
    homeX = target.x,
    homeY = target.y,
    homeScale = target.scaleX,
    centre = [homeX, homeY - homeScale * 22],
    isCancelled,
    onRecord,
  } = options

  const reduced = prefersReducedMotion()
  const cancelled = () => Boolean(isCancelled?.()) || !scene.scene.isActive() || !target.active

  onRecord?.({
    tier: profile.tier,
    weak,
    crit,
    shakePx: reduced ? 0 : profile.shakePx,
    hitStopMs: reduced ? 0 : profile.hitStopMs,
    vibrateMs: reduced ? 0 : profile.vibrateMs,
    reducedMotion: reduced,
  })

  triggerHaptic(profile.vibrateMs, sound.muted, reduced)
  target.setTintFill(0xffffff)

  const restore = () => {
    if (stage?.active) {
      scene.tweens.killTweensOf(stage)
      stage.setPosition(0, 0)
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

  // Hit-stop freezes active motion briefly for heavy and finishing blows.
  if (!reduced && profile.hitStopMs > 0) {
    scene.tweens.pauseAll()
    let timerId: number | undefined
    const onShutdown = () => {
      if (timerId !== undefined) window.clearTimeout(timerId)
      if (scene.sys && scene.tweens) scene.tweens.resumeAll()
    }
    scene.events.once('shutdown', onShutdown)
    try {
      await new Promise<void>((done) => {
        timerId = window.setTimeout(() => done(), profile.hitStopMs)
      })
    } finally {
      scene.events.off('shutdown', onShutdown)
      if (scene.sys && scene.tweens) scene.tweens.resumeAll()
    }
    if (cancelled()) {
      restore()
      return
    }
  }

  const activeTweens: Phaser.Tweens.Tween[] = []
  let stageTween: Phaser.Tweens.Tween | null = null
  const cleanupTweens = (stopStage: boolean) => {
    for (const tw of activeTweens.splice(0)) tw.stop()
    if (stopStage) {
      stageTween?.stop()
      stageTween = null
      if (stage?.active) {
        scene.tweens.killTweensOf(stage)
        stage.setPosition(0, 0)
      }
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

  if (!reduced) {
    const color = ELEMENT_COLORS[element]
    if (profile.shockwave) spawnShockwave(scene, centre[0], centre[1], color, profile.tier === 'finish', stage)
    if (profile.speedLines) spawnSpeedLines(scene, centre[0], centre[1], color, stage)

    // Damped directional battlefield shake (never moves UI outside `stage`).
    if (stage && profile.shakePx > 0 && profile.shakeMs > 0) {
      const initial = shakeOffset(0, profile.shakeMs, profile.shakePx, dirX, dirY)
      stage.setPosition(initial.x, initial.y)
      const state = { t: 0 }
      stageTween = scene.tweens.add({
        targets: state,
        t: profile.shakeMs,
        duration: profile.shakeMs,
        onUpdate: () => {
          if (!stage.active || cancelled()) return
          const off = shakeOffset(state.t, profile.shakeMs, profile.shakePx, dirX, dirY)
          stage.setPosition(off.x, off.y)
        },
        onComplete: () => {
          if (stage.active) stage.setPosition(0, 0)
        },
      })
    }

    // Target recoil away from attacker and elastic bounce back to exact home pose.
    if (profile.knockbackPx > 0 && profile.knockbackMs > 0) {
      const outMs = Math.round(profile.knockbackMs * 0.36)
      const backMs = Math.max(40, profile.knockbackMs - outMs)
      activeTweens.push(
        scene.tweens.add({
          targets: target,
          x: homeX + dirX * profile.knockbackPx,
          y: homeY + dirY * profile.knockbackPx,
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

  // White flash cadence runs under both full and reduced motion.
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
    // Keep total impact duration within +150ms of the previous 220ms strong hit.
    const settleMs = Math.min(265, Math.max(profile.shakeMs, profile.knockbackMs, profile.cardShakeMs))
    const elapsed = performance.now() - startAt
    const remain = Math.max(0, settleMs - elapsed)
    if (remain > 8 && !cancelled()) {
      await wait(scene, remain)
    }
  }

  cleanupTweens(cancelled() || profile.shakeMs <= 265)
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
