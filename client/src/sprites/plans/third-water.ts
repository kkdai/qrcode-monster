import type { Pen } from '../pen.ts'
import { above, below, both, curve, ellipse, minus, polygon, union, type Point } from '../raster.ts'
import { anchors, byStage, box, stagedFace, type Template } from './kit.ts'

const drop = (pen: Pen, x: number, y: number, r: number) =>
  pen.part(union(ellipse(x, y, r, r), polygon([x - r * 0.95, y - r * 0.2], [x, y - r * 2.4], [x + r * 0.95, y - r * 0.2])), 'glow')

/** A dome of umbrella cloth with a scalloped hem and pale panels. */
function canopy(pen: Pen, y: number, half: number, rise: number, scallops: number) {
  const step = (half * 2) / scallops
  const hem = union(...Array.from({ length: scallops }, (_, i) => ellipse(24 - half + step * (i + 0.5), y, step / 2 + 0.2, 2.4)))
  const cloth = minus(both(ellipse(24, y, half, rise), above(y)), hem)
  pen.part(cloth, 'accent')
  pen.mark(both(cloth, polygon([24, y - rise], [24 - half * 0.55, y], [24 - half * 0.18, y])), 'belly')
  pen.mark(both(cloth, polygon([24, y - rise], [24 + half * 0.55, y], [24 + half * 0.18, y])), 'belly')
  pen.part(box(23, y - rise - 3, 25, y - rise + 1), 'hard', true)
}

export const umbrella: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 28], 11, 10, [31, 38], [24, 36]),
    anchors([24, 28], 11, 10, [32, 36], [24, 34]),
    anchors([24, 28], 11, 10, [33, 36], [24, 34]),
  ],
  body(pen) {
    const stage = pen.stage
    const handle = (top: number) => pen.part(union(curve([24, top], [24, 40], [24, 43], 1.6), curve([24, 43], [25, 48], [31, 43], 1.6)), 'hard')
    if (stage === 1) {
      handle(36)
      pen.part(ellipse(24, 29, 11.5, 11))
      pen.front(ellipse(24, 33, 7, 5))
      canopy(pen, 21, 16, 14, 4)
    } else if (stage === 2) {
      drop(pen, 4, 30, 2.4)
      drop(pen, 44, 36, 2.4)
      handle(34)
      pen.pair(curve([18, 34], [8, 36], [11, 27], 2.4, 2))
      pen.part(ellipse(24, 28, 11.5, 11))
      pen.front(ellipse(24, 32, 7.5, 5.5))
      canopy(pen, 19, 22, 18, 5)
    } else {
      // Two tiers of canopy, a curtain of rain falling from the lower rim.
      for (const x of [5, 43]) {
        pen.part(curve([x, 18], [x, 24], [x, 30], 0.9), 'glow', true)
        drop(pen, x, 36, 2.6)
      }
      for (const x of [11, 37]) drop(pen, x, 45, 2.2)
      handle(34)
      pen.pair(curve([17, 35], [6, 40], [8, 28], 2.8, 2.2))
      pen.part(union(ellipse(24, 29, 12, 11), ellipse(24, 36, 9, 5)))
      pen.front(ellipse(24, 34, 8, 6))
      canopy(pen, 19, 24, 15, 6)
      canopy(pen, 8, 13, 8.5, 3)
    }
    if (pen.back) pen.mark(union(curve([24, 24], [24, 32], [24, 38], 1), curve([17, 30], [24, 34], [31, 30], 1)), 'accent')
  },
  face: stagedFace([27, 27, 27], [5.5, 5.5, 5.5]),
}

/** A rain boot seen from the side, toe to the left. */
function boot(pen: Pen, x: number, top: number, w: number, toe: number, floor = 45) {
  pen.part(union(box(x, top, x + w, floor - 3), box(x - toe, floor - 8, x + w, floor - 2), ellipse(x - toe + 1, floor - 5, 3.6, 3)))
  pen.part(box(x - toe - 2, floor - 3, x + w + 1, floor), 'hard', true)
  pen.part(box(x - 1.5, top - 1, x + w + 1.5, top + 3), 'accent')
}

/** A crest of water thrown up, curling outwards on the left. */
const splash = (pen: Pen, x: number, y: number, s: number) => {
  pen.part(polygon([x, y], [x - s, y - s * 0.3], [x - s * 0.7, y - s * 0.6], [x - s * 1.1, y - s * 1.3], [x - s * 0.3, y - s * 0.9], [x, y - s * 1.5], [x + s * 0.3, y - s * 0.7]), 'glow')
}

const hood = (pen: Pen, y: number, rx: number, ry: number) => {
  pen.part(union(ellipse(24, y, rx, ry), polygon([24 - rx * 0.5, y - ry + 2], [24, y - ry - 5], [24 + rx * 0.5, y - ry + 2])), 'accent')
  pen.part(ellipse(24, y + 1.5, rx * 0.8, ry * 0.76), 'belly')
}

export const boots: Template = {
  ownsElement: true,
  anchors: [
    anchors([26, 22], 12, 11, [36, 38], [26, 34]),
    anchors([24, 14], 11, 10, [33, 28], [24, 24]),
    anchors([24, 14], 11, 10, [33, 28], [24, 24]),
  ],
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      splash(pen, 8, 34, 6)
      drop(pen, 43, 20, 2.4)
      boot(pen, 16, 11, 21, 8)
    } else if (stage === 2) {
      // A pair of big boots for legs, and a small hooded head peering out.
      pen.pair(curve([16, 20], [5, 20], [4, 29], 2.6, 2.2), 'accent')
      pen.part(box(14, 22, 34, 29), 'accent')
      boot(pen, 12, 25, 11, 8, 46)
      pen.mirrored(() => boot(pen, 12, 25, 11, 8, 46))
      hood(pen, 14, 13, 11.5)
      drop(pen, 4, 12, 2)
      drop(pen, 44, 12, 2)
    } else {
      // The flood general: waders to the hip, a storm cape and walls of water on both sides.
      for (const [x, y, s] of [[9, 18, 9], [9, 45, 8]] as const) {
        splash(pen, x, y, s)
        pen.mirrored(() => splash(pen, x, y, s))
      }
      pen.part(polygon([10, 18], [38, 18], [47, 38], [36, 33], [24, 38], [12, 33], [1, 38]), 'main')
      boot(pen, 11, 25, 12, 9, 46)
      pen.mirrored(() => boot(pen, 11, 25, 12, 9, 46))
      pen.pair(curve([14, 20], [2, 18], [3, 28], 3, 2.6), 'accent')
      pen.pair(ellipse(3, 29, 3.2, 3.2), 'hard')
      hood(pen, 14, 13.5, 11.5)
      pen.part(box(11, 23, 37, 27), 'hard')
      pen.part(ellipse(24, 25, 2.8, 2.8), 'glow')
    }
    if (pen.back) {
      if (stage === 1) pen.mark(curve([22, 16], [30, 26], [22, 36], 1.4), 'belly')
      else pen.mark(union(curve([24, 5], [24, 14], [24, 21], 1), curve([16, 11], [24, 16], [32, 11], 1)), 'main')
    }
  },
  face: stagedFace([21, 14, 14], [5.5, 5.5, 5.5], [26.5, 24, 24]),
}

/** A goldfish with a fan tail. `dir` is where the nose points. */
const fish = (pen: Pen, x: number, y: number, s: number, dir: 1 | -1) => {
  pen.part(polygon([x - dir * s, y], [x - dir * s * 2.3, y - s * 1.3], [x - dir * s * 1.8, y], [x - dir * s * 2.3, y + s * 1.3]), 'hard')
  pen.part(ellipse(x, y, s * 1.35, s * 0.95), 'hard')
  pen.mark(ellipse(x + dir * s * 0.7, y - s * 0.2, 0.9, 0.9), 'hard', 'line')
}

/** A wide shallow tub with water showing at the top. */
function basin(pen: Pen, y: number, half: number, floor: number) {
  pen.part(union(polygon([24 - half, y], [24 + half, y], [24 + half - 4, floor], [24 - half + 4, floor])))
  pen.part(ellipse(24, y, half + 1, 4), 'hard')
  pen.part(ellipse(24, y, half - 2, 2.4), 'glow', true)
}

/** The paper scoop: a flat paper ring on a long straight grip, held in a fist. */
const scoopNet = (pen: Pen, hand: Point, at: Point, r: number) => {
  const [hx, hy] = hand
  const [x, y] = at
  const butt: Point = [hx + (hx - x) * 0.28, hy + (hy - y) * 0.28]
  pen.part(curve(butt, hand, at, 1.6), 'hard')
  pen.part(ellipse(x, y, r, r * 0.62, Math.atan2(y - hy, x - hx) + Math.PI / 2), 'accent')
  pen.part(ellipse(x, y, r - 1.8, r * 0.62 - 1.5, Math.atan2(y - hy, x - hx) + Math.PI / 2), 'belly', true)
  pen.part(ellipse(hx, hy, 3, 2.8), 'main')
}

export const scoopbasin: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 33], 14, 10, [37, 38], [24, 38]),
    anchors([24, 32], 13, 10, [37, 38], [24, 38]),
    anchors([18, 21], 12, 11, [33, 32], [24, 30]),
  ],
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      fish(pen, 22, 14, 5.6, -1)
      drop(pen, 39, 17, 1.8)
      basin(pen, 24, 18, 43)
      pen.front(ellipse(24, 35, 11, 7))
    } else if (stage === 2) {
      // One scoop raised high with a catch over it, the other held out low.
      pen.pair(ellipse(14, 44, 4.6, 2.4), 'hard')
      fish(pen, 19, 16, 4.2, -1)
      basin(pen, 24, 15, 43)
      pen.front(ellipse(24, 34, 11, 8))
      pen.part(curve([36, 32], [44, 32], [43, 26], 2.4), 'main')
      scoopNet(pen, [43, 26], [37, 5], 7.5)
      pen.part(curve([12, 33], [7, 38], [6, 36], 2.4), 'main')
      scoopNet(pen, [6, 36], [4, 19], 5.5)
    } else {
      // The master of the night-market pool: a great goldfish in profile, veils of tail behind it.
      pen.part(polygon([29, 20], [38, 2], [47, 0], [43, 9], [48, 14], [41, 19], [48, 26], [43, 30], [47, 38], [37, 36]), 'accent')
      for (const to of [[44, 5], [45, 15], [45, 26], [43, 34]] as const) pen.mark(curve([31, 21], [37, (21 + to[1]) / 2], to, 0.6), 'belly')
      pen.part(polygon([13, 10], [20, -3], [27, 1], [31, -1], [33, 13]), 'accent')
      // A round goldfish belly tapering into the root of the tail.
      pen.part(union(ellipse(19, 22, 15, 13.5), polygon([25, 10], [36, 18], [36, 24], [25, 34])), 'hard')
      pen.front(ellipse(16, 25, 10.5, 8.5))
      for (const [x, y] of [[29, 16], [29, 23], [29, 30], [24, 12]] as const) pen.mark(minus(ellipse(x, y, 3, 3), ellipse(x - 1.4, y, 3, 3)), 'hard', 'dark')
      pen.part(polygon([23, 26], [33, 31], [30, 36], [22, 31]), 'accent')
      // Puckered lips reaching out in front.
      pen.part(ellipse(4, 25, 3.8, 4.2), 'accent')
      pen.mark(ellipse(3, 25, 1.8, 2.2), 'hard', 'line')
      drop(pen, 3, 9, 2.4)
      basin(pen, 37, 21, 46)
      fish(pen, 39, 40, 2.4, -1)
    }
    if (pen.back) {
      const y = byStage(stage, 35, 34, 19)
      for (const [x, dy] of [[17, 0], [24, 4], [31, 0]] as const) pen.mark(minus(ellipse(x, y + dy, 3.4, 3.4), ellipse(x, y + dy - 1.4, 3.4, 3.4)), 'glow')
    }
  },
  face(pen) {
    if (pen.stage < 3) return stagedFace([32, 31, 0], [6.5, 6.5, 0])(pen)
    // The lips are the mouth.
    pen.faceAt(17, () => {
      pen.eyes(19, 6.5)
      pen.blush(25, 9)
    })
  },
}

/** A rooftop water tank: a banded steel drum with a domed cap. */
function drum(pen: Pen, y0: number, y1: number, half: number, cap: number) {
  pen.part(both(ellipse(24, y0, half - 1, cap), above(y0)), 'hard')
  pen.part(union(box(24 - half, y0, 24 + half, y1 - 2), ellipse(24, y1 - 2.5, half, 2.8)))
  pen.mark(union(box(24 - half, y0 + 1, 24 + half, y0 + 3), box(24 - half, y1 - 6, 24 + half, y1 - 4)), 'belly')
  pen.part(box(21, y0 - cap - 2, 27, y0 - cap + 1), 'accent')
}

export const watertank: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 26], 13, 12, [35, 36], [24, 34]),
    anchors([24, 20], 12, 11, [35, 30], [24, 28]),
    anchors([24, 21], 13, 12, [36, 32], [24, 29]),
  ],
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      pen.pair(box(14, 35, 18, 45), 'hard')
      drum(pen, 17, 39, 14, 8)
      pen.part(curve([37, 30], [45, 30], [43, 37], 1.8), 'hard')
      drop(pen, 43, 44, 1.8)
    } else if (stage === 2) {
      // Raised on a braced iron frame, with a pipe arm each side.
      pen.pair(curve([17, 32], [13, 39], [9, 45], 2), 'hard')
      pen.pair(curve([10, 44], [18, 38], [27, 34], 0.9), 'hard', true)
      pen.pair(curve([13, 24], [2, 22], [4, 31], 2.2), 'hard')
      drop(pen, 4, 39, 2.6)
      drop(pen, 44, 39, 2.6)
      drum(pen, 12, 34, 13, 8)
      pen.pair(ellipse(9, 45, 4, 1.8), 'hard')
    } else {
      // The reservoir lord: a peaked roof, two lesser tanks as pauldrons and water pouring.
      for (const x of [9, 39]) {
        pen.part(curve([x, 26], [x < 24 ? 0 : 48, 30], [x < 24 ? 3 : 45, 45], 2.4, 3.4), 'glow', true)
      }
      pen.pair(curve([18, 36], [14, 40], [13, 45], 3.4), 'hard')
      pen.pair(box(2, 12, 12, 27), 'accent')
      pen.pair(both(ellipse(7, 12, 5, 4), above(12)), 'hard')
      pen.pair(box(2, 17, 12, 19), 'belly', true)
      pen.pair(curve([12, 29], [5, 30], [6, 38], 2.4), 'hard')
      drum(pen, 11, 39, 14, 6)
      pen.part(polygon([9, 11], [24, 0], [39, 11]), 'accent')
      pen.part(ellipse(24, 2, 2.8, 2.8), 'glow')
      pen.pair(ellipse(12, 44.5, 5, 2), 'hard')
    }
    if (pen.back) {
      const [y0, y1] = byStage<[number, number]>(stage, [20, 33], [15, 28], [14, 32])
      pen.mark(union(box(18, y0, 19.5, y1), box(28.5, y0, 30, y1)), 'hard')
      for (let y = y0 + 2; y < y1; y += 3.5) pen.mark(box(19, y, 29, y + 1.2), 'hard')
    }
  },
  face: stagedFace([25, 20, 22], [6, 6, 6.5]),
}

/** Choppy water under a hull. */
const waves = (pen: Pen, y: number, from: number, to: number) => {
  const crests = []
  for (let x = from; x <= to; x += 7) crests.push(ellipse(x, y, 4.6, 3))
  pen.part(union(box(from, y, to, 46), ...crests), 'glow')
}

export const dragonboat: Template = {
  ownsElement: true,
  anchors: [
    anchors([17, 25], 10, 9, [36, 34], [30, 37]),
    anchors([14, 18], 10, 9, [38, 33], [28, 37]),
    anchors([15, 16], 11, 10, [38, 30], [29, 36]),
  ],
  body(pen) {
    const stage = pen.stage
    const head = (x: number, y: number, r: number) => {
      for (const side of [-1, 1]) pen.part(curve([x + side * 5, y - r + 3], [x + side * 9, y - r - 1], [x + side * 7, y - r - 6], 1.6, 0.9), 'hard')
      pen.part(ellipse(x, y, r, r * 0.9))
      pen.front(ellipse(x, y + 3, r * 0.76, r * 0.56))
      for (const side of [-1, 1]) pen.part(curve([x + side * (r - 2), y + 3], [x + side * (r + 4), y + 6], [x + side * (r + 3), y - 1], 0.9, 0.7), 'accent', true)
    }
    if (stage === 1) {
      pen.part(curve([36, 37], [46, 32], [41, 24], 3.4, 1.6), 'accent')
      pen.part(curve([18, 32], [17, 36], [22, 38], 4.4))
      pen.part(polygon([10, 34], [42, 34], [36, 43], [17, 43]), 'hard')
      pen.mark(box(10, 36, 42, 38), 'accent')
      head(18, 25, 10.5)
      waves(pen, 42, 5, 41)
    } else if (stage === 2) {
      for (const x of [23, 30, 37]) pen.part(curve([x, 34], [x + 3, 40], [x + 6, 45], 1.2), 'hard', true)
      pen.part(curve([38, 35], [49, 29], [42, 17], 4, 1.6), 'accent')
      pen.part(curve([14, 22], [11, 32], [20, 36], 4.6, 5))
      pen.part(polygon([8, 30], [20, 34], [46, 31], [38, 43], [15, 43]), 'hard')
      pen.mark(curve([10, 34], [27, 40], [44, 33], 1.2), 'belly')
      pen.part(box(27, 25, 35, 33), 'accent')
      pen.part(ellipse(31, 25, 4.4, 2), 'belly')
      head(14, 18, 10.5)
      waves(pen, 43, 4, 44)
    } else {
      // The wave breaker: banners flying, a high curled stern and the sea parting before it.
      pen.part(box(30, 3, 31.6, 30), 'hard', true)
      pen.part(polygon([31, 3], [47, 6], [41, 10], [47, 15], [31, 16]), 'accent')
      pen.part(polygon([31, 6], [40, 9], [31, 13]), 'glow', true)
      for (const x of [20, 28, 36]) pen.part(curve([x, 32], [x + 4, 39], [x + 9, 44], 1.6), 'hard', true)
      pen.part(curve([39, 33], [52, 27], [43, 17], 5, 1.8), 'accent')
      pen.part(curve([15, 20], [8, 32], [20, 36], 5.5, 6))
      pen.part(polygon([6, 28], [20, 32], [48, 29], [40, 43], [13, 43]), 'hard')
      pen.mark(curve([8, 33], [27, 40], [46, 31], 1.6), 'belly')
      pen.mark(union(...[20, 27, 34].map((x) => ellipse(x, 39.5, 1.8, 1.8))), 'accent')
      pen.part(polygon([10, 7], [15, -1], [20, 7]), 'accent')
      head(15, 16, 12)
      waves(pen, 43, 1, 47)
      pen.part(curve([9, 43], [-2, 40], [3, 30], 3.4, 1), 'glow')
    }
    if (pen.back) {
      const [x, y] = byStage<Point>(stage, [18, 25], [14, 18], [15, 16])
      for (const dy of [-5, 0, 5]) pen.mark(polygon([x - 3, y + dy], [x, y + dy - 3.5], [x + 3, y + dy]), 'accent')
    }
  },
  face: stagedFace([24, 17, 15], [5, 5, 5.5], [18, 14, 15]),
}

/** A leaf-wrapped dumpling: a soft pyramid with a fold down one side and a string round it. */
function wrap(pen: Pen, x: number, top: number, half: number, floor: number, string: number) {
  const h = floor - top
  const body = union(polygon([x, top], [x + half, floor - 4], [x - half, floor - 4]), ellipse(x, floor - h * 0.24, half, h * 0.24), ellipse(x, top + h * 0.2, half * 0.2, h * 0.14))
  pen.part(body, 'hard')
  pen.mark(both(body, polygon([x, top], [x - half, floor], [x - half * 0.45, floor])), 'hard', 'dark')
  pen.mark(both(body, curve([x - half * 0.2, top], [x + half * 0.35, floor - h * 0.4], [x + half * 0.5, floor], string * 0.6)), 'hard', 'light')
  pen.mark(both(body, curve([x - half, floor - h * 0.3], [x, floor - h * 0.18], [x + half, floor - h * 0.42], string)), 'accent')
}

const knot = (pen: Pen, x: number, y: number, s: number) => {
  pen.pair(ellipse(x - s, y, s, s * 0.6, 0.4), 'accent')
  pen.part(ellipse(x, y, s * 0.55, s * 0.55), 'hard')
}

export const zongzi: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 30], 11, 11, [34, 40], [24, 39]),
    anchors([24, 28], 11, 11, [35, 40], [24, 38]),
    anchors([24, 28], 11, 11, [36, 40], [24, 38]),
  ],
  body(pen) {
    const stage = pen.stage
    const bladeLeaf = (from: Point, via: Point, to: Point, r: number) => pen.pair(curve(from, via, to, r, 0.7), 'main')
    if (stage === 1) {
      pen.pair(ellipse(17, 44, 4, 2.2), 'hard')
      wrap(pen, 24, 8, 18, 43, 1.2)
      pen.front(ellipse(24, 33, 9, 7))
      knot(pen, 24, 9, 4)
    } else if (stage === 2) {
      // Leaf blades drawn like a knight's, strings for a belt.
      pen.pair(ellipse(15, 44, 4.6, 2.4), 'hard')
      bladeLeaf([13, 30], [3, 25], [3, 4], 3.6)
      pen.pair(curve([14, 33], [6, 34], [4, 28], 2.6, 2), 'main')
      wrap(pen, 24, 4, 18, 43, 1.6)
      pen.front(ellipse(24, 31, 9.5, 7.5))
      knot(pen, 24, 6, 5)
      pen.part(ellipse(24, 40, 2.6, 2.6), 'accent')
    } else {
      // A whole string of them held high, with the general in the middle.
      pen.part(curve([4, 17], [24, -4], [44, 17], 1.2), 'belly', true)
      pen.part(curve([24, 0], [24, 6], [24, 12], 1.2), 'belly', true)
      for (const x of [7, 41]) {
        wrap(pen, x, 13, 7.5, 30, 0.9)
        pen.part(curve([x, 29], [x, 33], [x - 1, 36], 1.2, 2), 'accent', true)
      }
      bladeLeaf([15, 34], [3, 35], [1, 45], 3.4)
      pen.pair(ellipse(16, 44, 5.4, 2.4), 'hard')
      wrap(pen, 24, 8, 18, 44, 2)
      pen.front(ellipse(24, 31, 10, 8))
      knot(pen, 24, 8, 6)
      pen.part(polygon([20, 6], [24, -1], [28, 6]), 'glow')
    }
    if (pen.back) {
      const y = byStage(stage, 24, 22, 24)
      pen.mark(union(curve([24, y - 8], [22, y + 4], [16, y + 14], 0.9), curve([24, y - 8], [26, y + 4], [32, y + 14], 0.9)), 'belly')
    }
  },
  face: stagedFace([29, 27, 27], [6, 6, 6.5]),
}

/** A footed glass bowl. */
function bowl(pen: Pen, y: number, half: number, floor: number) {
  pen.part(polygon([24 - half * 0.4, floor], [24 - 3, floor - 5], [24 + 3, floor - 5], [24 + half * 0.4, floor]), 'hard')
  pen.part(both(ellipse(24, y, half, floor - 3 - y), below(y)), 'accent')
  pen.part(box(24 - half - 1, y - 1, 24 + half + 1, y + 2), 'hard')
}

const spoon = (pen: Pen, from: Point, to: Point) => {
  pen.part(curve(from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], to, 1.2), 'hard', true)
  pen.part(ellipse(to[0], to[1], 3, 4, -0.4), 'hard')
}

const fruit = (pen: Pen, x: number, y: number, r: number, material: 'accent' | 'main' | 'glow') => {
  pen.part(ellipse(x, y, r, r), material)
  pen.mark(ellipse(x - r * 0.3, y - r * 0.3, r * 0.3, r * 0.3), 'belly', 'light')
}

export const shavedice: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 24], 13, 11, [35, 38], [24, 37]),
    anchors([24, 23], 13, 11, [35, 38], [24, 37]),
    anchors([24, 23], 13, 11, [37, 36], [24, 37]),
  ],
  body(pen) {
    const stage = pen.stage
    const syrup = (x: number, y: number, rx: number) => {
      pen.mark(union(ellipse(x, y, rx, 3.4), ellipse(x - rx * 0.6, y + 3, 1.8, 3), ellipse(x + rx * 0.5, y + 4, 1.8, 3.6)), 'main')
    }
    if (stage === 1) {
      pen.part(union(ellipse(24, 24, 14, 13), ellipse(14, 29, 7, 6), ellipse(34, 29, 7, 6)), 'belly')
      syrup(24, 14, 8)
      fruit(pen, 24, 9, 3.6, 'accent')
      bowl(pen, 33, 17, 45)
    } else if (stage === 2) {
      spoon(pen, [14, 34], [5, 13])
      pen.part(union(polygon([24, 1], [38, 24], [10, 24]), ellipse(24, 25, 15, 9), ellipse(12, 29, 6, 5), ellipse(36, 29, 6, 5)), 'belly')
      syrup(24, 10, 7)
      fruit(pen, 24, 2, 3, 'accent')
      fruit(pen, 36, 18, 3.6, 'glow')
      fruit(pen, 12, 20, 3, 'main')
      bowl(pen, 33, 18, 45)
    } else {
      // The ice emperor: a range of snowy peaks, spoons crossed behind and fruit for jewels.
      spoon(pen, [20, 30], [4, 4])
      spoon(pen, [28, 30], [44, 4])
      pen.part(union(polygon([24, -1], [36, 24], [12, 24]), polygon([10, 7], [20, 28], [1, 28]), polygon([38, 7], [47, 28], [28, 28]), ellipse(24, 26, 20, 9)), 'belly')
      syrup(24, 7, 6)
      syrup(10, 15, 4)
      syrup(38, 15, 4)
      fruit(pen, 24, 1, 3.4, 'accent')
      fruit(pen, 10, 8, 3, 'glow')
      fruit(pen, 38, 8, 3, 'glow')
      fruit(pen, 5, 29, 3.6, 'accent')
      fruit(pen, 43, 29, 3.6, 'accent')
      bowl(pen, 33, 22, 45)
    }
    if (pen.back) {
      for (const [x, y] of [[18, 22], [29, 26], [25, 16]] as const) pen.mark(ellipse(x, y, 2.4, 2), 'accent')
    }
  },
  face: stagedFace([23, 22, 22], [6, 6, 6.5]),
}

/** A rubber slipper from above: broad toe, pinched waist, round heel, a thick blue sole and a Y strap. */
function slipper(pen: Pen, x: number, y: number, rx: number, ry: number, angle = 0) {
  const up = (dx: number, dy: number): Point => [x + dx * Math.cos(angle) - dy * Math.sin(angle), y + dx * Math.sin(angle) + dy * Math.cos(angle)]
  const sole = (inset: number, drop = 0) => {
    const at = (dx: number, dy: number): Point => [up(dx, dy)[0] + drop, up(dx, dy)[1] + drop]
    const [tx, ty] = at(0, -ry * 0.48)
    const [hx, hy] = at(0, ry * 0.5)
    const w = rx * 0.72 - inset
    return union(
      ellipse(tx, ty, rx - inset, ry * 0.52 - inset, angle),
      ellipse(hx, hy, rx * 0.84 - inset, ry * 0.49 - inset, angle),
      polygon(at(-w, -ry * 0.4), at(w, -ry * 0.4), at(w, ry * 0.45), at(-w, ry * 0.45)),
    )
  }
  // The thickness of the sole shows along one side.
  pen.part(sole(0, 1.8), 'main')
  pen.part(sole(0), 'main')
  pen.part(sole(2), 'belly', true)
  const post = up(0, -ry * 0.7)
  for (const side of [-1, 1]) pen.mark(curve(post, up(side * rx * 0.25, -ry * 0.3), up(side * rx, -ry * 0.05), 1.7, 2.6), 'main')
  pen.mark(ellipse(post[0], post[1], 2, 2), 'main', 'line')
}

export const slippers: Template = {
  ownsElement: true,
  anchors: [
    anchors([23, 32], 11, 11, [32, 40], [24, 37]),
    anchors([24, 22], 12, 11, [34, 34], [24, 28]),
    anchors([24, 22], 13, 12, [34, 32], [24, 28]),
  ],
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      // One slipper seen from above, lying a little askew, toe up.
      pen.pair(ellipse(17, 45, 4, 2), 'hard')
      slipper(pen, 24, 23, 16.5, 22, 0.3)
    } else if (stage === 2) {
      // It now wears the pair, each far bigger than its feet.
      pen.pair(curve([13, 22], [3, 20], [3, 11], 2.6, 2.4), 'accent')
      pen.part(ellipse(24, 22, 12.5, 12), 'main')
      pen.front(ellipse(24, 24, 10, 8.5))
      // Worn, so the toes point at the viewer.
      slipper(pen, 14, 37, 8.5, 11.5, Math.PI + 0.3)
      slipper(pen, 34, 37, 8.5, 11.5, Math.PI - 0.3)
    } else {
      // King of the surf: a slipper of a body, one held low in each hand, riding a breaker.
      // One great curl of water behind, a cape streaming from it.
      pen.part(union(curve([38, 42], [54, 16], [38, 3], 7, 3.4), curve([38, 3], [28, -1], [29, 9], 3.4, 1.4)), 'glow')
      pen.mark(curve([41, 37], [48, 19], [38, 6], 1), 'belly')
      pen.part(polygon([17, 17], [2, 12], [7, 19], [0, 23], [8, 27], [2, 33], [18, 32]), 'accent')
      pen.pair(curve([16, 25], [6, 25], [4, 18], 2.8, 2.4), 'main')
      pen.pair(ellipse(18, 35, 4, 3), 'main')
      pen.part(ellipse(24, 22, 13.5, 13.5), 'main')
      pen.front(ellipse(24, 24, 11, 10))
      pen.part(polygon([13, 12], [11, 0], [18, 5], [24, -2], [30, 5], [37, 0], [35, 12], [24, 9]), 'hard')
      // The surfboard is one enormous slipper.
      slipper(pen, 24, 41, 6, 23, -Math.PI / 2)
      pen.part(union(box(1, 44, 47, 46), ...[5, 15, 25, 35, 43].map((x) => ellipse(x, 45, 5, 2.6))), 'glow')
    }
    if (pen.back) {
      const y = byStage(stage, 28, 24, 22)
      for (let i = -1; i <= 1; i++) pen.mark(curve([17, y + i * 5], [24, y + i * 5 + 2], [31, y + i * 5], 0.8), 'accent')
    }
  },
  face: stagedFace([31, 21, 22], [5.5, 6, 6]),
}
