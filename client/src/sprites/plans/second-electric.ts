import { below, both, curve, ellipse, mirror, polygon, union, type Point, type Shape } from '../raster.ts'
import type { Material, Pen } from '../pen.ts'
import { anchors, byStage, type Template } from './kit.ts'

const rect = (x0: number, y0: number, x1: number, y1: number, cut = 0): Shape =>
  polygon([x0 + cut, y0], [x1 - cut, y0], [x1, y0 + cut], [x1, y1 - cut], [x1 - cut, y1], [x0 + cut, y1], [x0, y1 - cut], [x0, y0 + cut])

const orb = (x: number, y: number, r: number) => ellipse(x, y, r, r)

/** A lightning bolt hanging from (x, y), `h` tall. */
const bolt = (x: number, y: number, w: number, h: number): Shape =>
  polygon([x - w * 0.2, y], [x + w, y], [x + w * 0.25, y + h * 0.42], [x + w * 0.9, y + h * 0.42], [x - w * 0.7, y + h], [x - w * 0.1, y + h * 0.56], [x - w * 0.85, y + h * 0.56])

/** A thick forked stroke of lightning through the given corners, tapering to its end. */
const zap = (r0: number, r1: number, ...points: Point[]): Shape =>
  union(
    ...points.slice(1).map((to, i) => {
      const from = points[i]!
      const at = (k: number) => r0 + ((r1 - r0) * k) / (points.length - 1)
      return curve(from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], to, at(i), at(i + 1))
    }),
  )

/** A one-pixel thread between design points, for webs and wing veins. */
function thread(pen: Pen, [x0, y0]: Point, [x1, y1]: Point, color: number) {
  const [ax, ay] = pen.place([x0, y0])
  const [bx, by] = pen.place([x1, y1])
  const steps = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1))
  for (let i = 0; i <= steps; i++) pen.dot(ax + ((bx - ax) * i) / steps, ay + ((by - ay) * i) / steps, color)
}

// ---------------------------------------------------------------- robot

export const robot: Template = {
  anchors: [
    anchors([24, 29], 13, 12, [34, 40], [24, 40], 7),
    anchors([24, 17], 11, 9, [31, 36], [24, 32], 8),
    anchors([24, 19], 12, 11, [36, 40], [24, 34], 10),
  ],
  body(pen) {
    const antenna = (x: number, y: number, tx: number, ty: number) => {
      pen.part(curve([x, y], [x, (y + ty) / 2], [tx, ty], 0.9), 'hard', true)
      pen.part(orb(tx, ty, 2.6), 'glow')
    }
    const stick = (x: number, y: number, h: number) => {
      pen.part(curve([x, y], [x, y - h / 2], [x, y - h], 1.7), 'belly')
      pen.part(orb(x, y - h - 1, 3), 'accent')
    }
    const screen = (shape: Shape) => {
      if (pen.back) return
      pen.part(shape, 'belly', true)
    }
    const vents = (x0: number, x1: number, ys: number[]) => {
      if (pen.back) for (const y of ys) pen.mark(rect(x0, y, x1, y + 1.4), 'main', 'line')
    }
    if (pen.stage === 1) {
      pen.pair(rect(15, 40, 22, 45.5, 1.5), 'accent')
      antenna(15, 17, 9, 7)
      stick(32, 17, 7)
      pen.pair(rect(3.5, 26, 9, 35, 1), 'accent')
      pen.part(rect(7, 15, 41, 42, 4))
      screen(rect(11, 19, 37, 37, 2.5))
      pen.mark(orb(17, 40, 1.4), 'accent')
      pen.mark(orb(31, 40, 1.4), 'glow')
      vents(16, 32, [25, 30, 35])
      return
    }
    if (pen.stage === 2) {
      pen.pair(rect(17, 37, 22, 44, 0.5), 'hard')
      pen.pair(rect(13, 41.5, 22, 45.5, 1.5), 'accent')
      antenna(17, 9, 12, 3)
      pen.part(rect(16, 26, 32, 39, 2))
      pen.part(curve([17, 29], [8, 28], [8, 36], 2.4), 'hard')
      pen.part(rect(4, 34, 12, 41, 2.5), 'accent')
      pen.part(curve([31, 29], [40, 30], [40, 25], 2.4), 'hard')
      stick(40, 25, 6)
      if (!pen.back) {
        pen.mark(rect(18, 31, 30, 37, 1), 'accent')
        pen.mark(orb(21, 34, 1.5), 'glow')
        pen.mark(orb(27, 34, 1.5), 'belly')
      }
      pen.part(rect(12, 7, 36, 27, 3))
      screen(rect(14.5, 9.5, 33.5, 24.5, 2))
      vents(18, 30, [12, 17, 32])
      return
    }
    // A whole arcade cabinet on legs: marquee, screen, jutting control deck and heavy arms.
    pen.pair(rect(13, 38, 21, 44, 1), 'hard')
    pen.pair(rect(9, 41, 22, 45.5, 1.5), 'accent')
    pen.pair(curve([13, 25], [3, 22], [6, 35], 3.4), 'hard')
    pen.pair(rect(1.5, 33, 11, 42, 3), 'accent')
    pen.pair(orb(9, 20, 6), 'accent')
    stick(42, 17, 9)
    pen.part(polygon([11, 9], [37, 9], [36, 31], [34, 40], [14, 40], [12, 31]))
    pen.part(polygon([10, 1], [38, 1], [40, 10], [8, 10]), 'accent')
    if (pen.back) {
      pen.mark(rect(16, 14, 32, 31, 2), 'main', 'dark')
      vents(19, 29, [17, 21, 25])
      pen.mark(bolt(24, 2.5, 4, 7), 'glow')
      pen.part(curve([24, 33], [30, 46], [39, 44], 1.4), 'accent', true)
      return
    }
    for (const x of [13, 19, 25, 31]) pen.mark(rect(x, 3.5, x + 4, 7.5), 'glow', x % 12 === 1 ? 'base' : 'dark')
    screen(rect(13.5, 11.5, 34.5, 28, 2))
    pen.part(polygon([10, 29], [38, 29], [41, 36], [7, 36]), 'hard')
    stick(14, 33, 4)
    for (const [x, y, m] of [[28, 32, 'accent'], [33, 32, 'glow'], [30.5, 34.5, 'belly']] as const) pen.mark(orb(x, y, 1.6), m)
    pen.mark(rect(20, 37.5, 28, 39), 'main', 'line')
  },
  face(pen, a) {
    const y = a.head[1]
    pen.eyes(y - byStage(pen.stage, 2, 2, 1), byStage(pen.stage, 5.5, 4.5, 5))
    pen.mouth(y + byStage(pen.stage, 5, 5, 5))
    if (pen.stage < 3) pen.blush(y + 3, a.rx * 0.65)
  },
}

// ---------------------------------------------------------------- eel

export const eel: Template = {
  anchors: [
    anchors([19, 29], 11, 10.5, [34, 40], [33, 40]),
    anchors([19, 14], 10.5, 9, [36, 40], [27, 33]),
    anchors([15, 11], 10.5, 9, [40, 38], [24, 36]),
  ],
  floats: true,
  body(pen) {
    /** One stretch of body with its fin riding along the outer side. */
    const fin = (from: Point, via: Point, to: Point, r0: number, r1: number) => pen.part(curve(from, via, to, r0, r1), 'accent')
    const spots = (list: ReadonlyArray<Point>, r: number) => {
      for (const [x, y] of list) pen.part(orb(x, y, r), 'glow', true)
    }
    const whiskers = (y: number, w: number) => {
      pen.pair(curve([24 - w, y], [24 - w - 7, y - 1], [24 - w - 6, y + 7], 0.8), 'accent', true)
    }
    if (pen.stage === 1) {
      fin([24, 36], [30, 49], [40, 40], 7, 5)
      fin([40, 40], [50, 30], [40, 24], 5, 2)
      fin([21, 26], [31, 14], [33, 26], 4.5, 3)
      pen.part(curve([24, 37], [31, 47], [39, 39], 6, 4))
      pen.part(curve([39, 39], [46, 31], [39, 27], 4, 1.4))
      pen.part(ellipse(19, 30, 12, 11))
      pen.front(ellipse(19, 36.5, 8, 4))
      pen.pair(ellipse(9, 39, 3, 4.5, 0.8), 'accent')
      if (pen.back) spots([[29, 41], [37, 38], [42, 32]], 1.5)
      return
    }
    if (pen.stage === 2) {
      // One long S-shaped wave.
      fin([23, 13], [47, 15], [31, 29], 7, 6)
      fin([31, 29], [6, 38], [21, 45], 6, 5)
      fin([21, 45], [40, 50], [46, 28], 5, 1.5)
      pen.part(curve([21, 16], [41, 20], [27, 30], 6, 5))
      pen.part(curve([27, 30], [7, 41], [22, 43], 5, 4.2))
      pen.part(curve([22, 43], [41, 46], [43, 29], 4.2, 1.4))
      pen.front(curve([20, 22], [34, 24], [23, 32], 2))
      spots([[31, 21], [17, 37], [35, 42]], 1.5)
      pen.part(ellipse(19, 15, 11.5, 10))
      pen.front(ellipse(19, 21, 7.5, 3.5))
      pen.faceAt(19, () => whiskers(19, 9))
      return
    }
    // The abyss dragon: a body that strikes downwards like forked lightning.
    for (const [x, y, tx, ty] of [[30, 7, 34, -1], [40, 13, 48, 10], [11, 29, 1, 25], [13, 42, 4, 47]] as const) {
      pen.part(polygon([x - 3, y + 2], [tx, ty], [x + 3, y + 2]), 'accent')
    }
    fin([20, 8], [52, 4], [34, 22], 5.5, 5)
    fin([34, 22], [-4, 29], [11, 40], 5, 4.5)
    fin([11, 40], [24, 52], [47, 30], 4.5, 1)
    pen.part(curve([19, 11], [48, 8], [33, 23], 4.5, 4))
    pen.part(curve([33, 23], [-1, 32], [13, 40], 4, 4))
    pen.part(curve([13, 40], [26, 49], [45, 31], 4, 1.4))
    spots([[39, 12], [23, 28], [10, 36], [23, 43], [35, 40]], 1.8)
    pen.part(orb(44, 29, 3.4), 'glow')
    // Fin frill, jaw and a lantern lure.
    pen.part(polygon([9, 13], [0.5, 4], [9, 11], [0.5, 16], [10, 21]), 'accent')
    pen.part(curve([14, 6], [13, -2], [22, 0], 1), 'hard', true)
    pen.part(orb(23, 1, 3), 'glow')
    pen.part(union(ellipse(15, 12, 11.5, 9.5), ellipse(15, 18, 9.5, 6.5)))
    pen.front(ellipse(15, 20, 8.5, 4))
    pen.faceAt(15, () => whiskers(17, 9))
  },
  face(pen, a) {
    const [x, y] = a.head
    pen.faceAt(x, () => {
      pen.eyes(y - 1, a.rx * 0.48)
      pen.mouth(y + byStage(pen.stage, 6, 6, 8), pen.stage === 3 ? 3 : undefined)
      if (pen.stage === 1) pen.blush(y + 4, 8)
    })
  },
}

// ---------------------------------------------------------------- spider

export const spider: Template = {
  anchors: [
    anchors([24, 31], 11, 10, [33, 38], [24, 22], 12),
    anchors([24, 29], 10, 9, [33, 30], [24, 15], 15),
    anchors([24, 29], 10, 9, [36, 30], [24, 15], 20),
  ],
  body(pen) {
    /** Hip, knee, toe: two straight segments read as a jointed leg. */
    const leg = (hip: Point, knee: Point, toe: Point, r: number) => {
      pen.pair(curve(hip, [(hip[0] + knee[0]) / 2, (hip[1] + knee[1]) / 2], knee, r, r * 0.85), 'accent')
      pen.pair(curve(knee, [(knee[0] + toe[0]) / 2, (knee[1] + toe[1]) / 2], toe, r * 0.85, r * 0.5), 'accent')
      pen.pair(orb(knee[0], knee[1], r * 1.15), 'main', true)
    }
    const abdomen = (y: number, rx: number, ry: number) => {
      pen.part(ellipse(24, y, rx, ry))
      pen.mark(bolt(24, y - ry + 1.5, rx * 0.45, ry * (pen.back ? 1.75 : 1.2)), 'accent')
      if (pen.back) for (const dx of [-0.65, 0.65]) pen.mark(orb(24 + dx * rx, y + 1, 2.2), 'glow')
    }
    const palps = (y: number) => {
      if (!pen.back) pen.pair(curve([21, y], [19.5, y + 3], [21.5, y + 5], 1.8, 1.2), 'belly')
    }
    if (pen.stage === 1) {
      leg([16, 32], [7, 27], [4, 36], 2)
      leg([16, 35], [6, 33], [4, 43], 2)
      leg([17, 38], [9, 39], [9, 45], 2)
      leg([20, 39], [16, 42], [16, 45], 2)
      if (!pen.back) abdomen(21, 11, 9)
      pen.part(ellipse(24, 33, 12, 10))
      pen.front(ellipse(24, 37, 7, 4.5))
      if (pen.back) abdomen(29, 12, 11)
      return
    }
    if (pen.stage === 2) {
      leg([19, 27], [9, 11], [2, 20], 1.5)
      leg([17, 30], [5, 24], [2, 34], 1.5)
      leg([17, 33], [7, 33], [5, 45], 1.5)
      leg([20, 36], [13, 38], [14, 45], 1.5)
      if (!pen.back) abdomen(15, 12, 11)
      pen.part(ellipse(24, 30, 10.5, 9.5))
      pen.front(ellipse(24, 34, 6, 4))
      palps(36)
      if (pen.back) abdomen(22, 13, 13)
      return
    }
    // A web across the sky behind long arching legs.
    const hub: Point = [24, 22]
    const spokes: Point[] = [[2, 3], [13, 1], [24, 0.5], [35, 1], [46, 3], [47, 22], [1, 22], [4, 40], [44, 40]]
    for (const tip of spokes) thread(pen, hub, tip, pen.palette.glow.base)
    for (const k of [0.45, 0.7, 0.95]) {
      const ring: Point[] = [[4, 40], [1, 22], [2, 3], [13, 1], [24, 0.5], [35, 1], [46, 3], [47, 22], [44, 40]].map(([x, y]) => [24 + (x! - 24) * k, 22 + (y! - 22) * k])
      for (let i = 1; i < ring.length; i++) thread(pen, ring[i - 1]!, ring[i]!, pen.palette.glow.base)
    }
    leg([18, 25], [9, 3], [2, 14], 2)
    leg([16, 29], [4, 17], [2, 31], 2)
    leg([16, 33], [6, 29], [4, 45], 2)
    leg([20, 37], [13, 37], [15, 45], 2)
    if (!pen.back) abdomen(15, 11, 11)
    pen.part(ellipse(24, 30, 11, 10))
    pen.front(ellipse(24, 34.5, 7, 4.5))
    if (!pen.back) {
      pen.part(polygon([16, 22], [15, 14], [20, 20], [24, 13], [28, 20], [33, 14], [32, 22]), 'glow')
      pen.pair(polygon([19, 37], [22, 37], [21, 43]), 'belly')
    }
    if (pen.back) abdomen(22, 12.5, 14)
  },
  face(pen, a) {
    const y = a.head[1]
    pen.eyes(y + 1, 4.8)
    pen.mouth(y + 7)
    if (pen.back) return
    // Two extra pairs of little eyes above and beside the big ones.
    for (const [x, dy] of [[3.2, -5.5], [8.3, -3]] as const) {
      for (const side of [-1, 1]) {
        pen.mark(orb(24 + side * x, y + dy, 1.5), 'glow', 'line')
        const [px, py] = pen.place([24 + side * x, y + dy])
        pen.dot(px - 0.5, py - 0.5, 0xffffff)
      }
    }
  },
}

// ---------------------------------------------------------------- owl

export const owl: Template = {
  anchors: [
    anchors([24, 29], 14, 11, [33, 40], [24, 40], 6),
    anchors([24, 17], 13, 11, [31, 37], [24, 33], 7),
    anchors([24, 23], 12, 10, [33, 38], [24, 36], 8),
  ],
  body(pen) {
    const talons = (x: number) => {
      pen.pair(union(ellipse(x, 44, 4, 2), rect(x - 1, 39, x + 1, 44)), 'hard')
      pen.mark(union(rect(x - 2, 44, x - 1, 46), rect(x + 1, 44, x + 2, 46)), 'hard', 'line')
    }
    /** The facial disc is a radar dish: a dark rim around two pale hollows. */
    const dish = (y: number, r: number) => {
      if (pen.back) return
      pen.part(union(orb(24 - r * 0.45, y, r * 0.8), orb(24 + r * 0.45, y, r * 0.8)), 'accent', true)
      pen.part(union(orb(24 - r * 0.45, y, r * 0.62), orb(24 + r * 0.45, y, r * 0.62)), 'belly', true)
    }
    const beak = (y: number) => {
      if (!pen.back) pen.part(polygon([21.5, y], [26.5, y], [24, y + 4]), 'hard')
    }
    const feathers = (ys: number[], w: number) => {
      for (const y of ys) pen.mark(curve([24 - w, y], [24, y + 3], [24 + w, y], 0.7), 'main', 'dark')
    }
    const mast = (y: number, h: number) => {
      pen.part(rect(23, y - h, 25, y + 2), 'hard', true)
      pen.part(orb(24, y - h - 1, 2.6), 'glow')
    }
    if (pen.stage === 1) {
      talons(19)
      mast(19, 6)
      pen.pair(polygon([12, 25], [9, 14], [20, 20]))
      pen.pair(ellipse(10, 35, 3.5, 7, 0.45), 'accent')
      pen.part(ellipse(24, 31, 15, 13))
      dish(29, 11.5)
      beak(31)
      pen.front(ellipse(24, 40, 8, 3))
      if (pen.back) feathers([26, 32, 38], 9)
      return
    }
    if (pen.stage === 2) {
      talons(19)
      const wing = polygon([17, 24], [6, 23], [2, 30], [6, 31], [3, 37], [9, 36], [9, 42], [18, 37])
      if (!pen.back) pen.pair(wing, 'accent')
      pen.part(ellipse(24, 32, 10, 10))
      pen.front(ellipse(24, 33, 6.5, 8))
      for (const y of [31, 35, 39]) pen.front(curve([20, y], [24, y + 2], [28, y], 0.6), 'hard')
      if (pen.back) pen.pair(wing, 'accent')
      pen.pair(polygon([13, 13], [6, 1], [20, 8]))
      pen.part(ellipse(24, 17, 14, 11.5))
      dish(17, 12)
      beak(19)
      if (pen.back) feathers([14, 30, 36], 8)
      return
    }
    // A sage: wings hanging as a cloak, and a great tracking dish worn as a crown.
    talons(18)
    const cloak = polygon([17, 22], [6, 19], [1, 29], [2, 45], [7, 41], [10, 46], [14, 41], [19, 44], [20, 32])
    if (!pen.back) pen.pair(cloak, 'accent')
    pen.part(ellipse(24, 35, 11, 9))
    pen.front(ellipse(24, 36, 7, 7))
    for (const y of [35, 39]) pen.front(curve([19, y], [24, y + 2], [29, y], 0.6), 'hard')
    if (pen.back) {
      pen.pair(cloak, 'accent')
      pen.part(polygon([18, 28], [30, 28], [34, 41], [24, 46], [14, 41]))
      feathers([33, 38], 7)
    } else {
      pen.pair(orb(5, 32, 1.6), 'glow', true)
      pen.pair(orb(9, 39, 1.6), 'glow', true)
    }
    // Dish first so that the head hides its underside.
    pen.part(rect(22, 11, 26, 16), 'hard', true)
    pen.part(both(ellipse(24, 7, 15, 8), below(7)), 'hard')
    pen.part(ellipse(24, 7, 15, 2.8), 'belly', true)
    pen.part(curve([24, 7], [24, 5], [24, 3], 0.9), 'accent', true)
    pen.part(orb(24, 3, 2.4), 'glow')
    pen.pair(curve([17, 0.5], [13, 2], [15, 5], 0.7), 'glow', true)
    pen.pair(polygon([14, 20], [5, 12], [20, 15]))
    pen.part(ellipse(24, 23, 13.5, 10.5))
    dish(23, 11.5)
    beak(25)
    if (pen.back) feathers([21, 27], 8)
  },
  face(pen, a) {
    const y = a.head[1]
    pen.eyes(y - 1, a.rx * 0.46, pen.look.eyes % 2 ? 5 : 0)
    if (pen.stage === 1) pen.blush(y + 5, 9)
    // The beak is the mouth.
  },
}

// ---------------------------------------------------------------- hedgehog

/** A fan of quills: tips on the outer ellipse, roots on the inner one. */
const quills = (cx: number, cy: number, rx: number, ry: number, n: number, depth: number, from: number, to: number): Shape => {
  const points: Point[] = [[cx, cy + 2]]
  const at = (deg: number, k: number): Point => [cx + Math.cos((deg * Math.PI) / 180) * rx * k, cy + Math.sin((deg * Math.PI) / 180) * ry * k]
  const step = (to - from) / n
  for (let i = 0; i <= n; i++) {
    points.push(at(from + step * i, 1))
    if (i < n) points.push(at(from + step * (i + 0.5), depth))
  }
  return polygon(...points)
}

export const hedgehog: Template = {
  anchors: [
    anchors([24, 34], 11, 9, [36, 40], [24, 24], 7),
    anchors([24, 24], 11, 10, [36, 40], [24, 36], 8),
    anchors([24, 28], 11, 10, [38, 40], [24, 18], 11),
  ],
  body(pen) {
    const paws = (x: number, rx: number) => pen.pair(ellipse(x, 44, rx, 2.4), 'belly')
    /** A pale heart of a face with a long nose that juts out. */
    const snout = (y: number, w: number) => {
      pen.pair(orb(24 - w * 0.85, y - w * 0.6, w * 0.34), 'main')
      pen.part(union(ellipse(24, y, w, w * 0.8), ellipse(24, y + w * 0.35, w * 0.8, w * 0.65)))
      pen.front(union(orb(24 - w * 0.4, y - 1, w * 0.52), orb(24 + w * 0.4, y - 1, w * 0.52), ellipse(24, y + w * 0.45, w * 0.7, w * 0.52)))
      if (pen.back) return
      // The long nose: a cone from between the eyes, ending in a black button.
      pen.part(polygon([23, y - 1], [25, y - 1], [24 + w * 0.42, y + w * 0.55], [24 - w * 0.42, y + w * 0.55]), 'belly')
      pen.part(ellipse(24, y + w * 0.22, 1.9, 1.5), 'accent', true)
    }
    const rows = (list: ReadonlyArray<Point>) => {
      if (!pen.back) return
      for (const [x, y] of list) pen.part(polygon([x - 3, y - 2], [x, y + 5], [x + 3, y - 2]), 'hard')
    }
    if (pen.stage === 1) {
      paws(17, 4.5)
      pen.part(quills(24, 32, 21, 21, 9, 0.66, 150, 390), 'hard')
      pen.part(ellipse(24, 33, 14, 11.5), pen.back ? 'hard' : 'main')
      if (!pen.back) snout(34, 11.5)
      rows([[24, 22], [17, 28], [31, 28], [24, 34]])
      return
    }
    if (pen.stage === 2) {
      paws(16, 5)
      pen.part(quills(24, 25, 23, 24, 11, 0.66, 145, 395), 'accent')
      pen.part(quills(24, 27, 18, 18, 9, 0.72, 150, 390), 'hard')
      pen.part(ellipse(24, 35, 10.5, 10), pen.back ? 'hard' : 'main')
      pen.front(ellipse(24, 37, 6.5, 7.5))
      pen.pair(curve([16, 33], [11, 34], [11, 39], 2.6, 2.4))
      if (!pen.back) snout(24, 11.5)
      else {
        pen.part(orb(24, 24, 11), 'hard')
        rows([[24, 14], [16, 21], [32, 21], [24, 26], [17, 34], [31, 34]])
      }
      return
    }
    // Each great quill is itself a bolt of lightning.
    pen.pair(zap(3, 0.7, [15, 25], [7, 20], [9, 14], [1, 7]), 'glow')
    pen.pair(zap(3, 0.7, [13, 33], [6, 29], [7, 25], [0.5, 23]), 'glow')
    pen.pair(zap(3, 0.7, [13, 40], [6, 37], [7, 43], [0.5, 42]), 'glow')
    pen.part(zap(3.4, 0.7, [23, 17], [28, 9], [20, 8], [25, -2]), 'glow')
    paws(14, 6)
    pen.part(quills(24, 29, 16, 18, 11, 0.7, 140, 400), 'accent')
    pen.part(quills(24, 31, 14, 14, 9, 0.72, 150, 390), 'hard')
    pen.part(ellipse(24, 37, 13, 9), pen.back ? 'hard' : 'main')
    pen.front(ellipse(24, 40, 7.5, 5))
    pen.pair(curve([15, 35], [10, 37], [11, 42], 3.4, 3))
    if (!pen.back) {
      pen.part(polygon([13, 23], [12, 13], [18, 18], [24, 10], [30, 18], [36, 13], [35, 23]), 'hard')
      snout(28, 12)
    } else {
      pen.part(orb(24, 27, 12), 'hard')
      rows([[24, 17], [16, 23], [32, 23], [24, 29], [15, 34], [33, 34], [24, 39]])
    }
  },
  face(pen, a) {
    const y = a.head[1]
    pen.eyes(y - 2, 5.5)
    pen.mouth(y + 8)
    pen.blush(y + 3, a.rx * 0.72)
  },
}

// ---------------------------------------------------------------- cloud

export const cloud: Template = {
  anchors: [
    anchors([24, 20], 14, 11, [36, 34], [24, 26]),
    anchors([24, 24], 12, 11, [37, 33], [24, 32]),
    anchors([24, 17], 12, 10, [36, 32], [24, 32]),
  ],
  floats: true,
  body(pen) {
    const puffs = (list: ReadonlyArray<readonly [number, number, number]>, material: Material) =>
      pen.part(union(...list.map(([x, y, r]) => orb(x, y, r))), material)
    if (pen.stage === 1) {
      pen.part(bolt(25, 29, 9, 17), 'glow')
      puffs([[13, 22, 8], [35, 22, 8], [18, 15, 8.5], [29, 13, 9.5], [24, 22, 10]], 'belly')
      puffs([[14, 29, 3.5], [33, 29, 3.5]], 'accent')
      return
    }
    if (pen.stage === 2) {
      // A thunderhead: a dark anvil on top, a storm base and two fists of its own.
      pen.pair(bolt(14, 33, 7, 14), 'glow')
      puffs([[8, 10, 5], [15, 8, 6.5], [27, 6, 6], [37, 9, 6], [24, 12, 9]], 'accent')
      puffs([[14, 19, 8], [34, 19, 8], [24, 16, 10], [14, 27, 7], [34, 27, 7], [24, 27, 11]], 'belly')
      puffs([[15, 34, 4], [21, 35, 4.5], [28, 35, 4.5], [33, 34, 4]], 'accent')
      pen.pair(union(orb(5, 24, 4.5), orb(8, 28, 3)), 'belly')
      return
    }
    // The storm god: crowned head, muscled cloud arms gripping two pillars of lightning.
    pen.pair(zap(2.6, 1, [9, 1], [2, 13], [9, 17], [2, 33], [9, 35], [3, 46]), 'glow')
    puffs([[13, 11, 6], [35, 11, 6], [17, 6, 6], [31, 6, 6], [24, 7, 8]], 'accent')
    puffs([[24, 28, 8], [25, 35, 6], [28, 40, 4], [32, 43, 2.5]], 'accent')
    pen.pair(union(curve([17, 24], [12, 30], [7, 24], 4, 3.5), orb(7, 24, 5.5)), 'belly')
    for (const y of [22, 25]) pen.mark(union(rect(2, y, 8, y + 1), rect(40, y, 46, y + 1)), 'belly', 'dark')
    pen.part(polygon([15, 8], [13, -2], [20, 3], [24, -4], [28, 3], [35, -2], [33, 8]), 'glow')
    puffs([[17, 14, 7], [31, 14, 7], [24, 11, 8], [17, 21, 6], [31, 21, 6], [24, 19, 10]], 'belly')
    if (pen.back) {
      puffs([[20, 22, 7], [28, 22, 7], [24, 26, 7]], 'belly')
      pen.mark(bolt(24, 14, 5, 16), 'accent')
    } else {
      pen.pair(polygon([14, 13.5], [21, 15.5], [21, 17], [14, 15.5]), 'accent', true)
    }
  },
  face(pen, a) {
    const y = a.head[1]
    pen.eyes(y + byStage(pen.stage, 0, 0, 2), a.rx * 0.42)
    pen.mouth(y + byStage(pen.stage, 7, 7, 7))
    pen.blush(y + 5, a.rx * 0.65)
  },
}

// ---------------------------------------------------------------- dragonfly

export const dragonfly: Template = {
  anchors: [
    anchors([24, 23], 13, 10, [28, 40], [24, 36]),
    anchors([24, 14], 11, 8.5, [28, 40], [24, 27]),
    anchors([24, 14], 11, 9, [28, 40], [24, 27]),
  ],
  floats: true,
  body(pen) {
    /** A long narrow membrane with a midrib and a dark tip spot. */
    const wing = (root: Point, tip: Point, width: number) => {
      const [x0, y0] = root
      const [x1, y1] = tip
      const length = Math.hypot(x1 - x0, y1 - y0)
      const angle = Math.atan2(y1 - y0, x1 - x0)
      pen.pair(ellipse((x0 + x1) / 2, (y0 + y1) / 2, length / 2, width, angle), 'glow')
      const spot = ellipse(x0 + (x1 - x0) * 0.82, y0 + (y1 - y0) * 0.82, 2.2, 1.8, angle)
      pen.mark(union(spot, mirror(spot)), 'accent')
      const end: Point = [x0 + (x1 - x0) * 0.72, y0 + (y1 - y0) * 0.72]
      thread(pen, root, end, pen.palette.glow.dark)
      thread(pen, [48 - x0, y0], [48 - end[0], end[1]], pen.palette.glow.dark)
    }
    /** Beads from the thorax down to the tip, every other one lit. */
    const abdomen = (from: Point, via: Point, to: Point, r0: number, r1: number, count: number) => {
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1)
        const at = (k: 0 | 1) => (1 - t) ** 2 * from[k] + 2 * (1 - t) * t * via[k] + t ** 2 * to[k]
        pen.part(orb(at(0), at(1), r0 + (r1 - r0) * t), i % 2 ? 'glow' : 'accent')
      }
    }
    const head = (y: number, w: number) => {
      pen.part(ellipse(24, y + 1, w * 0.8, w * 0.72))
      pen.pair(orb(24 - w * 0.55, y - 1, w * 0.56), pen.back ? 'accent' : 'hard')
      if (!pen.back) pen.pair(orb(24 - w * 0.53, y - 0.5, w * 0.42), 'belly', true)
      pen.pair(curve([22, y - w * 0.6], [21, y - w - 3], [17, y - w - 3], 0.7), 'accent', true)
    }
    if (pen.stage === 1) {
      wing([20, 31], [3, 24], 5.5)
      wing([20, 35], [5, 39], 4.5)
      abdomen([24, 36], [27, 47], [36, 42], 4.5, 2.4, 4)
      pen.part(ellipse(24, 34, 7, 6))
      head(23, 13)
      return
    }
    if (pen.stage === 2) {
      wing([21, 24], [1, 10], 5)
      wing([21, 27], [2, 30], 4.5)
      abdomen([24, 31], [23, 49], [41, 40], 4, 2.4, 7)
      pen.part(ellipse(24, 26, 6.5, 7))
      pen.front(ellipse(24, 27, 3.5, 5))
      head(14, 11.5)
      pen.pair(curve([20, 27], [15, 30], [16, 35], 1.1), 'accent', true)
      return
    }
    // The emperor: four wings at full stretch and a long lit tail ending in claspers.
    wing([22, 22], [1, 2], 6)
    wing([21, 26], [0.5, 19], 4)
    wing([21, 28], [2, 33], 4.8)
    abdomen([24, 31], [23, 43], [34, 42], 4.4, 3, 6)
    abdomen([34, 42], [44, 40], [42, 30], 3, 2, 4)
    pen.part(curve([42, 29], [39, 25], [36, 26], 1.4, 0.6), 'hard')
    pen.part(curve([43, 29], [47, 26], [46, 22], 1.4, 0.6), 'hard')
    pen.part(ellipse(24, 27, 8, 8))
    pen.front(ellipse(24, 29, 4.5, 6))
    pen.part(polygon([15, 9], [13, 0.5], [20, 5], [24, 0.5], [28, 5], [35, 0.5], [33, 9]), 'hard')
    head(14, 12)
    pen.pair(curve([19, 28], [12, 31], [13, 37], 1.4), 'accent', true)
    if (pen.back) pen.mark(bolt(24, 22, 3.5, 11), 'accent')
  },
  face(pen, a) {
    const y = a.head[1]
    pen.eyes(y, byStage(pen.stage, 7, 6, 6.4))
    pen.mouth(y + byStage(pen.stage, 8, 7, 7))
  },
}

// ---------------------------------------------------------------- dog

export const dog: Template = {
  anchors: [
    anchors([24, 27], 13, 11, [31, 39], [24, 40], 6),
    anchors([22, 18], 11, 10, [29, 36], [23, 34], 8),
    anchors([24, 26], 11, 10, [35, 28], [24, 38], 13),
  ],
  body(pen) {
    const curl = (x: number, y: number, r: number) => {
      pen.part(orb(x, y, r))
      pen.part(orb(x - r * 0.1, y + r * 0.1, r * 0.55), 'belly', true)
      pen.part(orb(x - r * 0.2, y + r * 0.2, r * 0.22), 'main', true)
    }
    const ears = (y: number, w: number) => {
      pen.pair(polygon([24 - w, y + 2], [24 - w * 0.95, y - 9], [24 - w * 0.25, y - 3]))
      if (!pen.back) pen.pair(polygon([24 - w * 0.85, y], [24 - w * 0.82, y - 5.5], [24 - w * 0.45, y - 2.5]), 'accent', true)
    }
    /** Shiba head: broad cheeks, pale muzzle and two pale brow dots. */
    const head = (cx: number, y: number, w: number) => {
      const dx = cx - 24
      ears(y - w * 0.55, w - dx)
      pen.part(union(ellipse(cx, y - 1, w, w * 0.86), ellipse(cx, y + 3, w * 1.12, w * 0.62)))
      if (pen.back) return
      pen.front(union(ellipse(cx, y + w * 0.48, w * 0.6, w * 0.45), ellipse(cx - w * 0.68, y + w * 0.35, w * 0.4, w * 0.32), ellipse(cx + w * 0.68, y + w * 0.35, w * 0.4, w * 0.32)))
      pen.front(union(ellipse(cx - w * 0.48, y - w * 0.52, 2, 1.5), ellipse(cx + w * 0.48, y - w * 0.52, 2, 1.5)))
      pen.front(ellipse(cx, y + w * 0.3, 2.1, 1.4), 'hard')
    }
    /** The collar and its radio aerial, which every stage wears. */
    const collar = (cx: number, y: number, w: number, tip: Point) => {
      pen.part(curve([cx + w - 1, y], [tip[0], (y + tip[1]) / 2], tip, 0.9), 'hard', true)
      pen.part(orb(tip[0], tip[1], 2.6), 'glow')
      pen.part(curve([cx - w, y - 1], [cx, y + 3], [cx + w, y - 1], 1.8), 'accent')
      pen.part(orb(cx, y + 3, 2.2), 'glow')
    }
    if (pen.stage === 1) {
      curl(36, 36, 6.5)
      pen.part(ellipse(24, 39, 9.5, 6.5))
      pen.front(ellipse(24, 40, 5.5, 5))
      pen.pair(ellipse(19, 43.8, 4, 2.4), 'belly')
      head(24, 26, 13)
      collar(24, 36.5, 9, [41, 22])
      return
    }
    if (pen.stage === 2) {
      // Sitting up smartly with the head cocked to one side.
      curl(36, 33, 7.5)
      pen.pair(ellipse(14.5, 40, 6, 5.5))
      pen.part(polygon([17, 25], [29, 25], [32, 42], [15, 42]))
      pen.front(ellipse(23, 33, 5, 9))
      pen.part(curve([20, 33], [19, 39], [19, 43], 2.8, 2.6))
      pen.part(curve([27, 33], [28, 39], [28, 43], 2.8, 2.6))
      pen.part(ellipse(18, 44, 4, 2.2), 'belly')
      pen.part(ellipse(29, 44, 4, 2.2), 'belly')
      collar(22, 28, 9, [42, 11])
      head(22, 17, 11.5)
      pen.part(curve([14, 27], [22, 32], [30, 27], 1.8), 'accent')
      pen.part(orb(22, 31.5, 2.2), 'glow')
      return
    }
    // Four square on the ground, with a lattice mast riding on its back.
    const mast = () => {
      pen.pair(curve([11, 36], [19, 18], [23, 0], 1.6), 'hard')
      pen.pair(curve([17, 17], [23, 12], [27, 7], 0.8), 'hard', true)
      for (const [y, w] of [[7, 4], [16, 8]] as const) pen.part(rect(24 - w, y, 24 + w, y + 1.8), 'hard', true)
      pen.part(orb(24, -1, 3), 'glow')
      for (const r of [8, 13]) pen.pair(curve([24 - r * 0.8, -4], [24 - r * 1.2, 0], [24 - r * 0.8, 4], 0.8), 'glow', true)
    }
    if (!pen.back) mast()
    curl(39, 29, 8)
    pen.pair(curve([13, 33], [7, 37], [7, 43], 4.6, 3.4), 'main')
    pen.pair(ellipse(7, 43.5, 4.8, 2.4), 'belly')
    pen.part(ellipse(24, 33, 15, 9))
    pen.pair(curve([18, 34], [16.5, 39], [16.5, 43], 4, 3.6))
    pen.pair(ellipse(16.5, 43.8, 5, 2.4), 'belly')
    pen.front(ellipse(24, 35, 8, 8))
    head(24, 26, 11.5)
    pen.part(curve([13, 34], [24, 41], [35, 34], 2.2), 'accent')
    pen.part(orb(24, 40, 3), 'glow')
    if (pen.back) {
      pen.part(ellipse(24, 34, 11, 8))
      mast()
      curl(24, 39, 7)
    }
  },
  face(pen, a) {
    const [x, y] = a.head
    pen.faceAt(x, () => {
      pen.eyes(y - 1, a.rx * 0.46)
      pen.mouth(y + a.ry * 0.62)
      pen.blush(y + a.ry * 0.3, a.rx * 0.8)
    })
  },
}
