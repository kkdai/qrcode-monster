import type { Pen, Material } from '../pen.ts'
import { above, below, both, curve, ellipse, minus, polygon, union, type Point } from '../raster.ts'
import { leaf } from '../parts.ts'
import { anchors, byStage, type Template } from './kit.ts'

/** A thin sliver from `from` to `to`, widest near the root: feathers, spikes, teeth. */
const blade = (from: Point, to: Point, width: number) => {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const length = Math.hypot(dx, dy) || 1
  const nx = (-dy / length) * width
  const ny = (dx / length) * width
  return polygon([from[0] + nx, from[1] + ny], [from[0] + dx * 0.45 + nx, from[1] + dy * 0.45 + ny], to, [from[0] + dx * 0.45 - nx, from[1] + dy * 0.45 - ny], [from[0] - nx, from[1] - ny])
}

/* Mantis: a triangular head with corner eyes, and two hooked sickles. */

const sickle = (pen: Pen, shoulder: Point, elbow: Point, via: Point, tip: Point, size: number) => {
  pen.part(curve(shoulder, [(shoulder[0] + elbow[0]) / 2, elbow[1] + 1], elbow, size * 0.55, size * 0.65), 'main')
  pen.part(curve(elbow, via, tip, size, 0.5), 'belly')
  pen.part(ellipse(elbow[0], elbow[1], size * 0.8, size * 0.8), 'main')
}

const mantisHead = (pen: Pen, y: number, w: number) => {
  for (const side of [-1, 1]) {
    pen.part(curve([24 + side * 3, y - w * 0.6], [24 + side * 5, y - w - 5], [24 + side * (w + 1), y - w - 4], 0.7), 'hard', true)
  }
  pen.part(union(polygon([24 - w - 2, y - w * 0.45], [24, y - w * 0.8], [24 + w + 2, y - w * 0.45], [27, y + w * 0.95], [21, y + w * 0.95]), ellipse(24, y, w * 0.85, w * 0.72)))
  pen.pair(ellipse(24 - w, y - w * 0.35, w * 0.42, w * 0.5), 'main')
}

export const mantis: Template = {
  anchors: [
    anchors([24, 25], 12, 11, [30, 40], [24, 39], 8),
    anchors([24, 17], 10, 9, [30, 36], [24, 32], 9),
    anchors([24, 14], 8.5, 7.5, [30, 36], [24, 32], 12),
  ],
  body(pen) {
    const veins = (x: number, y: number) => {
      if (pen.back) for (const side of [-1, 1]) pen.mark(curve([24, 28], [24 + side * x * 0.5, y], [24 + side * x, y - 4], 0.6), 'main', 'light')
    }
    if (pen.stage === 1) {
      pen.pair(curve([20, 40], [14, 40], [13, 45], 1.6, 1.4), 'main')
      pen.part(ellipse(24, 39, 8, 6))
      pen.front(ellipse(24, 40, 5, 4))
      mantisHead(pen, 25, 12)
      sickle(pen, [19, 37], [10, 38], [4, 30], [13, 28], 3)
      pen.mirrored(() => sickle(pen, [19, 37], [10, 38], [4, 30], [13, 28], 3))
      return
    }
    if (pen.stage === 2) {
      pen.pair(curve([21, 35], [11, 33], [10, 45], 1.8, 1.4), 'main')
      pen.part(ellipse(24, 37, 7.5, 8))
      pen.front(ellipse(24, 38, 4.5, 6.5))
      for (const y of [35, 39]) pen.mark(curve([19, y], [24, y + 2], [29, y], 0.5), 'main', 'dark')
      pen.part(curve([24, 34], [24, 29], [24, 23], 3.6, 3))
      mantisHead(pen, 17, 10)
      const arm = () => sickle(pen, [21, 29], [8, 30], [-3, 14], [13, 8], 3.8)
      arm()
      pen.mirrored(arm)
      return
    }
    // Two serrated leaf wings from the shoulders, rising well over the head.
    const wing = () => {
      pen.part(polygon([22, 24], [15, 11], [8, 4], [0, 0], [2, 8], [0, 11], [4, 15], [1, 20], [6, 23], [4, 28], [11, 28], [12, 32], [22, 32]), 'accent')
      pen.part(polygon([21, 30], [10, 32], [1, 40], [8, 40], [9, 45], [16, 39], [22, 36]), 'accent')
      pen.mark(curve([21, 29], [12, 14], [1, 1], 0.8), 'accent', 'light')
      for (const [x, y, tx, ty] of [[16, 19, 4, 17], [15, 25, 7, 26], [13, 14, 10, 7]] as const) pen.mark(curve([x, y], [(x + tx) / 2, (y + ty) / 2], [tx, ty], 0.55), 'accent', 'dark')
      pen.mark(curve([20, 33], [12, 35], [4, 40], 0.6), 'accent', 'light')
    }
    const wings = () => {
      wing()
      pen.mirrored(wing)
    }
    if (!pen.back) wings()
    // Long legs lift the body and a long neck lifts the head.
    pen.pair(curve([20, 36], [10, 29], [10, 45], 2.2, 1.6), 'main')
    pen.part(union(ellipse(24, 34, 6.5, 7), polygon([18, 36], [30, 36], [24, 47])))
    pen.front(ellipse(24, 36, 3.6, 6))
    for (const y of [33, 37]) pen.mark(curve([20, y], [24, y + 2], [28, y], 0.5), 'main', 'dark')
    pen.part(curve([24, 32], [24, 25], [24, 18], 3.8, 3))
    if (pen.back) {
      wings()
      for (const side of [-1, 1]) pen.mark(curve([24, 22], [24 + side * 3, 31], [24 + side * 2, 40], 0.6), 'main', 'light')
    }
    const arm = () => sickle(pen, [21, 26], [9, 30], [-2, 14], [14, 9], 4.4)
    arm()
    pen.mirrored(arm)
    mantisHead(pen, 14, 8.5)
  },
  face(pen, a) {
    if (pen.back) return
    const [, y] = a.head
    pen.eyes(y - 1, a.rx * 0.52)
    pen.mouth(y + byStage(pen.stage, 7, 6, 5))
    if (pen.stage === 1) pen.blush(y + 4, 8)
  },
}

/* Flytrap: a two-lobed trap for a head, fringed with long lash teeth. */

/** Centre, half width, and whether the face belongs to it. */
const trap = (pen: Pen, x: number, y: number, r: number, lashes: number) => {
  for (let i = 0; i < lashes; i++) {
    const angle = Math.PI * (1.02 + (i / (lashes - 1)) * 0.96)
    const at = (k: number): Point => [x + Math.cos(angle) * r * k, y - 1 + Math.sin(angle) * r * 0.9 * k]
    pen.part(blade(at(0.75), at(1.38), 1.6), 'belly', true)
  }
  const upper = both(ellipse(x, y - 3, r, r * 0.88), above(y - 2))
  const lower = both(ellipse(x, y + 5, r * 0.95, r * 0.72), below(y + 6))
  if (pen.back) {
    pen.part(union(upper, lower, ellipse(x, y + 1, r * 0.95, r * 0.6)))
    pen.mark(curve([x, y - r * 0.9], [x, y], [x, y + r * 0.7], 0.8), 'main', 'light')
    pen.mark(curve([x - r, y + 1], [x, y + 3], [x + r, y + 1], 0.6), 'main', 'line')
    return
  }
  pen.part(ellipse(x, y + 2, r * 0.94, r * 0.6), 'accent')
  pen.mark(ellipse(x, y + 3, r * 0.55, r * 0.3), 'accent', 'dark')
  pen.part(lower)
  pen.part(upper)
  const teeth = r > 9 ? 3 : 2
  for (let i = 0; i < teeth; i++) {
    const tx = x - r * 0.62 + (i / (teeth - 1)) * r * 1.24
    pen.part(polygon([tx - 2.2, y - 2], [tx + 2.2, y - 2], [tx, y + 2.5]), 'belly', true)
    if (i < teeth - 1) {
      const bx = tx + (r * 0.62) / (teeth - 1)
      pen.part(polygon([bx - 2, y + 7], [bx + 2, y + 7], [bx, y + 2.5]), 'belly', true)
    }
  }
}

const pot = (pen: Pen) => {
  pen.part(polygon([15, 39], [33, 39], [30, 46], [18, 46]), 'hard')
  pen.part(polygon([13, 36], [35, 36], [35, 40], [13, 40]), 'hard')
}

export const flytrap: Template = {
  anchors: [
    anchors([24, 22], 13, 12, [33, 40], [24, 40], 7),
    anchors([24, 17], 12, 11, [30, 38], [24, 35], 9),
    anchors([24, 19], 13, 12, [32, 40], [24, 39], 12),
  ],
  body(pen) {
    if (pen.stage === 1) {
      pen.part(curve([24, 38], [21, 34], [24, 28], 2.4))
      leaf(pen, [22, 36], [9, 31], 3.4)
      leaf(pen, [26, 36], [39, 31], 3.4)
      pot(pen)
      trap(pen, 24, 22, 13, 7)
      return
    }
    if (pen.stage === 2) {
      for (const [x, y] of [[9, 45], [16, 46], [33, 46], [40, 45]] as const) pen.part(curve([24, 39], [(24 + x) / 2, 40], [x, y], 2.4, 1.1), 'hard')
      pen.part(curve([24, 40], [34, 33], [24, 24], 3.4, 3))
      leaf(pen, [27, 34], [4, 24], 4.6)
      leaf(pen, [27, 34], [44, 27], 4.6)
      trap(pen, 24, 17, 13, 8)
      return
    }
    for (const [x, y] of [[2, 45], [11, 46], [37, 46], [46, 45]] as const) pen.part(curve([24, 38], [(24 + x) / 2, 37], [x, y], 3.6, 1.2), 'hard')
    leaf(pen, [22, 40], [2, 33], 5)
    leaf(pen, [26, 40], [46, 33], 5)
    for (const side of [-1, 1]) {
      pen.part(curve([24, 40], [24 + side * 19, 34], [24 + side * 16, 14], 2.6, 2.2))
      trap(pen, 24 + side * 15.5, 10, 6.5, 5)
    }
    pen.part(curve([24, 42], [24, 36], [24, 28], 5, 4.4))
    trap(pen, 24, 23, 14.5, 8)
    pen.part(union(ellipse(24, 40, 9, 4), ellipse(18, 42, 4, 3), ellipse(30, 42, 4, 3)), 'accent')
  },
  face(pen, a) {
    if (pen.back) return
    const [, y] = a.head
    const lift = byStage(pen.stage, 7, 7, 4)
    pen.eyes(y - lift, a.rx * 0.45)
    if (pen.stage === 1) pen.blush(y - 1, 9)
  },
}

/* Pineapple: a cross-hatched fruit under a spiky leaf crown. */

const crown = (pen: Pen, x: number, y: number, tips: ReadonlyArray<Point>, width: number) => {
  for (const [dx, dy] of tips) pen.part(blade([x + dx * 0.15, y + 1], [x + dx, y + dy], width), 'main')
}

const fruit = (pen: Pen, x: number, y: number, rx: number, ry: number) => {
  const shape = union(ellipse(x, y, rx, ry), ellipse(x, y + ry * 0.2, rx * 1.02, ry * 0.75))
  pen.part(shape, 'glow')
  for (let k = -3; k <= 3; k++) {
    for (const side of [-1, 1]) {
      const at = x + k * 7
      pen.mark(both(shape, curve([at - side * ry, y - ry], [at, y], [at + side * ry, y + ry], 0.55)), 'hard', 'base')
    }
  }
}

export const pineapple: Template = {
  anchors: [
    anchors([24, 30], 12, 12, [34, 40], [24, 38], 7),
    anchors([24, 24], 10, 11, [32, 38], [24, 30], 8),
    anchors([24, 24], 11, 11, [34, 38], [24, 32], 12),
  ],
  body(pen) {
    const clear = (y: number, rx: number) => pen.front(ellipse(24, y, rx, 5.5), 'glow')
    if (pen.stage === 1) {
      pen.pair(ellipse(18, 44, 4, 2.4), 'hard')
      crown(pen, 24, 20, [[-12, -8], [-6, -15], [0, -18], [6, -15], [12, -8]], 3.4)
      fruit(pen, 24, 31, 13, 13)
      clear(32, 9.5)
      return
    }
    if (pen.stage === 2) {
      pen.pair(curve([20, 36], [18, 40], [17, 43], 3, 2.6), 'main')
      pen.pair(ellipse(16, 44, 4.6, 2.2), 'hard')
      crown(pen, 24, 14, [[-13, -4], [-9, -11], [0, -15], [9, -11], [13, -4]], 3.2)
      pen.pair(curve([17, 29], [8, 28], [8, 35], 2.8, 2.6), 'main')
      fruit(pen, 24, 26, 11, 13)
      clear(25, 8.5)
      pen.pair(ellipse(8, 36, 3, 3), 'main')
      // A sliced-ring shield on the right arm.
      const sx = pen.back ? 9 : 39
      pen.part(ellipse(sx, 34, 7.5, 8.5), 'hard')
      pen.part(ellipse(sx, 34, 5, 6), 'glow')
      pen.part(ellipse(sx, 34, 2, 2.4), 'hard')
      return
    }
    // A short cape that starts at the waist, so the skin shows from behind.
    const cape = polygon([12, 37], [36, 37], [44, 45], [35, 43], [30, 46], [24, 43], [18, 46], [13, 43], [4, 45])
    if (!pen.back) pen.part(cape, 'accent')
    pen.pair(curve([19, 39], [15, 41], [15, 43], 4, 3.6), 'hard')
    pen.pair(ellipse(13, 44, 6, 2.6), 'hard')
    crown(pen, 24, 13, [[-21, 0], [-17, -9], [-9, -12], [0, -13], [9, -12], [17, -9], [21, 0]], 3.6)
    fruit(pen, 24, 27, 15, 16)
    clear(25, 8)
    pen.pair(curve([11, 30], [4, 31], [5, 37], 3, 3), 'glow')
    pen.pair(ellipse(5, 39, 4.4, 4), 'hard')
    pen.pair(ellipse(10, 27, 5, 3.6), 'hard')
    pen.part(polygon([11, 37], [18, 38], [24, 37], [30, 38], [37, 37], [35, 41], [24, 42], [13, 41]), 'hard')
    pen.part(polygon([24, 36], [27, 39], [24, 42], [21, 39]), 'accent')
    pen.part(polygon([15, 14], [15, 8], [19, 11], [24, 6], [29, 11], [33, 8], [33, 14]), 'hard')
    if (pen.back) pen.part(cape, 'accent')
  },
  face(pen, a) {
    const [, y] = a.head
    pen.eyes(y, 5)
    pen.mouth(y + 6)
    pen.blush(y + 4, 8)
  },
}

/* Panda: round ears, eye patches and a jointed bamboo. */

const bamboo = (pen: Pen, from: Point, to: Point, r: number) => {
  pen.part(curve(from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], to, r), 'main')
  for (const t of [0.28, 0.62, 0.9]) {
    const x = from[0] + (to[0] - from[0]) * t
    const y = from[1] + (to[1] - from[1]) * t
    pen.part(ellipse(x, y, r + 0.8, 0.9), 'glow', true)
  }
}

const pandaHead = (pen: Pen, y: number, rx: number, ry: number) => {
  pen.pair(ellipse(24 - rx * 0.82, y - ry * 0.75, rx * 0.34, rx * 0.34), 'hard')
  pen.part(ellipse(24, y, rx, ry), 'belly')
  if (!pen.back) pen.pair(ellipse(24 - rx * 0.46, y + 0.5, rx * 0.3, ry * 0.42, 0.6), 'hard', true)
}

export const panda: Template = {
  anchors: [
    anchors([24, 26], 13, 11, [31, 40], [24, 38], 7),
    anchors([24, 16], 11, 9.5, [30, 34], [24, 31], 10),
    anchors([24, 16], 10, 9, [32, 34], [24, 32], 11),
  ],
  body(pen) {
    if (pen.stage === 1) {
      pen.part(ellipse(24, 38, 10, 7.5), 'belly')
      pen.pair(ellipse(16, 43, 5, 3.2), 'hard')
      pandaHead(pen, 26, 13.5, 11.5)
      if (pen.back) {
        bamboo(pen, [33, 45], [40, 25], 2)
        pen.part(ellipse(24, 36, 10, 3), 'hard')
        pen.part(ellipse(24, 43, 3, 2.6), 'belly')
        return
      }
      bamboo(pen, [13, 46], [42, 29], 2.8)
      leaf(pen, [37, 31], [46, 27], 2.4)
      leaf(pen, [38, 31], [39, 21], 2.4)
      pen.pair(ellipse(18, 39.5, 4, 3.4, 0.5), 'hard')
      return
    }
    if (pen.stage === 2) {
      // A wide fighting stance with the staff slung across the back.
      if (!pen.back) bamboo(pen, [6, 40], [42, 4], 2)
      pen.pair(curve([19, 35], [11, 36], [11, 43], 4.4, 3.6), 'hard')
      pen.pair(ellipse(10, 43.5, 5.5, 2.6), 'hard')
      pen.part(ellipse(24, 31, 9.5, 10), 'belly')
      pen.part(ellipse(24, 26, 10.5, 4.5), 'hard')
      pen.part(curve([14, 35], [24, 38], [34, 35], 1.8), 'accent')
      pen.part(curve([28, 37], [33, 40], [34, 44], 1.4, 1), 'accent')
      pandaHead(pen, 16, 11.5, 10)
      // One paw thrust out, one drawn back.
      pen.part(curve([16, 27], [7, 26], [6, 22], 3, 3), 'hard')
      pen.part(ellipse(6, 21, 4.4, 4.4), 'hard')
      pen.part(curve([32, 27], [42, 29], [39, 34], 3, 3), 'hard')
      pen.part(ellipse(38, 34, 3.8, 3.8), 'hard')
      if (pen.back) bamboo(pen, [6, 40], [42, 4], 2)
      return
    }
    // The master: a straw rain cape, a tall leafy staff and a long white brow.
    const staff = () => {
      bamboo(pen, [42, 46], [42, 3], 2)
      leaf(pen, [42, 8], [33, 2], 2.6)
      leaf(pen, [42, 5], [47, 1], 2)
    }
    // Three fringed tiers of straw, the lower ones laid first.
    const tier = (top: number, bottom: number, half: number, material: 'accent' | 'belly') => {
      const fringe: Point[] = []
      for (let i = 6; i >= 0; i--) fringe.push([24 - half + (i * half) / 3, i % 2 ? bottom - 3 : bottom + 1])
      pen.part(polygon([24 - half * 0.6, top], [24 + half * 0.6, top], ...fringe), material)
      for (const k of [-0.6, -0.2, 0.2, 0.6]) pen.mark(curve([24 + half * k * 0.8, top + 2], [24 + half * k, (top + bottom) / 2], [24 + half * k, bottom - 2], 0.5), material, 'dark')
    }
    pen.pair(ellipse(15, 43.5, 6, 2.8), 'hard')
    pen.part(ellipse(24, 34, 10, 10), 'belly')
    tier(32, 44, 19, 'accent')
    tier(26, 37, 17, 'belly')
    tier(20, 30, 14, 'accent')
    pandaHead(pen, 16, 11, 9.5)
    pen.pair(curve([19, 11], [12, 10], [9, 20], 1.5, 0.6), 'glow', true)
    staff()
    pen.part(ellipse(40, 29, 4, 4), 'hard')
    pen.part(ellipse(9, 30, 4, 4), 'hard')
  },
  face(pen, a) {
    if (pen.back) return
    const [, y] = a.head
    pen.eyes(y, a.rx * 0.46)
    pen.front(ellipse(24, y + a.ry * 0.45, 2, 1.3), 'hard')
    pen.mouth(y + a.ry * 0.73, 0)
    if (pen.stage < 3) pen.blush(y + a.ry * 0.5, a.rx * 0.75)
  },
}

/* Boar: a flat snout, upturned tusks and a back of pinecone scales. */

/** One pinecone scale: a rounded shoulder under a raised point. */
const scale = (pen: Pen, x: number, y: number, r: number) => {
  pen.part(union(ellipse(x, y, r, r * 0.8), polygon([x - r, y], [x, y - r * 1.5], [x + r, y])), 'hard')
}

/** Staggered rows of scales filling a dome, lower rows overlapping upper ones. */
const cone = (pen: Pen, x: number, y: number, rx: number, ry: number) => {
  pen.part(ellipse(x, y, rx, ry), 'hard')
  for (let row = 0; row * 4.6 <= ry + 4; row++) {
    const cy = y - ry + 2 + row * 4.6
    const half = rx * Math.sqrt(Math.max(0.12, 1 - ((cy - y) / ry) ** 2))
    const n = Math.max(1, Math.round(half / 3.6))
    for (let i = 0; i <= n; i++) scale(pen, x - half + (i / n) * half * 2, cy, 3.4)
  }
}

const hog = (pen: Pen, y: number, rx: number, ry: number, tusk: number) => {
  const ear = () => {
    pen.part(blade([24 - rx * 0.6, y - ry * 0.55], [24 - rx - 4, y - ry - 2], 3.6), 'main')
  }
  ear()
  pen.mirrored(ear)
  pen.part(ellipse(24, y, rx, ry))
  pen.front(ellipse(24, y + ry * 0.45, rx * 0.56, ry * 0.4))
  const tooth = () => pen.part(curve([24 - rx * 0.52, y + ry * 0.65], [24 - rx * 0.52 - tusk, y + ry * 0.8], [24 - rx * 0.52 - tusk * 0.8, y + ry * 0.75 - tusk * 1.5], 1.8, 0.5), 'belly', true)
  tooth()
  pen.mirrored(tooth)
}

const tree = (pen: Pen, x: number, foot: number, size: number) => {
  pen.part(curve([x, foot], [x, foot - size], [x, foot - size], 1.4), 'hard')
  pen.part(union(ellipse(x, foot - size - 2, size * 0.85, size * 0.65), ellipse(x, foot - size - 5, size * 0.55, size * 0.55)), 'main')
}

export const boar: Template = {
  anchors: [
    anchors([24, 35], 11, 9.5, [34, 38], [24, 40], 8),
    anchors([24, 30], 11, 10, [34, 36], [24, 26], 11),
    anchors([24, 31], 11.5, 10, [36, 36], [24, 24], 13),
  ],
  body(pen) {
    const tailCurl = (y: number) => {
      pen.part(curve([24, y], [31, y - 1], [27, y - 5], 1.3, 1), 'main')
    }
    if (pen.stage === 1) {
      pen.pair(ellipse(16, 43, 4, 3), 'hard')
      cone(pen, 24, 28, 16, 14)
      if (pen.back) {
        pen.part(ellipse(24, 40, 10, 4))
        tailCurl(41)
        return
      }
      hog(pen, 35, 11, 9.5, 2.6)
      return
    }
    if (pen.stage === 2) {
      pen.pair(curve([14, 34], [9, 37], [9, 43], 4.2, 3), 'main')
      pen.pair(ellipse(9, 43.5, 4.2, 2.6), 'hard')
      cone(pen, 24, 24, 19, 19)
      if (pen.back) {
        pen.part(ellipse(24, 38, 13, 5.5))
        pen.pair(ellipse(17, 43.5, 4.4, 2.6), 'hard')
        tailCurl(39)
        return
      }
      pen.pair(ellipse(17, 43.5, 4.4, 2.6), 'hard')
      hog(pen, 32, 11, 10, 4.6)
      return
    }
    // A walking mountain with a grove on its ridge.
    pen.pair(curve([10, 33], [5, 36], [6, 43], 5.5, 4.6), 'main')
    pen.pair(ellipse(6, 43.5, 5.5, 2.8), 'hard')
    tree(pen, 9, 19, 8)
    tree(pen, 39, 19, 8)
    const mountain = polygon([2, 38], [6, 24], [13, 19], [18, 11], [24, 15], [30, 11], [35, 19], [42, 24], [46, 38])
    pen.part(mountain, 'hard')
    for (const [x, y] of [[18, 17], [30, 17], [13, 23], [24, 22], [35, 23], [8, 30], [16, 29], [32, 29], [40, 30], [6, 36], [12, 35], [36, 35], [42, 36]] as const) scale(pen, x, y, 3.6)
    pen.part(polygon([17, 13], [18, 9], [21, 12], [19, 15]), 'belly', true)
    pen.part(polygon([31, 13], [30, 9], [27, 12], [29, 15]), 'belly', true)
    tree(pen, 24, 16, 9)
    pen.pair(ellipse(16, 43.5, 5, 2.8), 'hard')
    if (pen.back) {
      pen.part(ellipse(24, 39, 14, 6))
      tailCurl(40)
      return
    }
    hog(pen, 32, 12, 10.5, 7.5)
  },
  face(pen, a) {
    if (pen.back) return
    const y = byStage(pen.stage, 35, 32, 32)
    pen.eyes(y - 2.5, a.rx * 0.52)
    pen.front(ellipse(24, y + 4, 5.6, 3.8), 'accent')
    for (const x of [21.5, 26.5]) pen.mark(ellipse(x, y + 4, 1, 1.6), 'accent', 'line')
    pen.mouth(y + 9, 4)
  },
}

/* Pheasant: red face patches, a short beak and long barred tail feathers. */

/** A broad feather along a curve: narrow quill, wide vane, pointed tip, barred. */
const plume = (pen: Pen, from: Point, via: Point, to: Point, r: number) => {
  const at = (t: number, k: 0 | 1) => (1 - t) ** 2 * from[k] + 2 * (1 - t) * t * via[k] + t ** 2 * to[k]
  const left: Point[] = []
  const right: Point[] = []
  for (let i = 0; i <= 12; i++) {
    const t = i / 12
    const dx = at(Math.min(1, t + 0.04), 0) - at(Math.max(0, t - 0.04), 0)
    const dy = at(Math.min(1, t + 0.04), 1) - at(Math.max(0, t - 0.04), 1)
    const length = Math.hypot(dx, dy) || 1
    const w = i === 12 ? 0 : r * (t < 0.7 ? 0.35 + t : 1.05 - (t - 0.7) * 2)
    left.push([at(t, 0) - (dy / length) * w, at(t, 1) + (dx / length) * w])
    right.push([at(t, 0) + (dy / length) * w, at(t, 1) - (dx / length) * w])
  }
  const shape = polygon(...left, ...right.reverse())
  pen.part(shape, 'accent')
  pen.mark(curve(from, via, to, 0.55), 'belly', 'base')
  for (const t of [0.38, 0.56]) pen.mark(both(shape, ellipse(at(t, 0), at(t, 1), r * 1.3, 1, Math.atan2(to[1] - from[1], to[0] - from[0]) + Math.PI / 2)), 'hard', 'dark')
  pen.mark(ellipse(at(0.76, 0), at(0.76, 1), r * 0.75, r * 0.75), 'hard', 'dark')
  pen.mark(ellipse(at(0.76, 0), at(0.76, 1), r * 0.36, r * 0.36), 'glow')
}

export const pheasant: Template = {
  anchors: [
    anchors([22, 29], 11, 10, [30, 38], [23, 37], 5),
    anchors([20, 16], 9, 8.5, [28, 36], [22, 30], 6),
    anchors([24, 19], 9, 8.5, [30, 36], [24, 33], 7),
  ],
  body(pen) {
    const legs = (x0: number, x1: number, top: number) => {
      for (const x of [x0, x1]) {
        pen.part(curve([x, top], [x, 42], [x, 44], 1.2), 'hard', true)
        pen.part(polygon([x - 3, 46], [x, 42], [x + 3, 46]), 'hard', true)
      }
    }
    const tuft = (x: number, y: number, size: number) => {
      for (const dx of [-1, 1]) pen.part(blade([x + dx * 3, y + 2], [x + dx * (3 + size * 0.7), y - size], 2), 'hard')
    }
    if (pen.stage === 1) {
      const tail = () => {
        plume(pen, [29, 37], [39, 35], [41, 16], 3.4)
        plume(pen, [29, 39], [40, 43], [47, 28], 3)
      }
      if (!pen.back) tail()
      legs(19, 27, 40)
      pen.part(ellipse(23, 35, 11.5, 9))
      tuft(22, 21, 5)
      pen.part(ellipse(22, 29, 11.5, 10.5))
      if (!pen.back) pen.pair(ellipse(12, 37, 3.2, 4.6, 0.6), 'main')
      else tail()
      return
    }
    if (pen.stage === 2) {
      const tail = () => {
        plume(pen, [28, 36], [45, 28], [35, 2], 3.8)
        plume(pen, [28, 38], [46, 38], [46, 14], 3.4)
      }
      if (!pen.back) tail()
      legs(18, 27, 37)
      pen.part(union(ellipse(24, 33, 10, 8), curve([23, 32], [19, 25], [20, 19], 5, 4.4)))
      pen.front(curve([22, 36], [19, 29], [20, 23], 3.6))
      pen.mark(curve([15, 23], [20, 27], [26, 23], 1.3), 'belly')
      pen.part(curve([26, 30], [35, 32], [34, 39], 4, 1.4), 'hard')
      tuft(20, 8, 7)
      pen.part(ellipse(20, 16, 9.5, 9))
      if (pen.back) tail()
      return
    }
    // An emperor: a fan of separate banded feathers, longer than the bird is tall.
    const fan = () => {
      for (const [x, y, vx, vy, r] of [[1, 41, 9, 26, 4], [2, 24, 9, 19, 4.4], [8, 10, 16, 14, 4.6], [18, 1, 20, 14, 4.6]] as const) {
        plume(pen, [24, 34], [vx, vy], [x, y], r)
        pen.mirrored(() => plume(pen, [24, 34], [vx, vy], [x, y], r))
      }
    }
    if (!pen.back) fan()
    legs(19, 29, 39)
    pen.part(union(ellipse(24, 35, 10, 8), curve([24, 33], [24, 27], [24, 22], 5.5, 4.6)))
    pen.front(curve([24, 40], [24, 32], [24, 25], 4.4))
    for (const y of [31, 35, 39]) pen.mark(curve([20, y], [24, y + 2], [28, y], 0.5), 'belly', 'dark')
    const wing = polygon([17, 28], [8, 33], [10, 36], [7, 39], [12, 40], [12, 44], [20, 37])
    pen.pair(wing, 'main')
    pen.part(union(ellipse(24, 26, 8.5, 3)), 'belly')
    for (const [x, y] of [[17, 7], [24, 4], [31, 7]] as const) {
      pen.part(curve([24, 13], [24 + (x - 24) * 0.4, y + 2], [x, y], 0.9), 'hard', true)
      pen.part(ellipse(x, y, 2, 2), 'accent')
    }
    pen.part(ellipse(24, 19, 9.5, 9))
    if (pen.back) fan()
  },
  face(pen, a) {
    if (pen.back) return
    const [x, y] = a.head
    for (const side of [-1, 1]) pen.mark(ellipse(x + side * a.rx * 0.55, y, 4.2, 4.6), 'accent')
    pen.faceAt(x, () => pen.eyes(y - 1, a.rx * 0.52))
    pen.part(polygon([x - 3, y + 3], [x + 3, y + 3], [x, y + byStage(pen.stage, 8, 8, 9)]), 'hard')
  },
}

/* Mole: a lumpy sweet potato with shovel claws and heart-shaped potato leaves. */

const heart = (pen: Pen, x: number, y: number, r: number) => {
  pen.part(union(ellipse(x - r * 0.5, y, r * 0.65, r * 0.65), ellipse(x + r * 0.5, y, r * 0.65, r * 0.65), polygon([x - r * 1.1, y + r * 0.2], [x + r * 1.1, y + r * 0.2], [x, y + r * 1.5])), 'main')
  pen.mark(curve([x, y], [x, y + r * 0.6], [x, y + r * 1.2], 0.55), 'main', 'light')
}

const paw = (pen: Pen, x: number, y: number, r: number) => {
  pen.part(ellipse(x, y, r, r * 0.85), 'hard')
  for (const dx of [-1, 0, 1]) pen.part(blade([x + dx * r * 0.6, y + r * 0.3], [x + dx * r * 0.8, y + r * 1.25], r * 0.24), 'belly', true)
}

const soil = (pen: Pen, rx: number, ry: number) => {
  pen.part(both(union(ellipse(24, 46, rx, ry), ellipse(24 - rx * 0.6, 45, rx * 0.4, ry * 0.8), ellipse(24 + rx * 0.62, 45, rx * 0.38, ry * 0.7)), above(46)), 'hard')
  for (const dx of [-0.6, -0.15, 0.35, 0.7]) pen.mark(ellipse(24 + rx * dx, 43 - (dx > 0 ? 1 : 0), 1.6, 1.2), 'hard', 'dark')
}

export const mole: Template = {
  anchors: [
    anchors([24, 30], 12, 11, [34, 40], [24, 39], 8),
    anchors([24, 22], 11, 11, [34, 36], [24, 31], 11),
    anchors([24, 21], 11, 11, [36, 34], [24, 30], 13),
  ],
  body(pen) {
    const potato = (top: number, w: number, bottom: number) => {
      const mid = (top + bottom) / 2
      pen.part(union(ellipse(24, mid + 3, w, (bottom - top) / 2 - 2), ellipse(23, top + w * 0.8, w * 0.8, w * 0.85), ellipse(25, bottom - 6, w * 0.92, 6)), 'accent')
      for (const [x, y] of [[-0.62, 0.3], [0.55, -0.55], [0.68, 0.5]] as const) pen.mark(curve([24 + w * x - 2, mid + y * 12], [24 + w * x, mid + y * 12 + 1], [24 + w * x + 2, mid + y * 12], 0.55), 'accent', 'dark')
    }
    const sprout = (y: number, size: number) => {
      pen.part(curve([24, y + 2], [23, y - 3], [24, y - 4], 1), 'main', true)
      heart(pen, 24 - size - 1, y - size - 1, size)
      heart(pen, 24 + size + 1, y - size - 2, size * 0.85)
    }
    if (pen.stage === 1) {
      sprout(20, 4)
      potato(18, 13.5, 45)
      paw(pen, 12, 39, 4)
      pen.mirrored(() => paw(pen, 12, 39, 4))
      if (pen.back) pen.part(curve([24, 40], [28, 43], [31, 41], 1.4, 0.6), 'hard')
      return
    }
    if (pen.stage === 2) {
      sprout(11, 5)
      potato(10, 12, 46)
      soil(pen, 19, 8)
      const arm = () => {
        pen.part(curve([16, 29], [7, 27], [7, 33], 3.6, 3.4), 'accent')
        paw(pen, 7.5, 34, 5.5)
      }
      arm()
      pen.mirrored(arm)
      return
    }
    // The tuber lord heaves out of the earth with vines trailing from its back.
    const vine = () => {
      pen.part(curve([19, 18], [1, 4], [5, 24], 1.2, 0.8), 'main')
      heart(pen, 7, 7, 4.6)
      heart(pen, 4, 23, 3.4)
    }
    vine()
    pen.mirrored(vine)
    heart(pen, 24, 1.5, 4.6)
    sprout(9, 5)
    potato(8, 14, 46)
    if (pen.back) {
      for (const [x, y] of [[18, 20], [30, 25], [21, 32]] as const) heart(pen, x, y, 3.6)
    }
    soil(pen, 23, 10)
    const arm = () => {
      pen.part(curve([14, 27], [3, 24], [7, 34], 4.4, 4.4), 'accent')
      paw(pen, 8, 35, 7)
    }
    arm()
    pen.mirrored(arm)
  },
  face(pen, a) {
    if (pen.back) return
    const [, y] = a.head
    pen.front(ellipse(24, y + 5.5, a.rx * 0.6, 4.8))
    pen.eyes(y - 1, a.rx * 0.45)
    pen.part(ellipse(24, y + 4, 2.8, 2), 'hard')
    pen.mouth(y + 8.5, 3)
    for (const side of [-1, 1]) {
      for (const dy of [3.5, 7]) pen.mark(curve([24 + side * 6, y + dy], [24 + side * 9, y + dy], [24 + side * 12, y + dy + (dy > 5 ? 1.5 : -1.5)], 0.55), 'main', 'line')
    }
  },
}

/* Scarecrow: a conical bamboo hat, straw bundles and a stitched mouth. */

const straw = (pen: Pen, x: number, y: number, dx: number, dy: number, spread: number) => {
  const length = Math.hypot(dx, dy) || 1
  for (const k of [-1, 0, 1]) {
    pen.part(blade([x, y], [x + dx - (dy / length) * spread * k, y + dy + (dx / length) * spread * k], 2), 'glow', true)
  }
}

const hat = (pen: Pen, y: number, w: number, h: number) => {
  const shape = polygon([24 - w, y], [24, y - h], [24 + w, y], [24 + w - 3, y + 2.5], [24 - w + 3, y + 2.5])
  pen.part(shape, 'hard')
  for (const k of [-0.55, 0, 0.55]) pen.mark(curve([24, y - h], [24 + w * k * 0.6, y - h / 2], [24 + w * k, y + 2], 0.5), 'hard', 'light')
}

export const scarecrow: Template = {
  anchors: [
    anchors([24, 28], 11, 10, [30, 40], [24, 40], 6),
    anchors([24, 18], 9, 8.5, [30, 34], [24, 31], 5),
    anchors([24, 19], 9, 8.5, [32, 36], [24, 32], 8),
  ],
  body(pen) {
    const patch = (x: number, y: number) => {
      pen.mark(polygon([x - 2.5, y - 2.5], [x + 2.5, y - 2], [x + 2, y + 2.5], [x - 2.5, y + 2]), 'accent')
    }
    if (pen.stage === 1) {
      straw(pen, 20, 41, -4, 5, 2.5)
      straw(pen, 28, 41, 4, 5, 2.5)
      straw(pen, 18, 37, -10, 1, 4)
      straw(pen, 30, 37, 10, 1, 4)
      pen.part(polygon([19, 34], [29, 34], [33, 43], [15, 43]), 'main')
      patch(28, 40)
      pen.part(ellipse(24, 28, 11.5, 10.5), 'belly')
      hat(pen, 21, 19, 13)
      return
    }
    if (pen.stage === 2) {
      pen.part(curve([24, 34], [24, 40], [24, 46], 2.2), 'hard')
      straw(pen, 24, 36, -7, 7, 3)
      straw(pen, 24, 36, 7, 7, 3)
      pen.part(curve([6, 28], [24, 26], [42, 28], 1.6), 'hard')
      straw(pen, 9, 28, -7, 2, 5)
      straw(pen, 39, 28, 7, 2, 5)
      pen.part(polygon([9, 24], [20, 24], [28, 24], [39, 24], [39, 31], [31, 31], [33, 39], [28, 36], [24, 40], [20, 36], [15, 39], [17, 31], [9, 31]), 'main')
      patch(29, 33)
      patch(13, 28)
      pen.part(curve([17, 33], [24, 35], [31, 33], 1.2), 'glow', true)
      pen.part(ellipse(24, 18, 9.5, 9), 'belly')
      hat(pen, 12, 18, 11)
      if (pen.back) pen.mark(curve([24, 26], [24, 30], [24, 36], 0.6), 'main', 'line')
      return
    }
    // The harvest god: a halo of rice ears, a straw cape and arms flung wide.
    for (const [x, y, vx, vy] of [[2, 22, 3, 8], [8, 9, 11, 2], [18, 3, 21, 0]] as const) {
      const ear = () => {
        pen.part(curve([20, 22], [vx, vy], [x, y], 1), 'hard', true)
        for (const t of [0.6, 0.73, 0.86, 1]) {
          const at = (k: 0 | 1, from: number, via: number, to: number) => (1 - t) ** 2 * from + 2 * (1 - t) * t * via + t ** 2 * to + k
          pen.part(ellipse(at(0, 20, vx, x), at(0, 22, vy, y), 2.5, 2.5), 'glow')
        }
      }
      ear()
      pen.mirrored(ear)
    }
    pen.part(curve([24, 40], [24, 43], [24, 46], 2.6), 'hard')
    pen.part(curve([5, 28], [24, 25], [43, 28], 2), 'hard')
    straw(pen, 8, 29, -6, 6, 4)
    straw(pen, 40, 29, 6, 6, 4)
    const cape = polygon([14, 24], [34, 24], [44, 42], [39, 40], [37, 45], [32, 41], [28, 46], [24, 42], [20, 46], [16, 41], [11, 45], [9, 40], [4, 42])
    pen.part(polygon([8, 25], [40, 25], [40, 32], [8, 32]), 'main')
    pen.part(cape, 'glow')
    for (const [x, y] of [[13, 40], [20, 42], [28, 42], [35, 40]] as const) pen.mark(curve([24 + (x - 24) * 0.45, 28], [x, 34], [x, y], 0.55), 'hard', 'base')
    patch(16, 34)
    patch(32, 37)
    pen.part(polygon([13, 24], [35, 24], [33, 29], [29, 27], [27, 32], [24, 28], [21, 32], [19, 27], [15, 29]), 'main')
    pen.part(ellipse(24, 19, 9.5, 9), 'belly')
    hat(pen, 13, 17, 9)
  },
  face(pen, a) {
    if (pen.back) return
    const [, y] = a.head
    pen.eyes(y, a.rx * 0.48)
    const m = y + a.ry * 0.68
    pen.mark(curve([19.5, m - 0.5], [24, m + 1.5], [28.5, m - 0.5], 0.5), 'hard', 'line')
    for (const x of [21, 24, 27]) pen.mark(curve([x, m - 0.6], [x, m], [x, m + 1.2], 0.45), 'hard', 'line')
    pen.blush(y + 4, a.rx * 0.75)
  },
}
