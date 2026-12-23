import { above, below, both, curve, ellipse, mirror, polygon, union, type Point, type Shape } from '../raster.ts'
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
    anchors([14.5, 15], 11, 9, [40, 38], [24, 40]),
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
    // The abyss dragon: antlers high on one side, a sail-backed tail high on the other,
    // daylight between them and a thick coil along the floor.
    pen.part(polygon([38, 34], [48, 34], [42, 27], [48, 22], [40, 19], [47, 13], [39, 13], [34, 22]), 'accent')
    pen.part(polygon([36, 13], [31, 1], [38, 5], [41, -2], [43, 6], [48, 4], [42, 14]), 'accent')
    pen.pair(polygon([9, 39], [0.5, 34], [6, 42], [0.5, 47], [12, 45]), 'accent')
    pen.part(curve([17, 23], [30, 38], [13, 37], 7, 6.5))
    pen.part(curve([13, 37], [0, 46], [24, 43], 6.5, 6))
    pen.part(curve([24, 43], [47, 45], [39, 28], 6, 5))
    pen.part(curve([39, 28], [30, 14], [39, 11], 5, 2))
    pen.front(curve([18, 25], [27, 35], [15, 37], 2.2))
    pen.front(curve([13, 43], [28, 47], [40, 39], 2))
    spots([[21, 32], [10, 39], [23, 43], [35, 41], [37, 23]], 1.9)
    // Antlers, then the head in front of their roots.
    const antler = (shape: Shape) => pen.part(shape, 'hard')
    antler(union(curve([9, 11], [3, 8], [3, -2], 2, 1.1), curve([5, 6], [2, 7], [0.8, 3], 1.4, 0.9)))
    antler(union(curve([19, 10], [24, 5], [21, -3], 2, 1.1), curve([22, 4], [26, 3], [27, -1], 1.4, 0.9)))
    pen.part(polygon([6, 16], [0.5, 15], [5, 21], [1, 27], [10, 25]), 'accent')
    pen.part(union(ellipse(14.5, 15, 11.5, 9.5), ellipse(14.5, 21, 10, 6.5)))
    pen.front(ellipse(14.5, 23, 9, 4.5))
    pen.faceAt(14.5, () => whiskers(20, 8))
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
    anchors([17, 35], 9, 8, [40, 40], [30, 34], 8),
    anchors([17, 34], 10, 9, [42, 40], [31, 32], 10),
    anchors([17, 34], 11, 10, [42, 40], [31, 30], 12),
  ],
  body(pen) {
    const [hx, hy] = hedgehog.anchors[pen.stage - 1]!.head
    const w = byStage(pen.stage, 10, 11, 12)
    const feet = (xs: number[]) => {
      for (const x of xs) pen.part(ellipse(x, 44, 3.6, 2.2), 'belly')
    }
    /** Cones standing out of the dome, each outlined so that it reads as one quill. */
    const cones = (cx: number, cy: number, rx: number, ry: number, degrees: number[], half: number, material: Material, from = 0.55) => {
      const at = (deg: number, k: number): Point => [cx + Math.cos((deg * Math.PI) / 180) * rx * k, cy + Math.sin((deg * Math.PI) / 180) * ry * k]
      for (const d of degrees) pen.part(polygon(at(d - half, from), at(d, 1), at(d + half, from)), material)
    }
    /** Forehead, a nose that runs out to a point on the left, and a black button on the end of it. */
    const head = () => {
      if (pen.back) return
      const tip: Point = [hx - w * 1.35, hy + w * 0.45]
      pen.part(orb(hx + w * 0.62, hy - w * 0.55, w * 0.3), 'belly')
      pen.part(union(ellipse(hx, hy, w, w * 0.85), polygon([hx - w * 0.6, hy - w * 0.45], tip, [hx - w * 0.2, hy + w * 0.85])))
      pen.front(union(ellipse(hx - 1, hy + w * 0.15, w * 0.8, w * 0.65), polygon([hx - w * 0.6, hy - w * 0.1], tip, [hx - w * 0.2, hy + w * 0.8])))
      pen.part(orb(tip[0], tip[1], 2.1), 'accent', true)
    }
    if (pen.stage === 1) {
      feet([15, 25, 36])
      pen.part(both(quills(27, 35, 19, 19, 9, 0.7, 160, 395), above(43)), 'hard')
      pen.part(both(ellipse(27, 35, 13, 12), above(43)), pen.back ? 'hard' : 'accent')
      if (pen.back) cones(27, 36, 14, 14, [200, 250, 290, 340], 16, 'accent', 0.3)
      head()
      return
    }
    if (pen.stage === 2) {
      feet([15, 26, 39])
      pen.part(both(quills(27, 34, 21, 26, 11, 0.64, 165, 400), above(43)), 'accent')
      pen.part(both(quills(27, 35, 17, 19, 9, 0.68, 165, 395), above(43)), 'hard')
      if (pen.back) cones(27, 36, 15, 18, [190, 232, 270, 308, 350], 14, 'accent', 0.35)
      head()
      return
    }
    for (const bolt of [
      zap(2.6, 0.7, [12, 18], [4, 14], [8, 9], [1, 3]),
      zap(2.6, 0.7, [25, 12], [30, 7], [23, 5], [27, -1]),
      zap(2.6, 0.7, [40, 16], [40, 7], [45, 9], [47, 0]),
    ])
      pen.part(bolt, 'glow')
    feet([15, 27, 39])
    cones(27, 31, 22, 27, [190, 222, 254, 286, 318, 350, 22], 15, 'hard', 0.45)
    pen.part(both(ellipse(27, 30, 18, 15.5), above(43)), 'accent')
    cones(27, 32, 18, 21, [206, 238, 270, 302, 334, 6], 14, 'hard', 0.4)
    if (pen.back) cones(27, 33, 12, 13, [210, 270, 330], 20, 'accent', 0.2)
    head()
  },
  face(pen, a) {
    const [x, y] = a.head
    pen.faceAt(x - 1, () => {
      pen.eyes(y - 1, 3.8)
      pen.mouth(y + 6.5)
    })
    pen.faceAt(x + 1, () => pen.blush(y + 3, a.rx * 0.6))
  },
}

// ---------------------------------------------------------------- cloud

export const cloud: Template = {
  anchors: [
    anchors([24, 22], 12, 11, [36, 34], [24, 28]),
    anchors([24, 21], 12, 11, [37, 33], [24, 30]),
    anchors([24, 17], 12, 10, [36, 32], [24, 32]),
  ],
  floats: true,
  body(pen) {
    const puffs = (list: ReadonlyArray<readonly [number, number, number]>, material: Material) =>
      pen.part(union(...list.map(([x, y, r]) => orb(x, y, r))), material)
    /** All the balls are one shape, so the outline billows and nothing divides the inside. */
    const heap = (base: number, list: ReadonlyArray<readonly [number, number, number]>) =>
      pen.part(both(union(...list.map(([x, y, r]) => orb(x, y, r))), above(base)), 'belly')
    /** A soft crease along the underside of one billow. */
    const crease = (x: number, y: number, r: number) =>
      pen.mark(curve([x - r * 0.75, y + r * 0.45], [x, y + r * 1.15], [x + r * 0.75, y + r * 0.45], 0.7), 'belly', 'dark')
    if (pen.stage === 1) {
      pen.part(bolt(24, 29, 8, 16), 'glow')
      heap(32, [[9, 26, 7], [39, 26, 7], [15, 14, 7.5], [32, 12, 8.5], [24, 23, 11]])
      for (const [x, y, r] of [[15, 14, 6], [32, 12, 7]] as const) crease(x, y, r)
      return
    }
    if (pen.stage === 2) {
      // A thunderhead: the same billows heaped taller, the crown of it one dark storm.
      pen.part(bolt(24, 31, 9, 15), 'glow')
      const storm: ReadonlyArray<readonly [number, number, number]> = [[24, 6, 8], [10, 14, 7.5], [38, 14, 7.5]]
      heap(34, [...storm, [7.5, 28, 7], [40.5, 28, 7], [24, 22, 12.5]])
      pen.mark(union(...storm.map(([x, y, r]) => orb(x, y, r)), ellipse(24, 11, 14, 5)), 'accent')
      for (const [x, y, r] of storm) pen.mark(curve([x - r * 0.6, y - r * 0.35], [x, y - r * 0.95], [x + r * 0.6, y - r * 0.35], 0.7), 'accent', 'light')
      for (const [x, y, r] of [[9, 25, 6], [39, 25, 6]] as const) crease(x, y, r)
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
    pen.blush(y + 5, a.rx * 0.65)
    if (pen.back) return
    const [px, py] = pen.place([24, y + 7])
    for (const [dx, dy] of [[-3, -1], [-2, 0], [-1, 1], [0, 1], [1, 0], [2, -1]] as const) pen.dot(px + dx, py + dy, pen.palette.main.line)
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
    anchors([24, 31], 12.5, 10.5, [37, 30], [24, 40], 15),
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
    // Four square on the ground, as wide as the canvas, with a mast strapped to its back.
    const mast = () => {
      pen.pair(curve([3, 37], [10, 20], [22.5, 2], 1.8), 'hard')
      pen.pair(curve([8, 24], [11, 26], [14, 28], 1.3), 'hard')
      pen.pair(curve([5, 32], [8, 33], [11, 35], 1.3), 'hard')
      for (const [y, half] of [[7, 5], [15, 10]] as const) pen.part(rect(24 - half, y, 24 + half, y + 1.6), 'hard', true)
      thread(pen, [20, 8], [30, 15], pen.palette.hard.light)
      thread(pen, [28, 8], [18, 15], pen.palette.hard.light)
      pen.part(orb(24, 1, 3), 'glow')
      pen.pair(curve([15, -2], [12, 1], [15, 4], 0.8), 'glow', true)
    }
    if (!pen.back) mast()
    curl(40, 33, 7)
    pen.pair(curve([10, 34], [4, 38], [5, 43], 5, 4))
    pen.pair(ellipse(5.5, 43.5, 5, 2.6), 'belly')
    pen.part(ellipse(24, 36, 19, 9))
    pen.pair(curve([17, 37], [15, 40], [15, 43], 4.8, 4.4))
    pen.pair(ellipse(15, 43.8, 5.8, 2.6), 'belly')
    pen.front(ellipse(24, 39, 9, 7))
    head(24, 31, 12.5)
    pen.part(curve([12, 40], [24, 47], [36, 40], 2), 'accent')
    pen.part(orb(24, 43.5, 2.8), 'glow')
    if (pen.back) {
      pen.part(ellipse(24, 37, 14, 8))
      mast()
      curl(24, 41, 6)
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
