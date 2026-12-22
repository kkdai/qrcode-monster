/** A tiny software rasterizer for 48×48 creature sprites: parts in, outlined and shaded pixels out. */

export const SIZE = 48
export const CENTER = 24
export const GROUND = 45

export type Shape = (x: number, y: number) => boolean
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
  return (x, y) => {
    const dx = (x - cx) * cos + (y - cy) * sin
    const dy = (y - cy) * cos - (x - cx) * sin
    return (dx / rx) ** 2 + (dy / ry) ** 2 <= 1
  }
}

export const polygon = (...points: Point[]): Shape => (x, y) => {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i]!
    const [xj, yj] = points[j]!
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** A quadratic curve whose thickness tapers from r0 to r1. */
export const curve = (from: Point, via: Point, to: Point, r0: number, r1 = r0): Shape => {
  const dots: Array<[number, number, number]> = []
  for (let i = 0; i <= 24; i++) {
    const t = i / 24
    const at = (k: 0 | 1) => (1 - t) ** 2 * from[k] + 2 * (1 - t) * t * via[k] + t ** 2 * to[k]
    dots.push([at(0), at(1), r0 + (r1 - r0) * t])
  }
  return (x, y) => dots.some(([cx, cy, r]) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r)
}

export const union = (...shapes: Shape[]): Shape => (x, y) => shapes.some((shape) => shape(x, y))
export const minus = (a: Shape, b: Shape): Shape => (x, y) => a(x, y) && !b(x, y)
export const both = (a: Shape, b: Shape): Shape => (x, y) => a(x, y) && b(x, y)
export const above = (limit: number): Shape => (_, y) => y <= limit
export const below = (limit: number): Shape => (_, y) => y >= limit
export const mirror = (shape: Shape): Shape => (x, y) => shape(2 * CENTER - x, y)

export const createPixels = (): Pixels => new Int32Array(SIZE * SIZE).fill(-1)

/** Samples a shape at pixel centres, scaled about the feet so smaller stages stay grounded. */
export function rasterize(shape: Shape, scale: number): Uint8Array {
  const mask = new Uint8Array(SIZE * SIZE)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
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
  for (const bit of mask) area += bit
  const depth = area > 220 ? 3 : area > 60 ? 2 : 1
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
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
