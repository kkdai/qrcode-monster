import { flame } from '../parts.ts'
import type { Material, Pen } from '../pen.ts'
import { above, below, both, curve, ellipse, minus, polygon, union, type Point, type Shape } from '../raster.ts'
import { anchors, byStage, type Template } from './kit.ts'

const box = (x0: number, y0: number, x1: number, y1: number) => polygon([x0, y0], [x1, y0], [x1, y1], [x0, y1])

/** A rectangle with its corners taken off, for boxes and tins. */
const tin = (x0: number, y0: number, x1: number, y1: number, r = 2.5) =>
  polygon([x0 + r, y0], [x1 - r, y0], [x1, y0 + r], [x1, y1 - r], [x1 - r, y1], [x0 + r, y1], [x0, y1 - r], [x0, y0 + r])

const puff = (pen: Pen, x: number, y: number, r: number) =>
  pen.part(union(ellipse(x, y, r, r), ellipse(x - r, y + r * 0.4, r * 0.7, r * 0.7), ellipse(x + r, y + r * 0.4, r * 0.7, r * 0.7)), 'belly', true)

const face = (y: number[], gap: number[], x: number[] = [24, 24, 24]) => (pen: Pen) => {
  const i = pen.stage - 1
  pen.faceAt(x[i]!, () => {
    pen.eyes(y[i]!, gap[i]!)
    pen.mouth(y[i]! + 7)
    pen.blush(y[i]! + 5, gap[i]! + 3.5)
  })
}

/** A sky lantern: a broad rounded crown of paper that tapers to a narrow mouth with a flame under it. */
function paperLantern(pen: Pen, x: number, top: number, half: number, bottom: number, mouth: number) {
  const h = bottom - top
  const paper = union(
    ellipse(x, top + h * 0.3, half, h * 0.3),
    polygon([x - half, top + h * 0.3], [x + half, top + h * 0.3], [x + mouth, bottom], [x - mouth, bottom]),
  )
  pen.part(paper)
  // The paper glows from the flame and is creased along its ribs.
  pen.mark(both(paper, ellipse(x, bottom, half * 0.8, h * 0.32)), 'accent')
  pen.mark(both(paper, ellipse(x, bottom, half * 0.45, h * 0.17)), 'glow')
  for (const k of [-0.62, 0.62]) pen.mark(curve([x + half * k, top + h * 0.1], [x + half * k * 1.15, top + h * 0.45], [x + mouth * k, bottom], 0.5), 'main', 'dark')
  pen.part(box(x - mouth - 1, bottom - 1, x + mouth + 1, bottom + 1.6), 'hard', true)
}

export const skylantern: Template = {
  anchors: [
    anchors([24, 20], 13, 12, [32, 34], [24, 28]),
    anchors([24, 16], 13, 12, [32, 32], [24, 26]),
    anchors([24, 18], 13, 12, [32, 34], [24, 27]),
  ],
  floats: true,
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      flame(pen, 24, 42, 3.2)
      paperLantern(pen, 24, 7, 15, 37, 6)
    } else if (stage === 2) {
      // Wish ribbons stream from the mouth.
      pen.pair(curve([18, 33], [7, 34], [8, 46], 1.6, 1.4), 'belly')
      flame(pen, 24, 39, 4.6)
      paperLantern(pen, 24, 0, 17, 33, 6.5)
    } else {
      // Two small lanterns follow the great one, which trails red banners.
      pen.pair(curve([15, 28], [2, 32], [5, 46], 1.8, 2.8), 'accent')
      for (const x of [4.5, 43.5]) {
        flame(pen, x, 19, 1.8)
        paperLantern(pen, x, 3, 5.4, 16, 2.4)
      }
      flame(pen, 24, 41, 5.8)
      paperLantern(pen, 24, 2, 17, 35, 7)
      pen.part(polygon([15, 4], [13, -3], [19, 1], [24, -4], [29, 1], [35, -3], [33, 4], [24, 3]), 'glow')
    }
    if (pen.back) {
      const top = byStage(stage, 12, 6, 8)
      pen.mark(union(curve([24, top], [24, top + 8], [24, top + 18], 1), curve([15, top + 9], [24, top + 12], [33, top + 9], 1)), 'belly')
    }
  },
  face: face([20, 15, 17], [6, 6.5, 7]),
}

const nugget = (pen: Pen, x: number, y: number, r: number) => {
  pen.part(union(ellipse(x, y, r, r * 0.9), ellipse(x + r * 0.6, y - r * 0.3, r * 0.6, r * 0.6)), 'accent')
  pen.mark(ellipse(x - r * 0.25, y - r * 0.25, r * 0.35, r * 0.3), 'glow')
}

const wheel = (pen: Pen, x: number, y: number, r: number, tyre: Material = 'hard') => {
  pen.part(ellipse(x, y, r, r), tyre)
  pen.mark(ellipse(x, y, r * 0.55, r * 0.55), 'belly')
  pen.mark(ellipse(x, y, r * 0.2, r * 0.2), 'hard', 'line')
}

export const frycart: Template = {
  anchors: [
    anchors([24, 30], 12, 11, [33, 40], [24, 38]),
    anchors([24, 28], 13, 10, [34, 38], [24, 32]),
    anchors([24, 28], 12, 10, [34, 38], [24, 32]),
  ],
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      // A paper bag brimming with fried bites, a skewer stuck in.
      pen.pair(ellipse(18, 44, 4, 2.4), 'hard')
      pen.part(curve([30, 24], [34, 14], [38, 4], 1), 'belly', true)
      for (const [x, y, r] of [[18, 18, 5], [30, 19, 4.6], [24, 14, 5]] as const) nugget(pen, x, y, r)
      pen.part(polygon([11, 20], [15, 23], [19, 20], [23, 23], [27, 20], [31, 23], [37, 20], [34, 43], [14, 43]), 'belly')
      pen.mark(box(12, 38, 36, 41), 'main')
      return
    }
    if (stage === 2) {
      // The push cart: a counter on two wheels with a handle out the side.
      pen.part(curve([35, 26], [46, 24], [44, 33], 1.6), 'hard', true)
      for (const [x, y, r] of [[15, 17, 4], [24, 14, 5], [32, 17, 4.2]] as const) nugget(pen, x, y, r)
      pen.part(box(8, 19, 40, 22), 'hard')
      pen.part(tin(10, 21, 38, 39))
      pen.front(tin(13, 23, 35, 37))
      wheel(pen, 12, 40, 5.4)
      wheel(pen, 36, 40, 5.4)
      return
    }
    // A whole stall: a scalloped awning on two poles, lamps, a boiling wok and big wheels.
    pen.pair(box(5, 9, 7.4, 40), 'hard')
    pen.pair(curve([12, 29], [1, 26], [3, 18], 2.2, 1.8), 'main')
    pen.pair(ellipse(3, 17, 2.8, 2.8), 'belly')
    const awning = union(polygon([9, 0], [39, 0], [47, 9], [1, 9]), ...[5, 13, 21, 27, 35, 43].map((x) => ellipse(x, 9, 4.6, 3.6)))
    pen.part(awning, 'accent')
    for (const x of [10, 22, 34]) pen.mark(polygon([x + 3, 0], [x + 8, 0], [x + 9, 13], [x, 13]), 'belly')
    pen.pair(ellipse(11, 16, 2.6, 3), 'glow', true)
    for (const [x, y, r] of [[19, 16, 3.4], [24, 14, 4], [29, 16, 3.4]] as const) nugget(pen, x, y, r)
    pen.part(both(ellipse(24, 16, 11, 7), below(17)), 'hard')
    pen.part(tin(9, 22, 39, 40))
    pen.front(tin(13, 24, 35, 38))
    flame(pen, 24, 43, 2.6)
    wheel(pen, 11, 41, 5.6)
    wheel(pen, 37, 41, 5.6)
  },
  face: face([29, 28, 28], [6, 6, 6]),
}

/** One tray of a lunch box: square shouldered, with a lip along the top and a clasp. */
function tray(pen: Pen, x0: number, y0: number, x1: number, y1: number, material: Material = 'main') {
  pen.part(tin(x0, y0, x1, y1, 2), material)
  pen.part(box(x0 - 1, y0, x1 + 1, y0 + 2.4), 'hard')
}

/** A full box seen from the front: rice, a braised egg, a sausage and greens above the rim. */
function meal(pen: Pen, x0: number, x1: number, y: number) {
  const w = x1 - x0
  pen.part(both(ellipse((x0 + x1) / 2, y, w * 0.46, 7), above(y)), 'belly')
  pen.part(curve([x0 + 4, y - 3], [x0 + 6, y - 10], [x0 + 13, y - 8], 2.6), 'accent')
  pen.part(ellipse(x1 - 8, y - 6, 5, 4.6), 'belly')
  pen.mark(ellipse(x1 - 8, y - 6, 2.4, 2.2), 'glow')
  pen.part(union(ellipse(24, y - 7, 3, 2.6), ellipse(27, y - 5.5, 2.4, 2.2)), 'hard')
}

export const bento: Template = {
  anchors: [
    anchors([24, 31], 14, 10, [37, 39], [24, 37]),
    anchors([24, 24], 14, 10, [37, 36], [24, 34]),
    anchors([24, 24], 14, 10, [37, 36], [24, 34]),
  ],
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      pen.pair(box(11, 42, 17, 46), 'hard')
      meal(pen, 6, 42, 23)
      tray(pen, 6, 23, 42, 43)
    } else if (stage === 2) {
      pen.pair(box(10, 42, 17, 46), 'hard')
      // Chopsticks held up like a drum major's.
      pen.pair(curve([10, 30], [2, 29], [3, 21], 2, 1.6), 'belly')
      pen.pair(polygon([0, 1], [2.4, 0], [6, 25], [3.4, 26]), 'accent', true)
      meal(pen, 8, 40, 13)
      tray(pen, 8, 13, 40, 30)
      tray(pen, 6, 31, 42, 43, 'accent')
    } else {
      // Three trays under a carrying frame, crossed chopsticks behind like standards.
      pen.pair(box(8, 43, 16, 46), 'hard')
      pen.pair(polygon([1, 1], [4.5, 0], [18, 30], [14.5, 31]), 'accent', true)
      pen.pair(curve([10, 27], [0, 27], [2, 36], 3, 2.4), 'belly')
      pen.pair(box(3, 10, 6, 36), 'hard')
      pen.part(box(3, 6, 45, 9.5), 'hard')
      pen.part(box(19, 2, 29, 7), 'glow')
      meal(pen, 9, 39, 16)
      tray(pen, 9, 16, 39, 30)
      tray(pen, 8, 30, 40, 38, 'accent')
      tray(pen, 6, 37, 42, 45)
    }
    if (pen.back) {
      const y = byStage(stage, 30, 19, 20)
      pen.mark(union(box(21, y, 27, y + 10), box(17, y + 3, 31, y + 6)), 'belly')
    }
  },
  face: face([31, 21, 22], [7, 7, 6.5]),
}

export const scooter: Template = {
  anchors: [
    anchors([17, 25], 11, 11, [37, 34], [32, 33]),
    anchors([15, 22], 10, 10, [37, 33], [30, 31]),
    anchors([15, 19], 11, 10, [37, 33], [30, 29]),
  ],
  body(pen) {
    const stage = pen.stage
    const handlebar = (x: number, y: number) => {
      pen.part(curve([x - 9, y - 4], [x, y + 1], [x + 10, y - 3], 1.4), 'hard', true)
      for (const [mx, my] of [[x - 9, y - 7], [x + 11, y - 6]] as const) pen.part(ellipse(mx, my, 3, 2.6), 'accent')
    }
    if (stage === 1) {
      pen.part(curve([17, 17], [19, 9], [27, 9], 1.6), 'hard')
      pen.part(ellipse(28, 9, 2.8, 2.6), 'accent')
      wheel(pen, 12, 39, 7)
      wheel(pen, 37, 39, 7)
      pen.part(union(tin(20, 29, 36, 40, 3), ellipse(35, 31, 10, 7)))
      pen.part(curve([27, 24], [35, 22], [43, 25], 2.6), 'hard')
      pen.part(ellipse(17, 26, 11.5, 11.5))
      pen.front(ellipse(17, 28, 9, 8.5))
      pen.part(ellipse(17, 15, 3.4, 3.2), 'glow')
    } else if (stage === 2) {
      // Stretched out and leaning into the wind.
      pen.part(polygon([38, 33], [48, 31], [48, 34], [39, 37]), 'hard')
      for (const y of [13, 19]) pen.part(curve([31, y], [39, y - 1], [47, y], 0.9), 'belly', true)
      handlebar(16, 11)
      wheel(pen, 10, 39, 6.6)
      wheel(pen, 37, 38, 7.4)
      pen.part(union(polygon([14, 28], [28, 32], [30, 41], [13, 41]), ellipse(33, 30, 11, 7.5)))
      pen.part(curve([25, 23], [34, 20], [44, 23], 2.6, 2), 'hard')
      pen.mark(curve([24, 33], [33, 30], [44, 31], 1.2), 'glow')
      pen.part(union(ellipse(15, 22, 10, 10.5), polygon([6, 24], [24, 24], [21, 36], [10, 36])))
      pen.front(ellipse(15, 24, 7.8, 8.5))
      pen.part(ellipse(16, 11, 3.4, 3.2), 'glow')
    } else {
      // The iron steed: exhaust fire, swept mirrors and a crest like a mane.
      for (const [x, y, r] of [[44, 37, 3.6], [43, 25, 3], [39, 16, 2.6]] as const) flame(pen, x, y, r)
      pen.part(polygon([20, 14], [28, 0], [28, 8], [39, 2], [33, 12], [42, 12], [28, 20]), 'accent')
      pen.part(curve([8, 10], [15, 14], [27, 8], 1.6), 'hard', true)
      pen.part(polygon([0, 2], [10, 5], [8, 12], [2, 10]), 'accent')
      pen.part(polygon([30, 4], [24, 8], [27, 13], [33, 9]), 'accent')
      wheel(pen, 10, 38, 8)
      wheel(pen, 36, 37, 8.6)
      pen.part(union(polygon([13, 25], [30, 30], [30, 42], [12, 39]), ellipse(32, 29, 13, 8)))
      pen.part(curve([23, 21], [34, 17], [45, 20], 3, 2), 'hard')
      pen.mark(union(curve([22, 32], [32, 28], [45, 30], 1.3), curve([23, 36], [31, 34], [40, 36], 1)), 'glow')
      pen.part(union(ellipse(15, 19, 11, 10.5), polygon([5, 20], [25, 20], [22, 33], [9, 33])))
      pen.front(ellipse(15, 21, 8.5, 8.5))
      pen.part(both(ellipse(9.5, 33, 8.5, 6), above(33)), 'main')
      pen.part(ellipse(15.5, 8, 4, 3.6), 'glow')
    }
    if (pen.back) pen.mark(tin(...byStage(stage, [28, 29, 40, 35], [30, 27, 39, 32], [29, 26, 40, 32]) as [number, number, number, number]), 'belly')
  },
  face: face([26, 22, 20], [5.5, 5, 5.5], [17, 15, 15]),
}

/** A spiral groove: the line that winds between the turns of a mosquito coil. */
function spiral(cx: number, cy: number, from: number, to: number, turns: number, r: number, flat = 1): Shape {
  const at = (t: number): Point => {
    const angle = t * turns * Math.PI * 2 + Math.PI / 2
    const reach = from + (to - from) * t
    return [cx + Math.cos(angle) * reach, cy + Math.sin(angle) * reach * flat]
  }
  const steps = Math.ceil(turns * 8)
  return union(...Array.from({ length: steps }, (_, i) => curve(at(i / steps), at((i + 0.5) / steps), at((i + 1) / steps), r)))
}

/** A coil seen face on, its turns picked out by the groove between them. */
function coilDisc(pen: Pen, y: number, rx: number, ry: number, from: number) {
  const disc = ellipse(24, y, rx, ry)
  pen.part(disc)
  pen.mark(both(disc, spiral(24, y, from, rx - 2.5, (rx - from) / 6.5, 0.8, ry / rx)), 'hard')
}

const ember = (pen: Pen, x: number, y: number, r: number) => {
  pen.part(ellipse(x, y, r, r), 'accent', true)
  pen.mark(ellipse(x, y, r * 0.55, r * 0.55), 'glow')
}

const smoke = (pen: Pen, x: number, y: number, h: number) =>
  pen.part(union(curve([x, y], [x - 5, y - h * 0.3], [x, y - h * 0.55], 1.4, 1.8), curve([x, y - h * 0.55], [x + 5, y - h * 0.8], [x + 1, y - h], 1.8, 1)), 'belly', true)

export const coil: Template = {
  anchors: [
    anchors([24, 26], 11, 10, [34, 40], [24, 38]),
    anchors([24, 12], 10, 9, [34, 40], [24, 35]),
    anchors([24, 16], 11, 10, [36, 40], [24, 36]),
  ],
  body(pen) {
    const stage = pen.stage
    const head = (x: number, y: number, r: number) => {
      pen.part(ellipse(x, y, r, r * 0.9))
      pen.front(ellipse(x, y + 2, r * 0.78, r * 0.62))
    }
    if (stage === 1) {
      pen.part(polygon([17, 46], [21, 40], [27, 40], [31, 46]), 'hard')
      // One flat coil, the face at its heart and the lit end sticking out.
      coilDisc(pen, 26, 19, 17, 10)
      pen.part(curve([38, 34], [44, 33], [45, 26], 2.4))
      ember(pen, 45, 24, 3.2)
      smoke(pen, 44, 19, 18)
      head(24, 26, 9.5)
    } else if (stage === 2) {
      // The end of the coil lifts off as a neck.
      smoke(pen, 42, 30, 26)
      smoke(pen, 6, 30, 20)
      coilDisc(pen, 34, 19, 12, 4)
      pen.part(curve([33, 34], [39, 22], [25, 15], 3.6, 3.4))
      ember(pen, 43, 37, 3.4)
      pen.pair(curve([18, 7], [13, 6], [11, 0], 1.8, 1), 'accent')
      head(24, 12, 10)
    } else {
      // The night warden: a dragon rising from two stacked coils, wreathed in smoke.
      smoke(pen, 5, 30, 28)
      smoke(pen, 43, 30, 28)
      coilDisc(pen, 38, 23, 8.5, 7)
      coilDisc(pen, 29, 17, 8, 5)
      pen.part(curve([30, 32], [34, 24], [24, 18], 5, 4.6))
      for (const [x, y, r] of [[13, 12, 4.5], [35, 12, 4.5], [10, 20, 3.8], [38, 20, 3.8]] as const) puff(pen, x, y, r)
      pen.pair(curve([17, 9], [10, 8], [9, -1], 2.4, 1), 'hard')
      pen.pair(curve([12, 6], [8, 7], [4, 3], 1.5, 0.8), 'hard')
      for (const x of [9, 39]) ember(pen, x, -1, 1.8)
      head(24, 16, 12)
      pen.pair(curve([14, 20], [4, 23], [3, 14], 1.1, 0.8), 'accent', true)
      ember(pen, 45, 33, 3.2)
    }
    if (pen.back) {
      const [y, r] = byStage<[number, number]>(stage, [26, 8], [12, 7], [16, 8])
      pen.mark(spiral(24, y, 1, r, 1.6, 0.9), 'accent')
    }
  },
  face: face([25, 11, 15], [5.5, 5, 5.5]),
}

/** Popped rice flying. */
const kernels = (pen: Pen, list: ReadonlyArray<readonly [number, number, number]>) => {
  for (const [x, y, r] of list) pen.part(ellipse(x, y, r, r * 0.85), 'belly')
}

export const puffer: Template = {
  anchors: [
    anchors([23, 30], 12, 11, [34, 38], [24, 36]),
    anchors([19, 29], 11, 11, [36, 38], [27, 32]),
    anchors([24, 29], 12, 11, [37, 36], [24, 34]),
  ],
  body(pen) {
    const stage = pen.stage
    const lugs = (x: number, y: number, rx: number, ry: number) => {
      pen.mark(both(ellipse(x, y, rx, ry), union(box(x - rx, y - ry + 2, x + rx, y - ry + 4), box(x - rx, y + ry - 4, x + rx, y + ry - 2))), 'accent')
    }
    if (stage === 1) {
      pen.pair(curve([17, 36], [13, 40], [13, 45], 2, 1.6), 'hard')
      kernels(pen, [[24, 15, 4], [18, 17, 2.6], [31, 17, 2.8], [30, 8, 2], [16, 9, 1.8]])
      pen.part(ellipse(24, 29, 13, 12.5))
      pen.part(box(17, 16, 31, 20), 'hard')
      lugs(24, 29, 13, 12.5)
      pen.part(curve([35, 28], [44, 28], [43, 20], 1.2), 'hard', true)
      pen.part(ellipse(43, 19, 2.6, 2.6), 'accent')
    } else if (stage === 2) {
      // The barrel tips up and fires to the right, turned by a crank wheel.
      kernels(pen, [[41, 8, 4.5], [35, 4, 2.8], [45, 16, 2.6], [46, 2, 1.8], [33, 12, 1.8]])
      pen.part(curve([20, 30], [28, 26], [36, 16], 9, 6))
      pen.part(ellipse(36, 15, 6.5, 4.5, 0.85), 'hard')
      pen.part(minus(ellipse(37, 32, 7.5, 7.5), ellipse(37, 32, 4.8, 4.8)), 'accent')
      pen.part(curve([31, 32], [37, 32], [43, 32], 0.9), 'accent', true)
      pen.pair(curve([18, 36], [11, 39], [10, 45], 2.6, 2), 'hard')
      pen.part(curve([28, 34], [33, 39], [33, 45], 2.4, 2), 'hard')
      pen.part(ellipse(19, 29, 12, 12))
      lugs(19, 29, 12, 12)
    } else {
      // Stood on wheels, muzzle to the sky: a burst as wide as a festival.
      for (const [x, y, r] of [[6, 14, 3.4], [42, 14, 3.4]] as const) flame(pen, x, y, r)
      kernels(pen, [[24, 4, 5], [15, 5, 4], [33, 5, 4], [8, 3, 2.4], [40, 3, 2.4], [3, 22, 2.2], [45, 22, 2.2], [10, 11, 2], [38, 11, 2]])
      pen.part(polygon([13, 9], [35, 9], [32, 17], [33, 24], [15, 24], [16, 17]), 'hard')
      pen.part(box(12, 8, 36, 11), 'accent')
      pen.pair(curve([14, 28], [2, 24], [4, 33], 2.2, 2.6), 'hard')
      pen.part(ellipse(24, 30, 14, 12))
      lugs(24, 30, 14, 12)
      wheel(pen, 9, 39, 7)
      wheel(pen, 39, 39, 7)
    }
    if (pen.back) {
      const [x, y] = byStage<Point>(stage, [24, 29], [19, 29], [24, 30])
      pen.mark(minus(ellipse(x, y, 7, 7), ellipse(x, y, 4.5, 4.5)), 'belly')
      pen.mark(ellipse(x, y, 2, 2), 'glow')
    }
  },
  face: face([28, 27, 28], [6, 5.5, 6], [24, 19, 24]),
}

/** One bamboo basket: a drum with two woven bands. */
function basket(pen: Pen, y0: number, y1: number, half: number) {
  pen.part(union(tin(24 - half, y0, 24 + half, y1 - 1, 1.5), ellipse(24, y1 - 2, half, 3)), 'accent')
  pen.mark(union(box(24 - half, y0 + 1.5, 24 + half, y0 + 3), box(24 - half, y1 - 4, 24 + half, y1 - 2.5)), 'hard')
}

/** A domed woven lid with a knob. */
function lid(pen: Pen, y: number, half: number, rise: number) {
  pen.part(both(ellipse(24, y, half, rise), above(y)), 'main')
  pen.mark(curve([24 - half * 0.7, y - rise * 0.5], [24, y - rise * 0.15], [24 + half * 0.7, y - rise * 0.5], 0.8), 'hard')
  pen.part(box(24 - half - 1, y - 1, 24 + half + 1, y + 2), 'hard')
  pen.part(ellipse(24, y - rise, 3, 2.4), 'hard')
}

export const steamer: Template = {
  anchors: [
    anchors([24, 30], 13, 10, [35, 40], [24, 37]),
    anchors([24, 20], 12, 10, [35, 40], [24, 34]),
    anchors([24, 28], 13, 10, [36, 40], [24, 34]),
  ],
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      pen.pair(ellipse(17, 44, 4, 2.4), 'hard')
      puff(pen, 36, 10, 3)
      puff(pen, 12, 14, 2.4)
      basket(pen, 25, 43, 15)
      lid(pen, 24, 14, 10)
    } else if (stage === 2) {
      // Two baskets, the upper one with its lid lifted on a bun.
      pen.pair(ellipse(15, 44, 4.6, 2.4), 'hard')
      pen.pair(curve([12, 34], [2, 34], [4, 26], 2.4, 2), 'accent')
      pen.pair(ellipse(4, 25, 3, 3), 'belly')
      puff(pen, 5, 14, 2.6)
      puff(pen, 43, 14, 2.6)
      basket(pen, 30, 43, 14)
      basket(pen, 13, 29, 13)
      pen.part(both(ellipse(24, 13, 8, 7), above(13)), 'belly')
      pen.part(polygon([9, 3], [35, -1], [36, 4], [10, 8]), 'hard')
      pen.part(ellipse(22, 0, 3, 2), 'hard')
    } else {
      // A tower of three, standing in a sea of its own cloud.
      pen.pair(curve([12, 27], [1, 27], [3, 17], 2.6, 2.2), 'accent')
      pen.pair(ellipse(3.5, 16, 3.4, 3.4), 'belly')
      for (const [x, y, r] of [[8, 7, 4], [40, 7, 4], [15, 3, 2.6], [33, 3, 2.6]] as const) puff(pen, x, y, r)
      basket(pen, 37, 45, 15)
      basket(pen, 19, 37, 17)
      basket(pen, 12, 20, 15)
      lid(pen, 12, 15, 11)
      for (const [x, y, r] of [[5, 41, 5], [43, 41, 5], [13, 44, 3.4], [35, 44, 3.4]] as const) puff(pen, x, y, r)
    }
    if (pen.back) {
      const y = byStage(stage, 33, 21, 28)
      pen.mark(union(curve([14, y - 4], [24, y], [34, y - 4], 0.9), curve([14, y + 3], [24, y + 7], [34, y + 3], 0.9)), 'belly')
    }
  },
  face: face([30, 20, 27], [6, 5.5, 6]),
}

/** A mooncake: a golden fluted round with a pressed frame on top. */
function cake(pen: Pen, y: number, rx: number, ry: number) {
  const flutes = Array.from({ length: 10 }, (_, i) => {
    const angle = (i / 10) * Math.PI * 2
    return ellipse(24 + Math.cos(angle) * rx * 0.86, y + Math.sin(angle) * ry * 0.86, rx * 0.25, ry * 0.25)
  })
  // The side of the cake shows under its top, so it reads as a pastry and not a face in a ring.
  pen.part(union(tin(24 - rx, y, 24 + rx, y + ry, 4), ellipse(24, y + ry - 2, rx, 4)), 'hard')
  for (let x = 24 - rx + 3; x < 24 + rx - 1; x += 4.5) pen.mark(box(x, y + ry * 0.55, x + 1.6, y + ry + 1), 'hard', 'dark')
  pen.part(union(ellipse(24, y - 2, rx * 0.95, ry * 0.85), ...flutes.map((f) => both(f, above(y + ry * 0.6)))), 'accent')
  const frame = minus(tin(24 - rx * 0.72, y - ry * 0.72, 24 + rx * 0.72, y + ry * 0.48, 5), tin(24 - rx * 0.6, y - ry * 0.6, 24 + rx * 0.6, y + ry * 0.36, 4))
  pen.mark(frame, 'accent', 'dark')
}

export const mooncake: Template = {
  anchors: [
    anchors([24, 28], 13, 12, [35, 38], [24, 36]),
    anchors([24, 22], 13, 12, [35, 36], [24, 31]),
    anchors([24, 23], 13, 12, [35, 36], [24, 32]),
  ],
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      pen.pair(ellipse(17, 44, 4.2, 2.4), 'hard')
      cake(pen, 28, 17, 14)
    } else if (stage === 2) {
      // Toasting over a little grill.
      for (const [x, r] of [[13, 3], [24, 4], [35, 3]] as const) flame(pen, x, 42, r)
      pen.part(box(5, 43, 43, 45.5), 'hard', true)
      pen.pair(curve([10, 26], [1, 25], [3, 15], 2.6, 2.2), 'main')
      pen.pair(ellipse(3, 14, 3, 3), 'belly')
      cake(pen, 22, 18, 15)
      pen.part(curve([24, 8], [24, 2], [31, 2], 1), 'hard', true)
      pen.part(ellipse(31, 3, 4.4, 2.2, 0.4), 'belly')
    } else {
      // The reunion moon: a great halo behind, carried on two curls of cloud.
      pen.part(minus(ellipse(24, 20, 23.5, 22), ellipse(24, 20, 19, 18)), 'glow')
      pen.pair(curve([11, 26], [1, 25], [2, 14], 3, 2.6), 'main')
      pen.pair(ellipse(2.5, 13, 3.2, 3.2), 'belly')
      cake(pen, 23, 18, 15)
      pen.part(polygon([14, 9], [15, 0], [20, 5], [24, -2], [28, 5], [33, 0], [34, 9], [24, 7]), 'main')
      pen.pair(union(ellipse(9, 42, 7, 4.6), ellipse(17, 44, 6, 3.4), ellipse(3, 38, 3.4, 3.4)), 'belly')
    }
    if (pen.back) {
      const y = byStage(stage, 26, 20, 21)
      pen.mark(union(ellipse(24, y, 3.6, 3.6), ...[[0, -6], [6, 0], [0, 6], [-6, 0]].map(([dx, dy]) => ellipse(24 + dx!, y + dy!, 2.4, 2.4))), 'hard')
    }
  },
  face: face([27, 21, 22], [6, 6.5, 6.5]),
}
