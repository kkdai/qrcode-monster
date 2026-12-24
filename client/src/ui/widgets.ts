import Phaser from 'phaser'
import { sound, type Sfx } from '../audio.ts'
import { getLanguage } from '../i18n.ts'
import { ZOOM, type BaseScene, type Target } from './base.ts'
import { wrapText } from './wrap.ts'

export const COLORS = {
  ink: 0x1b1630,
  panel: 0xfdf6e3,
  panelShade: 0xe8dcc0,
  night: 0x262046,
  accent: 0xf2734a,
  blue: 0x3f7fd4,
  green: 0x4aa85a,
  gold: 0xf5c542,
  red: 0xd9485b,
  grey: 0x9a93a8,
}

export const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`

export const fontFamily = () => (getLanguage() === 'ja' ? 'QrmPixelJa' : 'QrmPixel')

/** Anything smaller is hard to read on a phone. */
const MIN_SIZE = 14

/** The pixel font is only crisp when its size in device pixels is a multiple of 12. */
export const fontSize = (wanted: number) => (Math.max(1, Math.round((Math.max(MIN_SIZE, wanted) * ZOOM) / 12)) * 12) / ZOOM

export interface TextOptions {
  size?: number
  color?: number
  align?: 'left' | 'center' | 'right'
  wrap?: number
  stroke?: number
}

export function label(scene: Phaser.Scene, x: number, y: number, text: string, options: TextOptions = {}) {
  const { size = 14, color = COLORS.ink, align = 'left', wrap, stroke } = options
  const object = scene.add.text(x, y, text, {
    fontFamily: fontFamily(),
    fontSize: `${fontSize(size)}px`,
    color: css(color),
    align,
    resolution: ZOOM,
    lineSpacing: 4,
    padding: { x: 1, y: 2 },
    // The callback gets the Text being wrapped, whose context already has this style's font.
    ...(wrap ? { wordWrap: { callback: (value: string, target: Phaser.GameObjects.Text) => wrapText(value, wrap, (line) => target.context.measureText(line).width) } } : {}),
    ...(stroke === undefined ? {} : { stroke: css(stroke), strokeThickness: 3 }),
  })
  object.setOrigin(align === 'center' ? 0.5 : align === 'right' ? 1 : 0, 0)
  return object
}

/** Drops to the smaller crisp size, for the few names too long for their box even at the readable minimum. */
export function squeeze(text: Phaser.GameObjects.Text, maxWidth: number, maxHeight = Infinity) {
  text.setFontSize(fontSize(14))
  if (text.width > maxWidth || text.height > maxHeight) text.setFontSize(12)
  return text
}

/** A framed box with a drop shadow and a pixel-notched border. */
export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, fill = COLORS.panel, border = COLORS.ink) {
  const g = scene.add.graphics()
  drawPanel(g, x, y, w, h, fill, border)
  return g
}

export function drawPanel(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, fill: number, border: number) {
  g.fillStyle(0x000000, 0.25).fillRect(x + 3, y + 5, w - 2, h - 2)
  g.fillStyle(border).fillRect(x + 3, y, w - 6, h).fillRect(x, y + 3, w, h - 6).fillRect(x + 1, y + 1, w - 2, h - 2)
  g.fillStyle(fill).fillRect(x + 4, y + 3, w - 8, h - 6).fillRect(x + 3, y + 4, w - 6, h - 8)
  g.fillStyle(0xffffff, 0.35).fillRect(x + 5, y + 4, w - 10, 2)
  g.fillStyle(0x000000, 0.12).fillRect(x + 5, y + h - 7, w - 10, 3)
}

export interface ButtonOptions {
  id: string
  x: number
  y: number
  w: number
  h: number
  text?: string
  size?: number
  fill?: number
  color?: number
  enabled?: boolean
  sfx?: Sfx
  /** A touch area with nothing drawn. */
  invisible?: boolean
  onPress: () => void
}

export interface Button {
  container: Phaser.GameObjects.Container
  label: Phaser.GameObjects.Text | null
  setEnabled(on: boolean): void
  destroy(): void
}

/** `x, y` is the top-left corner. Keep h and w at 48 or more so touch targets reach 44 CSS px. */
export function button(scene: BaseScene, options: ButtonOptions): Button {
  const { id, x, y, w, h, text, size = 16, fill = COLORS.panel, color = COLORS.ink, sfx = 'confirm' } = options
  let enabled = options.enabled ?? true
  const g = scene.add.graphics()
  const caption = text === undefined ? null : label(scene, w / 2, h / 2, text, { size, color, align: 'center', wrap: w - 10 }).setOrigin(0.5)
  const container = scene.add.container(x, y, caption ? [g, caption] : [g])
  let focused = false
  const draw = () => {
    g.clear()
    if (options.invisible) return
    drawPanel(g, 0, 0, w, h, enabled ? fill : COLORS.grey, focused ? COLORS.gold : COLORS.ink)
    if (focused) g.lineStyle(2, COLORS.gold).strokeRect(-2, -2, w + 4, h + 4)
    caption?.setAlpha(enabled ? 1 : 0.75)
  }
  draw()
  const target: Target = {
    id,
    x,
    y,
    w,
    h,
    enabled: () => enabled && container.active && container.visible,
    focus: (on) => {
      focused = on
      if (container.active) draw()
    },
    press: () => {
      sound.play(sfx)
      options.onPress()
    },
  }
  const remove = scene.addTarget(target)
  const zone = scene.add.zone(w / 2, h / 2, w, h).setInteractive({ useHandCursor: true })
  container.add(zone)
  zone.on('pointerdown', () => {
    sound.unlock()
    if (!scene.isBlocked(target)) container.setPosition(x, y + 2)
  })
  zone.on('pointerout', () => container.setPosition(x, y))
  zone.on('pointerup', () => {
    container.setPosition(x, y)
    if (!scene.isBlocked(target)) target.press()
  })
  container.once('destroy', remove)
  return {
    container,
    label: caption,
    setEnabled(on) {
      enabled = on
      draw()
    },
    destroy: () => container.destroy(),
  }
}

/** A horizontal gauge. `set` animates towards a ratio between 0 and 1. */
export function bar(scene: Phaser.Scene, x: number, y: number, w: number, h: number, ratio: number, color?: number) {
  const g = scene.add.graphics()
  const state = { ratio }
  const draw = () => {
    g.clear()
    g.fillStyle(COLORS.ink).fillRect(x - 2, y - 2, w + 4, h + 4)
    g.fillStyle(0x4a4262).fillRect(x, y, w, h)
    const fill = color ?? (state.ratio > 0.5 ? 0x58d668 : state.ratio > 0.2 ? COLORS.gold : COLORS.red)
    const width = Math.ceil(w * state.ratio)
    g.fillStyle(fill).fillRect(x, y, width, h)
    g.fillStyle(0xffffff, 0.35).fillRect(x, y, width, 2)
  }
  draw()
  return {
    g,
    set(next: number, duration = 0) {
      const target = Phaser.Math.Clamp(next, 0, 1)
      scene.tweens.killTweensOf(state)
      if (!duration) {
        state.ratio = target
        draw()
        return
      }
      scene.tweens.add({ targets: state, ratio: target, duration, onUpdate: draw })
    },
  }
}

export const wait = (scene: Phaser.Scene, ms: number) => new Promise<void>((done) => scene.time.delayedCall(ms, done))
