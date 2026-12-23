import type { Ears, Form, Part, Tail } from '@qrm/shared'
import type { Pen } from './pen.ts'
import { below, both, curve, ellipse, minus, mirror, polygon, union, type Point, type Shape } from './raster.ts'

/** Where a body plan wants things attached, in design coordinates. */
export interface Anchors {
  /** Centre of the head and its half-width and half-height. */
  head: Point
  rx: number
  ry: number
  /** Root of the tail, on the right-hand side. */
  tail: Point
  body: Point
  /** Distance from the centre line to each foot. */
  feet: number
}

export function ears(pen: Pen, kind: Ears, { head: [x, y], rx, ry }: Anchors) {
  const lx = x - rx * 0.62
  const top = y - ry * 0.7
  const grow = pen.stage
  if (kind === 'pointed') {
    pen.pair(polygon([lx - 5, top + 3], [lx - 3 - grow, top - 8 - grow], [lx + 5, top - 1]))
    if (!pen.back) pen.pair(polygon([lx - 2.5, top + 1], [lx - 2 - grow * 0.5, top - 4 - grow], [lx + 2.5, top - 1]), 'accent', true)
  } else if (kind === 'long') {
    // Short on a baby, upright when half grown, spread in a wide V at the end.
    const [dx, dy, length, tilt] = grow === 1 ? [1, 4, 6.5, -0.45] : grow === 2 ? [0, 7, 10, -0.16] : [6, 5, 11.5, -0.85]
    pen.pair(ellipse(lx - dx, top - dy, 3.6, length, tilt))
    if (!pen.back) pen.pair(ellipse(lx - dx, top - dy + 1, 1.5, length - 3, tilt), 'accent', true)
  } else if (kind === 'round') {
    pen.pair(ellipse(lx - 2, top, 5.5, 5.5))
    if (!pen.back) pen.pair(ellipse(lx - 2, top, 2.6, 2.6), 'belly', true)
  } else if (kind === 'floppy') {
    pen.pair(ellipse(x - rx - 1, y + 1, 3.5, 7, 0.55), 'belly')
  } else if (kind === 'fin') {
    pen.pair(polygon([x - rx + 2, y - 3], [x - rx - 6 - grow, y - 8], [x - rx - 4, y - 1], [x - rx - 7, y + 4], [x - rx + 2, y + 4]), 'accent')
  }
}

export function tail(pen: Pen, kind: Tail, { tail: [x, y] }: Anchors) {
  const big = pen.stage
  // From behind the tail sits in the middle and is the closest thing to the viewer.
  if (pen.back) x = 24
  if (kind === 'flame') {
    pen.part(curve([x - 2, y], [x + 11, y + 3], [x + 11, y - 9], 3, 1.8))
    flame(pen, x + 11, y - 12 - big, 3.4 + big * 0.7)
  } else if (kind === 'bushy') {
    pen.part(curve([x - 2, y + 1], [x + 14, y + 2], [x + 8, y - 17], 3, 6))
    pen.mark(ellipse(x + 8, y - 17, 6, 5), 'belly')
  } else if (kind === 'tufts') {
    // A fox gains a tail at every stage.
    const tips: Point[] = [[x + 9, y - 17], [x + 13, y - 5], [x + 1, y - 22]]
    for (const [tx, ty] of tips.slice(0, big).reverse()) {
      pen.part(curve([x - 3, y], [x + 11, y + 1], [tx, ty], 2.5, 5))
      pen.part(ellipse(tx, ty - 1, 3.2, 3.2), 'belly', true)
    }
  } else if (kind === 'curl') {
    pen.part(union(curve([x - 3, y + 2], [x + 15, y - 2], [x + 8, y - 20], 4, 7), ellipse(x + 4, y - 18, 6, 6)))
    pen.mark(curve([x + 5, y - 5], [x + 11, y - 14], [x + 3, y - 18], 1.8, 1.2), 'belly')
  } else if (kind === 'stub') {
    pen.part(ellipse(x + 2, y, 4, 3.5), 'belly')
  } else if (kind === 'long') {
    pen.part(curve([x - 2, y], [x + 17, y + 6], [x + 10, y - 12], 3.6, 1.6))
    pen.mark(ellipse(x + 10, y - 12, 3, 4), 'accent')
  } else if (kind === 'paddle') {
    pen.part(curve([x - 2, y], [x + 6, y + 4], [x + 10, y - 2], 3, 3))
    pen.part(ellipse(x + 13, y - 5, 4, 7, 0.7), 'accent')
  } else if (kind === 'plug') {
    pen.part(curve([x - 2, y], [x + 14, y + 2], [x + 11, y - 12], 1.6), 'accent')
    pen.part(ellipse(x + 11, y - 14, 4, 3.5), 'hard')
    pen.part(union(polygon([x + 8, y - 17], [x + 10, y - 17], [x + 10, y - 22], [x + 8, y - 22]), polygon([x + 12, y - 17], [x + 14, y - 17], [x + 14, y - 22], [x + 12, y - 22])), 'glow', true)
  } else if (kind === 'bolt') {
    pen.part(polygon([x - 3, y - 1], [x + 8, y - 5], [x + 5, y - 9], [x + 16, y - 18], [x + 13, y - 10], [x + 17, y - 9], [x + 5, y + 3], [x + 6, y - 2]), 'glow')
  } else if (kind === 'leaf') {
    pen.part(curve([x - 2, y], [x + 9, y + 1], [x + 10, y - 7], 2, 1.3))
    leaf(pen, [x + 10, y - 7], [x + 15, y - 18 - big], 3.5 + big * 0.5)
  }
}

export function flame(pen: Pen, x: number, y: number, r: number) {
  const tongue = (cx: number, cy: number, s: number): Shape =>
    union(ellipse(cx, cy + s * 0.3, s, s), polygon([cx - s * 0.9, cy], [cx + s * 0.35, cy - s * 2], [cx + s * 0.95, cy + s * 0.1]))
  pen.part(tongue(x, y, r), 'accent', true)
  pen.part(tongue(x, y + r * 0.35, r * 0.55), 'glow', true)
}

export function leaf(pen: Pen, [x1, y1]: Point, [x2, y2]: Point, width: number, material: 'main' | 'accent' | 'belly' = 'main') {
  const length = Math.hypot(x2 - x1, y2 - y1)
  const angle = Math.atan2(y2 - y1, x2 - x1)
  pen.part(ellipse((x1 + x2) / 2, (y1 + y2) / 2, length / 2, width, angle), material)
  pen.mark(curve([x1, y1], [(x1 + x2) / 2, (y1 + y2) / 2], [x2, y2], 0.6), material, 'light')
}

export function zigzag(pen: Pen, x: number, y: number, size: number) {
  pen.mark(polygon([x, y - size], [x + size * 0.8, y - size], [x + size * 0.2, y - size * 0.1], [x + size, y - size * 0.1], [x - size * 0.5, y + size * 1.2], [x, y + size * 0.2], [x - size * 0.7, y + size * 0.2]), 'accent')
}

const has = (form: Form, part: Part) => form.parts.includes(part)

/** Parts that sit behind the body and head. */
export function behind(pen: Pen, form: Form, a: Anchors) {
  const [hx, hy] = a.head
  const top = hy - a.ry
  if (has(form, 'mane') && pen.stage === 2) {
    pen.part(polygon([hx - a.rx - 4, hy + 2], [hx - a.rx + 1, hy + 4], [hx - a.rx - 2, hy + 10], [hx - 4, hy + 8], [hx, hy + 15], [hx + 4, hy + 8], [hx + a.rx + 2, hy + 10], [hx + a.rx - 1, hy + 4], [hx + a.rx + 4, hy + 2]), 'belly')
  }
  if (has(form, 'ramHorns') && pen.stage < 3) {
    const s = 0.55 + pen.stage * 0.2
    pen.pair(curve([hx - a.rx * 0.6, top + 3], [hx - a.rx - 12 * s, top - 4], [hx - a.rx - 5 * s, hy + 6 * s], 3.2 * s + 0.6, 1.4), 'hard')
  }
  if (has(form, 'antlers') && pen.stage < 3) {
    const s = pen.stage
    pen.pair(curve([hx - 5, top + 3], [hx - 9, top - 5], [hx - 9 - s * 2, top - 6 - s * 2], 1.6, 1.1), 'hard', true)
    pen.pair(curve([hx - 8, top - 3], [hx - 13, top - 3], [hx - 13 - s, top - 8], 1.2, 0.9), 'hard', true)
    if (s === 3) pen.pair(curve([hx - 10, top - 7], [hx - 8, top - 10], [hx - 7, top - 12], 1.2, 0.9), 'hard', true)
  }
  if (has(form, 'rockPlates') && pen.stage === 2) {
    pen.pair(polygon([hx - a.rx - 2, hy + 8], [hx - a.rx - 7, hy - 4], [hx - a.rx + 3, hy + 1]), 'hard')
  }
  if (has(form, 'spikes') && form.plans[0] !== 'cactus') {
    const s = 2 + pen.stage
    for (const dx of pen.stage === 1 ? [0] : [-7, 0, 7]) {
      pen.part(polygon([hx + dx - 3.5, top + 4], [hx + dx + 1, top - s], [hx + dx + 4, top + 4]), 'accent')
    }
  }
}

/** Parts that sit on top of the head. */
export function onHead(pen: Pen, form: Form, a: Anchors) {
  const [hx, hy] = a.head
  const top = hy - a.ry
  const stage = pen.stage
  if (has(form, 'leafSprout')) {
    pen.part(curve([hx, top + 3], [hx - 1, top - 2], [hx + 1, top - 4], 1.1), 'hard', true)
    leaf(pen, [hx, top - 3], [hx - 7 - stage, top - 7], 2.6 + stage * 0.3)
    if (stage > 1) leaf(pen, [hx + 1, top - 4], [hx + 9, top - 8 - stage], 2.8)
    if (stage === 3) pen.part(ellipse(hx + 1, top - 5, 2.8, 2.8), 'accent')
  }
  if (has(form, 'droplet')) {
    pen.part(union(ellipse(hx, top + 2, 4, 4), polygon([hx - 3.6, top + 1], [hx + 2, top - 7 - stage], [hx + 3.6, top + 1])), 'main')
  }
  if (has(form, 'crest')) {
    for (let i = 0; i < stage; i++) {
      pen.part(curve([hx + i * 2 - 2, top + 3], [hx - 3 + i * 5, top - 6], [hx + 3 + i * 5 - stage, top - 8 + i * 2], 2.4, 0.8), 'accent')
    }
  }
  if (has(form, 'acorn') && stage > 1) {
    pen.part(union(ellipse(hx, top + 3, 8, 4.5), ellipse(hx, top - 1, 1.6, 2.5)), 'hard')
    pen.mark(union(curve([hx - 6, top + 2], [hx, top + 6], [hx + 6, top + 2], 0.6)), 'hard', 'line')
  }
  if (has(form, 'magnet')) {
    const r = 7 + stage
    const y = top - 3
    pen.part(both(minus(ellipse(hx, y, r, r), ellipse(hx, y, r - 4.5, r - 4.5)), below(y)), 'accent')
    pen.pair(polygon([hx - r, y], [hx - r + 4.5, y], [hx - r + 4.5, y - 6], [hx - r, y - 6]), 'accent')
    pen.pair(polygon([hx - r, y - 5], [hx - r + 4.5, y - 5], [hx - r + 4.5, y - 9], [hx - r, y - 9]), 'belly', true)
  }
}

/** Face and body details drawn after the plan's own face. */
export function details(pen: Pen, form: Form, a: Anchors) {
  const [hx, hy] = a.head
  const [bx, by] = a.body
  if (has(form, 'whiskers') && !pen.back) {
    for (const side of [-1, 1]) {
      for (const dy of [3, 6]) {
        const [x, y] = pen.place([hx + side * (a.rx - 1), hy + dy])
        for (let i = 0; i < 3; i++) pen.dot(x + side * i, y + (i === 2 ? (dy > 4 ? 1 : -1) : 0), pen.palette.main.line)
      }
    }
  }
  if (has(form, 'buckTeeth') && !pen.back) {
    const [x, y] = pen.place([hx, hy + a.ry * 0.62])
    for (const dx of [-2, -1, 1, 2]) for (const dy of [0, 1]) pen.dot(x + dx - 0.5, y + dy, 0xffffff)
    for (const dy of [0, 1]) pen.dot(x - 0.5, y + dy, 0x3a2a48)
  }
  if (has(form, 'boltMarks')) {
    zigzag(pen, pen.back ? bx - 2 : bx + 3, by - 1, 3.5)
    if (pen.stage > 1) pen.mark(union(ellipse(hx - a.rx + 3, hy + 3, 2.4, 2), mirror(ellipse(hx - a.rx + 3, hy + 3, 2.4, 2))), 'glow')
  }
  if (has(form, 'claws') && !pen.back) {
    for (const side of [-1, 1]) {
      for (const dx of [-2, 0, 2]) {
        const [x, y] = pen.place([24 + side * a.feet + dx, 44])
        pen.dot(x, y, 0xfff6e0)
      }
    }
  }
}

export const backStripes = (pen: Pen, a: Anchors) => {
  if (!pen.back) return
  const [bx, by] = a.body
  for (const dy of [-6, -1]) pen.mark(curve([bx - 7, by + dy - 2], [bx, by + dy + 3], [bx + 7, by + dy - 2], 1.1), 'main', 'dark')
}
