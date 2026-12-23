import type Phaser from 'phaser'
import type { Element } from '@qrm/shared'
import { canvasTexture, rect, stamp } from '../art/pixel.ts'
import { sound } from '../audio.ts'
import { HEIGHT, WIDTH, type BaseScene } from './base.ts'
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

export function burst(scene: Phaser.Scene, x: number, y: number, kind: Kind, depth = 20) {
  const { quantity, ...config } = MOTION[kind]
  const emitter = scene.add.particles(x, y, particle(scene, kind), { ...config, emitting: false }).setDepth(depth)
  emitter.explode(quantity as number)
  scene.time.delayedCall(1000, () => emitter.destroy())
}

export function popNumber(scene: Phaser.Scene, x: number, y: number, text: string, color: number) {
  const number = label(scene, x, y, text, { size: 24, color, align: 'center', stroke: 0x1b1630 }).setOrigin(0.5).setDepth(30).setScale(1.8)
  scene.tweens.add({ targets: number, scale: 1, duration: 160, ease: 'Back.out' })
  scene.tweens.add({ targets: number, y: y - 34, alpha: 0, delay: 520, duration: 320, onComplete: () => number.destroy() })
}

/** White flash, screen shake and a few frames of hit-stop. */
export async function impact(scene: Phaser.Scene, target: Phaser.GameObjects.Image, strong: boolean) {
  target.setTintFill(0xffffff)
  scene.cameras.main.shake(strong ? 240 : 140, strong ? 0.016 : 0.008)
  scene.tweens.pauseAll()
  await new Promise((done) => window.setTimeout(done, strong ? 110 : 60))
  scene.tweens.resumeAll()
  target.clearTint()
  await wait(scene, 60)
  target.setTintFill(0xffffff)
  await wait(scene, 50)
  target.clearTint()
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
