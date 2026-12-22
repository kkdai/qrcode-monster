import type { Palette } from './palette.ts'
import { CENTER, GROUND, SIZE, mirror, paint, rasterize, stain, type Pixels, type Point, type Shape } from './raster.ts'

export type Material = 'main' | 'belly' | 'accent' | 'hard' | 'glow'

export interface Look {
  stage: 1 | 2 | 3
  back: boolean
  eyes: number
  mouth: number
}

const WHITE = 0xffffff
const INK = 0x1a1028

/** Eye templates for the viewer's left eye. k ink, w highlight, i iris, p pupil, s sclera. */
const EYES: string[][] = [
  ['.kkk.', 'kwwik', 'kwiik', 'kippk', 'kippk', '.kkk.'],
  ['kk...', 'kwkkk', 'kwiik', 'kippk', '.kkk.'],
  ['.kkk.', 'kssik', 'kswpk', 'kswpk', '.kkk.'],
  ['.kk.', 'kwpk', 'kppk', 'kpwk', '.kk.'],
  ['kkkkk', 'kwiik', '.kppk', '..kk.'],
  ['.kkk.', 'kwpwk', 'kpppk', 'kppwk', '.kkk.'],
]

const MOUTHS: string[][] = [
  ['k...k', '.kkk.'],
  ['kkkkk', 'krrrk', '.kkk.'],
  ['k.k.k', '.k.k.'],
  ['kkkkk', '.w.w.'],
  ['.kkk.'],
]

/** Draws in stage-three design coordinates; the stage scale is applied here. */
export class Pen {
  readonly pixels: Pixels
  readonly palette: Palette
  readonly look: Look
  readonly scale: number
  private faceX = CENTER
  private flipped = false
  /** How far the parts reach from the foot of the centre line, in design units. */
  readonly reach = { side: 0, up: 0 }
  private readonly measuring: boolean

  /** `fit` below 1 shrinks a creature whose parts would leave the canvas. */
  /** With `measuring`, parts only record their reach and nothing is painted. */
  /** The fit at which everything measured stays clear of the canvas edge, outline included. */
  get roomFit() {
    const room = (pixels: number, design: number) => pixels / (design * this.scale)
    return Math.min(1, room(CENTER - 2, this.reach.side), room(GROUND - 2, this.reach.up))
  }

  constructor(pixels: Pixels, palette: Palette, look: Look, fit = 1, measuring = false) {
    this.measuring = measuring
    this.pixels = pixels
    this.palette = palette
    this.look = look
    this.scale = [0.74, 0.9, 0.94][look.stage - 1]! * fit
  }

  get stage() {
    return this.look.stage
  }

  get back() {
    return this.look.back
  }

  private mask(shape: Shape) {
    return rasterize(this.flipped ? mirror(shape) : shape, this.scale)
  }

  /** Everything drawn by `draw` lands on the other side of the body. */
  mirrored(draw: () => void) {
    this.flipped = !this.flipped
    draw()
    this.flipped = !this.flipped
  }

  part(shape: Shape, material: Material = 'main', flat = false) {
    if (this.measuring) {
      const [x0, y0, x1] = shape.box
      this.reach.side = Math.max(this.reach.side, CENTER - x0, x1 - CENTER)
      this.reach.up = Math.max(this.reach.up, GROUND - y0)
      return
    }
    paint(this.pixels, this.mask(shape), this.palette[material], flat)
  }

  /** The same part on both sides of the body. */
  pair(shape: Shape, material: Material = 'main', flat = false) {
    this.part(shape, material, flat)
    this.part(mirror(shape), material, flat)
  }

  /** Flat colour on top of what is there, never growing the silhouette. */
  mark(shape: Shape, material: Material, tone: 'light' | 'base' | 'dark' | 'line' = 'base') {
    if (!this.measuring) stain(this.pixels, this.mask(shape), this.palette[material][tone])
  }

  /** A lighter front patch that only exists when facing the viewer. */
  front(shape: Shape, material: Material = 'belly') {
    if (!this.back && !this.measuring) stain(this.pixels, this.mask(shape), this.palette[material].base)
  }

  /** Design coordinates to pixel coordinates. */
  place([x, y]: Point): [number, number] {
    return [CENTER + (x - CENTER) * this.scale, GROUND + (y - GROUND) * this.scale]
  }

  dot(x: number, y: number, color: number) {
    if (!this.measuring && x >= 0 && y >= 0 && x < SIZE && y < SIZE) this.pixels[Math.floor(y) * SIZE + Math.floor(x)] = color
  }

  private stamp(rows: string[], cx: number, cy: number, flip: boolean) {
    const width = rows[0]!.length
    const left = Math.round(cx - width / 2)
    const top = Math.round(cy - rows.length / 2)
    const colors: Record<string, number> = { k: INK, w: WHITE, s: 0xf4f0ff, p: INK, i: this.palette.iris, r: 0xd8586c }
    rows.forEach((row, y) => {
      for (let x = 0; x < width; x++) {
        const key = row[flip ? width - 1 - x : x]!
        if (key !== '.') this.dot(left + x, top + y, colors[key]!)
      }
    })
  }

  /** Draws a face centred on a design x other than the middle. */
  faceAt(x: number, draw: () => void) {
    this.faceX = x
    draw()
    this.faceX = CENTER
  }

  /** `gap` is the design distance from the centre line to each eye. */
  eyes(y: number, gap: number, style = this.look.eyes) {
    if (this.back) return
    const rows = EYES[style % EYES.length]!
    const [cx, py] = this.place([this.faceX, y])
    const offset = Math.max(gap * this.scale, rows[0]!.length / 2 + 1)
    // Slanted eyes mirror their outline but keep the highlight on the lit side.
    const flip = rows[0]!.startsWith('kk.') || style % EYES.length === 4
    this.stamp(rows, cx - offset, py, false)
    this.stamp(flip ? rows.map((row) => [...row].reverse().join('')) : rows, cx + offset, py, false)
  }

  mouth(y: number, style = this.look.mouth) {
    if (this.back) return
    const [cx, py] = this.place([this.faceX, y])
    this.stamp(MOUTHS[style % MOUTHS.length]!, cx, py, false)
  }

  blush(y: number, gap: number) {
    if (this.back) return
    for (const side of [-1, 1]) {
      const [px, py] = this.place([this.faceX + side * gap, y])
      for (const dx of [-1, 0]) this.dot(px + dx + (side > 0 ? 1 : 0), py, 0xff8fa0)
    }
  }

  sparkle(x: number, y: number) {
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      this.dot(x + dx, y + dy, dx || dy ? 0xffd84a : WHITE)
    }
  }
}
