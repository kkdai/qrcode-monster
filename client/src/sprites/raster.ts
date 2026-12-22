/** A tiny software rasterizer for 48×48 creature sprites: parts in, outlined and shaded pixels out. */

export const SIZE = 48
export const CENTER = 24
export const GROUND = 45
const FLOOR = SIZE - 3

/** Design-space bounds: left, top, right, bottom. */
export type Box = readonly [number, number, number, number]
/** A region and its bounds, so that rasterizing only samples the pixels it can cover. */
export interface Shape {
  (x: number, y: number): boolean
  box: Box
}
const shape = (box: Box, test: (x: number, y: number) => boolean): Shape => Object.assign(test, { box })
export type Point = readonly [number, number]

/** -1 is transparent, anything else is 0xRRGGBB. */
export type Pixels = Int32Array

export interface Ramp {
  light: number
  base: number
  dark: number
  line: number
}

export const ellipse = (cx: number, cy: number, rx: number, ry: number, angle = 0): Shape => {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const w = Math.hypot(rx * cos, ry * sin)
  const h = Math.hypot(rx * sin, ry * cos)
  return shape([cx - w, cy - h, cx + w, cy + h], (x, y) => {
    const dx = (x - cx) * cos + (y - cy) * sin
    const dy = (y - cy) * cos - (x - cx) * sin
    return (dx / rx) ** 2 + (dy / ry) ** 2 <= 1
  })
}

export const polygon = (...points: Point[]): Shape => {
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  return shape([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], (x, y) => {
    let inside = false
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, yi] = points[i]!
      const [xj, yj] = points[j]!
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
    }
    return inside
  })
}

/** A quadratic curve whose thickness tapers from r0 to r1. */
export const curve = (from: Point, via: Point, to: Point, r0: number, r1 = r0): Shape => {
  const dots: Shape[] = []
  for (let i = 0; i <= 24; i++) {
    const t = i / 24
    const at = (k: 0 | 1) => (1 - t) ** 2 * from[k] + 2 * (1 - t) * t * via[k] + t ** 2 * to[k]
    const r = r0 + (r1 - r0) * t
    dots.push(ellipse(at(0), at(1), r, r))
  }
  return union(...dots)
}

const contains = ([x0, y0, x1, y1]: Box, x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1
const meet = (a: Box, b: Box): Box => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]

export const union = (...shapes: Shape[]): Shape => {
  const box: Box = [
    Math.min(...shapes.map((s) => s.box[0])),
    Math.min(...shapes.map((s) => s.box[1])),
    Math.max(...shapes.map((s) => s.box[2])),
    Math.max(...shapes.map((s) => s.box[3])),
  ]
  return shape(box, (x, y) => shapes.some((s) => contains(s.box, x, y) && s(x, y)))
}
export const minus = (a: Shape, b: Shape): Shape => shape(a.box, (x, y) => a(x, y) && !b(x, y))
export const both = (a: Shape, b: Shape): Shape => shape(meet(a.box, b.box), (x, y) => a(x, y) && b(x, y))
export const above = (limit: number): Shape => shape([-Infinity, -Infinity, Infinity, limit], (_, y) => y <= limit)
export const below = (limit: number): Shape => shape([-Infinity, limit, Infinity, Infinity], (_, y) => y >= limit)
export const mirror = (s: Shape): Shape => {
  const [x0, y0, x1, y1] = s.box
  return shape([2 * CENTER - x1, y0, 2 * CENTER - x0, y1], (x, y) => s(2 * CENTER - x, y))
}

export const createPixels = (): Pixels => new Int32Array(SIZE * SIZE).fill(-1)

/** Samples a shape at pixel centres, scaled about the feet so smaller stages stay grounded. */
export function rasterize(shape: Shape, scale: number): Uint8Array {
  const mask = new Uint8Array(SIZE * SIZE)
  const [x0, y0, x1, y1] = shape.box
  const first = (design: number, origin: number) => Math.max(0, Math.floor(origin + (design - origin) * scale) - 1)
  const last = (design: number, origin: number) => Math.min(SIZE - 1, Math.ceil(origin + (design - origin) * scale))
  // The ground cuts off whatever hangs below it, leaving a row for the outline.
  for (let y = first(y0, GROUND); y <= Math.min(FLOOR, last(y1, GROUND)); y++) {
    for (let x = first(x0, CENTER); x <= last(x1, CENTER); x++) {
      const dx = CENTER + (x + 0.5 - CENTER) / scale
      const dy = GROUND + (y + 0.5 - GROUND) / scale
      if (shape(dx, dy)) mask[y * SIZE + x] = 1
    }
  }
  return mask
}

const inside = (mask: Uint8Array, x: number, y: number) => x >= 0 && y >= 0 && x < SIZE && y < SIZE && mask[y * SIZE + x] === 1

/** Outlines the part, then fills it with three tones lit from the top left. */
export function paint(pixels: Pixels, mask: Uint8Array, ramp: Ramp, flat = false) {
  let area = 0
  let left = SIZE
  let right = -1
  let top = SIZE
  let bottom = -1
  for (let at = 0; at < mask.length; at++) {
    if (!mask[at]) continue
    const x = at % SIZE
    const y = (at - x) / SIZE
    area++
    if (x < left) left = x
    if (x > right) right = x
    if (y < top) top = y
    bottom = y
  }
  const depth = area > 220 ? 3 : area > 60 ? 2 : 1
  for (let y = Math.max(0, top - 1); y <= Math.min(SIZE - 1, bottom + 1); y++) {
    for (let x = Math.max(0, left - 1); x <= Math.min(SIZE - 1, right + 1); x++) {
      const at = y * SIZE + x
      if (!mask[at]) {
        if (inside(mask, x - 1, y) || inside(mask, x + 1, y) || inside(mask, x, y - 1) || inside(mask, x, y + 1)) {
          pixels[at] = ramp.line
        }
        continue
      }
      let color = ramp.base
      if (!flat) {
        if (!inside(mask, x + depth, y + depth) || !inside(mask, x, y + depth)) color = ramp.dark
        else if (!inside(mask, x - depth, y - depth)) color = ramp.light
      }
      pixels[at] = color
    }
  }
}

/** Colours pixels that are already drawn, for markings that must not change the silhouette. */
export function stain(pixels: Pixels, mask: Uint8Array, color: number, only?: number[]) {
  for (let at = 0; at < pixels.length; at++) {
    if (mask[at] && pixels[at] !== -1 && (!only || only.includes(pixels[at]!))) pixels[at] = color
  }
}
