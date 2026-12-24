import { leaf } from '../parts.ts'
import type { Pen } from '../pen.ts'
import { above, below, both, curve, ellipse, minus, polygon, union, type Point } from '../raster.ts'
import { anchors, box, byStage, stagedFace, tin, type Template } from './kit.ts'

/** A rounded mass of leaves built from overlapping clumps. */
function foliage(pen: Pen, clumps: ReadonlyArray<readonly [number, number, number]>) {
  pen.part(union(...clumps.map(([x, y, r]) => ellipse(x, y, r, r * 0.85))))
  for (const [x, y, r] of clumps) pen.mark(curve([x - r * 0.6, y - r * 0.1], [x - r * 0.2, y - r * 0.75], [x + r * 0.4, y - r * 0.5], 0.7), 'main', 'light')
}

/** Aerial roots hanging from the crown. */
const roots = (pen: Pen, x: number, from: number, to: number, r = 1.3) => {
  pen.part(curve([x, from], [x - 2, (from + to) / 2], [x, to], r, r * 0.8), 'hard')
}

export const banyan: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 31], 11, 10, [34, 40], [24, 38]),
    anchors([24, 27], 11, 11, [34, 40], [24, 36]),
    anchors([24, 28], 12, 11, [36, 40], [24, 36]),
  ],
  body(pen) {
    const stage = pen.stage
    const trunk = (top: number, half: number) => {
      pen.part(polygon([24 - half, top], [24 + half, top], [24 + half - 1, 40], [24 + half + 4, 46], [24 + 3, 43], [24, 46], [24 - 3, 43], [24 - half - 4, 46], [24 - half + 1, 40]), 'hard')
      pen.front(ellipse(24, top + (44 - top) * 0.5, half - 1.5, 9))
    }
    if (stage === 1) {
      roots(pen, 9, 20, 34)
      roots(pen, 40, 20, 32)
      trunk(22, 12)
      foliage(pen, [[13, 19, 8], [24, 14, 10], [35, 19, 8]])
    } else if (stage === 2) {
      for (const x of [6, 43]) roots(pen, x, 18, 44, 1.6)
      roots(pen, 11, 20, 34)
      roots(pen, 38, 20, 36)
      trunk(17, 12)
      foliage(pen, [[9, 17, 9], [17, 9, 9], [31, 9, 9], [39, 17, 9], [24, 12, 10]])
    } else {
      // The old grandfather of the temple square: roots thick as trunks and a crown from edge to edge.
      for (const x of [3, 45]) {
        roots(pen, x, 20, 46, 2.8)
        roots(pen, x < 24 ? 10 : 39, 20, 40, 1.4)
      }
      trunk(17, 13)
      foliage(pen, [[6, 17, 9], [12, 8, 10], [24, 6, 12], [36, 8, 10], [42, 17, 9], [15, 16, 8], [33, 16, 8]])
      // A beard of roots under the face.
      pen.part(polygon([15, 37], [33, 37], [31, 44], [28, 41], [26, 46], [24, 42], [22, 46], [20, 41], [17, 44]), 'belly')
    }
    if (pen.back) {
      const y = byStage(stage, 33, 30, 30)
      pen.mark(union(curve([20, y - 7], [18, y], [21, y + 9], 0.9), curve([28, y - 7], [30, y], [27, y + 9], 0.9), ellipse(24, y, 2.4, 3.4)), 'hard')
    }
  },
  face: stagedFace([29, 25, 27], [5.5, 5.5, 6]),
}

/** A fan of long fronds springing from one crown. */
function fronds(pen: Pen, x: number, y: number, tips: ReadonlyArray<Point>, r: number) {
  for (const [tx, ty] of tips) {
    const via: Point = [(x + tx) / 2, Math.min(y, ty) - 6]
    pen.part(curve([x, y], via, [tx, ty], r, 0.8))
    pen.mark(curve([x, y - 1], via, [tx, ty], 0.5), 'main', 'light')
  }
}

/** The smooth ringed stem of a palm. */
const stem = (pen: Pen, x: number, top: number, bottom: number, half: number) => {
  pen.part(union(box(x - half, top, x + half, bottom - 2), ellipse(x, bottom - 2, half + 1, 2.6)), 'hard')
  for (let y = top + 3; y < bottom - 3; y += 3.6) pen.mark(box(x - half, y, x + half, y + 1), 'hard', 'dark')
}

export const arecapalm: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 31], 11, 11, [32, 40], [24, 38]),
    anchors([24, 20], 10, 10, [30, 40], [24, 34]),
    anchors([24, 20], 11, 11, [32, 40], [24, 34]),
  ],
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      pen.pair(ellipse(17, 44, 4.4, 2.4), 'hard')
      fronds(pen, 24, 22, [[5, 17], [24, 2], [43, 17]], 3.6)
      pen.part(union(ellipse(24, 33, 11.5, 11.5), ellipse(24, 24, 6, 6)), 'belly')
    } else if (stage === 2) {
      // All legs and neck.
      stem(pen, 24, 24, 46, 4)
      fronds(pen, 24, 11, [[2, 17], [8, 1], [27, -1], [42, 3], [46, 19]], 3.6)
      pen.part(ellipse(24, 21, 11, 11.5), 'belly')
      pen.part(polygon([15, 14], [24, 8], [33, 14], [28, 13], [24, 16], [20, 13]))
    } else {
      // The star picker: fruit in clusters, fronds like a royal fan and a star at the tip.
      stem(pen, 24, 28, 46, 5)
      pen.pair(curve([18, 36], [9, 40], [8, 46], 2.6, 2), 'hard')
      fronds(pen, 24, 12, [[0, 31], [1, 10], [11, 0], [37, 0], [47, 10], [48, 31]], 4.2)
      for (const [x, y] of [[9, 25], [13, 29], [8, 31]] as const) {
        pen.part(ellipse(x, y, 2.8, 3.4), 'accent')
        pen.mirrored(() => pen.part(ellipse(x, y, 2.8, 3.4), 'accent'))
      }
      pen.part(ellipse(24, 22, 12.5, 12.5), 'belly')
      pen.part(polygon([13, 15], [24, 8], [35, 15], [29, 13], [24, 17], [19, 13]))
      pen.part(polygon([24, -6], [26, 0], [31, 1], [27, 4], [29, 9], [24, 6], [19, 9], [21, 4], [17, 1], [22, 0]), 'glow')
    }
    if (pen.back) {
      const y = byStage(stage, 33, 22, 22)
      fronds(pen, 24, y - 6, [[14, y + 6], [24, y + 9], [34, y + 6]], 3)
    }
  },
  face: stagedFace([30, 20, 21], [5.5, 5.5, 6]),
}

/** A curl of wrought iron. */
const scroll = (pen: Pen, x: number, y: number, r: number) => pen.part(minus(ellipse(x, y, r, r), ellipse(x, y, r - 1.8, r - 1.8)), 'hard', true)

const bloom = (pen: Pen, x: number, y: number, r: number) => {
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 - Math.PI / 2
    pen.part(ellipse(x + Math.cos(angle) * r * 0.8, y + Math.sin(angle) * r * 0.8, r * 0.65, r * 0.65), 'accent', true)
  }
  pen.part(ellipse(x, y, r * 0.5, r * 0.5), 'glow', true)
}

/** A terracotta window box. */
const planter = (pen: Pen, y: number, half: number, floor: number) => {
  pen.part(polygon([24 - half, y], [24 + half, y], [24 + half - 3, floor], [24 - half + 3, floor]), 'belly')
  pen.part(box(24 - half - 1.5, y - 1, 24 + half + 1.5, y + 3), 'accent')
}

export const grille: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 32], 12, 9, [35, 40], [24, 39]),
    anchors([24, 33], 13, 9, [37, 40], [24, 39]),
    anchors([24, 30], 13, 10, [37, 40], [24, 39]),
  ],
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      pen.part(curve([24, 26], [20, 18], [24, 12], 1.4), 'main')
      leaf(pen, [23, 19], [11, 13], 3.6)
      leaf(pen, [23, 21], [36, 15], 3.6)
      bloom(pen, 24, 11, 5.6)
      scroll(pen, 8, 25, 5)
      scroll(pen, 40, 25, 5)
      planter(pen, 25, 14, 45)
    } else if (stage === 2) {
      // A square grille stands behind the box, curls in its corners.
      pen.part(minus(box(4, 3, 44, 34), box(7, 6, 41, 31)), 'hard')
      for (const x of [15, 24, 33]) pen.part(box(x - 0.8, 4, x + 0.8, 30), 'hard', true)
      for (const [x, y] of [[11, 11], [37, 11], [11, 23], [37, 23]] as const) scroll(pen, x, y, 5)
      leaf(pen, [22, 27], [9, 19], 3.6)
      leaf(pen, [26, 27], [39, 19], 3.6)
      for (const [x, y] of [[24, 14], [14, 21], [34, 21]] as const) bloom(pen, x, y, 4.4)
      planter(pen, 27, 18, 45)
      pen.pair(box(8, 44, 13, 46), 'hard')
    } else {
      // The arched window of a whole old house in bloom.
      pen.part(minus(union(box(1, 16, 47, 40), both(ellipse(24, 17, 23, 21), above(17))), union(box(5, 17, 43, 40), both(ellipse(24, 17, 19, 17), above(17)))), 'hard')
      for (const x of [12, 24, 36]) pen.part(box(x - 0.8, 1, x + 0.8, 34), 'hard', true)
      for (const [x, y] of [[9, 14], [39, 14], [18, 7], [30, 7], [8, 27], [40, 27]] as const) scroll(pen, x, y, 4.4)
      pen.pair(curve([12, 36], [-2, 30], [5, 8], 1.6, 1), 'main')
      leaf(pen, [5, 16], [0, 7], 2.6)
      leaf(pen, [43, 16], [48, 7], 2.6)
      leaf(pen, [21, 22], [9, 17], 4)
      leaf(pen, [27, 22], [39, 17], 4)
      for (const [x, y, r] of [[24, 7, 6], [13, 17, 5], [35, 17, 5], [5, 7, 3.6], [43, 7, 3.6]] as const) bloom(pen, x, y, r)
      planter(pen, 23, 20, 44)
      pen.pair(box(6, 43, 13, 46), 'hard')
    }
    if (pen.back) {
      const y = byStage(stage, 36, 37, 34)
      for (const x of [17, 31]) pen.mark(minus(ellipse(x, y, 4, 4), ellipse(x, y, 2.4, 2.4)), 'hard')
    }
  },
  face: stagedFace([31, 33, 31], [6, 6.5, 7]),
}

/** A pomelo: a heavy round bottom drawing up into a short neck. */
function fruit(pen: Pen, y: number, rx: number, ry: number) {
  pen.part(union(ellipse(24, y, rx, ry), ellipse(24, y - ry * 0.75, rx * 0.45, ry * 0.55)))
  for (const [dx, dy] of [[-0.6, 0.4], [0.65, 0.2], [0.35, 0.7], [-0.7, -0.15], [0.5, -0.5]] as const) pen.mark(ellipse(24 + dx * rx, y + dy * ry, 0.8, 0.8), 'main', 'dark')
}

/** Peel cut into petals and worn as a hat, as children do at the moon festival. */
const peelHat = (pen: Pen, y: number, w: number) => {
  const petal = (from: Point, via: Point, to: Point, r: number) => {
    pen.part(curve(from, via, to, r, 1), 'belly')
    pen.mark(curve(from, via, to, r * 0.3, 0.3), 'accent')
  }
  for (const side of [-1, 1]) {
    petal([24, y - 4], [24 + side * w, y - 4], [24 + side * (w + 3), y + 9], 4.4)
    petal([24, y - 4], [24 + side * w * 0.6, y - 12], [24 + side * w, y - 9], 3)
  }
  pen.part(both(ellipse(24, y + 1, w * 0.72, 9), above(y + 1)), 'belly')
}

export const pomelo: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 31], 13, 11, [36, 40], [24, 37]),
    anchors([24, 29], 13, 11, [36, 40], [24, 36]),
    anchors([24, 27], 14, 12, [37, 38], [24, 35]),
  ],
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      pen.pair(ellipse(17, 44, 4.2, 2.4), 'hard')
      fruit(pen, 32, 15, 13)
      pen.part(curve([24, 15], [23, 11], [26, 9], 1.2), 'hard', true)
      leaf(pen, [25, 11], [37, 6], 3.6)
    } else if (stage === 2) {
      pen.pair(ellipse(16, 44, 4.6, 2.4), 'hard')
      pen.pair(curve([13, 32], [4, 33], [4, 41], 2.4, 2))
      fruit(pen, 31, 15, 13.5)
      peelHat(pen, 17, 15)
      pen.part(curve([24, 9], [22, 4], [25, 2], 1.2), 'hard', true)
      leaf(pen, [24, 3], [34, 0], 3)
    } else {
      // Under the full moon, a cloak of peel and a tall crown of leaves.
      pen.part(ellipse(24, 16, 19, 17), 'glow')
      for (const [x, y] of [[1, 30], [3, 42]] as const) {
        leaf(pen, [16, 34], [x, y], 4.6, 'belly')
        leaf(pen, [32, 34], [48 - x, y], 4.6, 'belly')
      }
      pen.pair(ellipse(15, 44, 5.4, 2.6), 'hard')
      fruit(pen, 30, 17, 14.5)
      peelHat(pen, 14, 18)
      for (const [x, y] of [[10, -2], [24, -5], [38, -2]] as const) leaf(pen, [24, 6], [x, y], 3.4)
      pen.part(ellipse(24, 6, 3, 3), 'accent')
    }
    if (pen.back) {
      const y = byStage(stage, 31, 30, 29)
      for (const x of [15, 24, 33]) pen.mark(curve([24, y - 10], [x, y], [x, y + 11], 0.8), 'belly')
    }
  },
  face: stagedFace([29, 28, 26], [6, 6.5, 7]),
}

/** A wooden loft: plank walls under a pitched roof. */
function loft(pen: Pen, x0: number, wall: number, x1: number, floor: number, peak: number) {
  pen.part(box(x0, wall, x1, floor), 'hard')
  for (let x = x0 + 5; x < x1 - 2; x += 5) pen.mark(box(x, wall, x + 1, floor), 'hard', 'dark')
  pen.part(polygon([x0 - 4, wall + 2], [(x0 + x1) / 2, peak], [x1 + 4, wall + 2]), 'accent')
}

/** A pigeon's head peeking out, or a whole bird when it has a tail. */
const pigeon = (pen: Pen, x: number, y: number, s: number, dir: 1 | -1) => {
  pen.part(union(ellipse(x, y, s, s * 0.8), polygon([x - dir * s, y - 1], [x - dir * s * 2, y + s * 0.5], [x - dir * s * 0.5, y + s * 0.6])), 'belly')
  pen.part(ellipse(x + dir * s * 0.7, y - s * 0.6, s * 0.65, s * 0.65), 'belly')
  pen.part(polygon([x + dir * s * 1.2, y - s * 0.8], [x + dir * s * 1.9, y - s * 0.45], [x + dir * s * 1.2, y - s * 0.3]), 'glow', true)
  pen.mark(ellipse(x + dir * s * 0.75, y - s * 0.75, 0.8, 0.8), 'hard', 'line')
}

export const pigeonloft: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 31], 12, 10, [35, 40], [24, 38]),
    anchors([24, 25], 12, 10, [36, 36], [24, 32]),
    anchors([24, 26], 12, 10, [36, 36], [24, 32]),
  ],
  body(pen) {
    const stage = pen.stage
    const doorway = (y: number, r: number) => pen.front(union(ellipse(24, y, r, r), box(24 - r, y, 24 + r, y + r)))
    if (stage === 1) {
      pen.pair(ellipse(17, 44, 4, 2.4), 'belly')
      loft(pen, 11, 23, 37, 43, 8)
      pigeon(pen, 26, 9, 4, 1)
      doorway(31, 10)
    } else if (stage === 2) {
      // Up on stilts, with a lodger at each end of the landing board.
      pen.pair(box(12, 36, 15.5, 46), 'hard')
      pen.pair(curve([14, 45], [20, 40], [26, 37], 0.9), 'hard', true)
      loft(pen, 10, 17, 38, 37, 3)
      pen.part(box(1, 36, 47, 39), 'accent')
      pigeon(pen, 6, 31, 4.2, 1)
      pigeon(pen, 42, 31, 4.2, -1)
      pen.part(box(23, -3, 25, 6), 'hard', true)
      pen.part(polygon([25, -3], [33, -1], [25, 2]), 'glow')
      doorway(25, 10.5)
    } else {
      // The homing tower: two storeys, outstretched wings of its own and the flock wheeling round.
      for (const side of [-1, 1]) {
        const at = (x: number, y: number): Point => [24 + side * x, y]
        pen.part(polygon(at(12, 20), at(24, 8), at(22, 16), at(25, 17), at(20, 23), at(24, 26), at(17, 29), at(20, 33), at(11, 33)), 'belly')
      }
      pen.pair(box(13, 40, 18, 46), 'hard')
      loft(pen, 11, 18, 37, 42, 7)
      pen.part(box(6, 39, 42, 43), 'accent')
      loft(pen, 16, 6, 32, 14, -4)
      pen.part(ellipse(24, 10, 3.4, 3.4), 'glow')
      pigeon(pen, 7, 4, 3.6, 1)
      pigeon(pen, 41, 4, 3.6, -1)
      doorway(26, 10.5)
    }
    if (pen.back) {
      const y = byStage(stage, 33, 27, 29)
      pen.mark(union(ellipse(24, y, 5, 5), box(19, y, 29, y + 8)), 'accent')
    }
  },
  face: stagedFace([30, 24, 26], [5.5, 6, 6]),
}

/** Basket work: a body with the strips crossing over it. */
function weave(pen: Pen, shape: ReturnType<typeof ellipse>, y0: number, y1: number) {
  pen.part(shape, 'belly')
  for (let y = y0 + 3, row = 0; y < y1 - 2; y += 4, row++) {
    pen.mark(both(shape, box(0, y, 48, y + 1)), 'hard')
    for (let x = row % 2 ? 6 : 10; x < 44; x += 8) pen.mark(both(shape, box(x, y - 3, x + 2, y)), 'hard', 'light')
  }
}

export const wicker: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 31], 13, 11, [36, 40], [24, 37]),
    anchors([24, 26], 12, 11, [34, 38], [24, 34]),
    anchors([24, 25], 13, 11, [36, 38], [24, 34]),
  ],
  body(pen) {
    const stage = pen.stage
    const clearing = (y: number) => pen.front(ellipse(24, y, 10, 8))
    const handle = (x: number, y: number, top: number) => pen.part(minus(both(ellipse(24, y, x, y - top), above(y)), ellipse(24, y, x - 2.6, y - top - 2.6)), 'hard')
    if (stage === 1) {
      pen.pair(ellipse(17, 44, 4.2, 2.4), 'hard')
      handle(14, 22, 5)
      weave(pen, union(box(10, 21, 38, 36), ellipse(24, 35, 14, 9)), 20, 44)
      pen.part(box(8, 19, 40, 23), 'main')
      clearing(33)
      leaf(pen, [30, 8], [40, 3], 3)
    } else if (stage === 2) {
      // A bamboo hat and a staff of green cane.
      pen.pair(ellipse(16, 44, 4.6, 2.4), 'hard')
      pen.part(box(3, 10, 6.5, 46), 'main')
      for (const y of [18, 28, 38]) pen.mark(box(3, y, 6.5, y + 1.2), 'main', 'dark')
      leaf(pen, [5, 12], [13, 4], 2.6)
      weave(pen, union(polygon([14, 19], [34, 19], [40, 36], [8, 36]), ellipse(24, 35, 16, 9)), 18, 44)
      pen.pair(curve([13, 30], [6, 32], [6, 28], 2.4, 2), 'hard')
      clearing(29)
      pen.part(polygon([24, 2], [44, 19], [4, 19]), 'accent')
      pen.mark(union(curve([24, 3], [17, 12], [13, 18], 0.6), curve([24, 3], [31, 12], [35, 18], 0.6)), 'hard')
    } else {
      // The master weaver: split cane fanned behind like a halo under a hat as wide as a roof.
      for (const [x, y] of [[1, 12], [3, 1], [11, -4], [0, 25]] as const) {
        pen.part(curve([20, 28], [(20 + x) / 2 - 2, (28 + y) / 2 - 3], [x, y], 1.8, 0.8), 'main')
        pen.mirrored(() => pen.part(curve([20, 28], [(20 + x) / 2 - 2, (28 + y) / 2 - 3], [x, y], 1.8, 0.8), 'main'))
      }
      pen.pair(ellipse(14, 44, 5.6, 2.6), 'hard')
      weave(pen, union(polygon([13, 16], [35, 16], [44, 38], [4, 38]), ellipse(24, 37, 20, 8)), 16, 45)
      pen.pair(curve([10, 30], [1, 34], [4, 41], 3, 2.4), 'hard')
      clearing(28)
      pen.part(both(ellipse(24, 19, 22, 16), above(17)), 'accent')
      for (const x of [8, 16, 32, 40]) pen.mark(curve([24, 4], [(24 + x) / 2, 8], [x, 17], 0.6), 'hard')
      pen.part(box(2, 16, 46, 19), 'hard')
      pen.part(ellipse(24, 1, 3.6, 3), 'glow')
    }
    if (pen.back) {
      const y = byStage(stage, 33, 30, 30)
      pen.mark(union(curve([14, y - 6], [24, y + 4], [34, y + 10], 1), curve([34, y - 6], [24, y + 4], [14, y + 10], 1)), 'main')
    }
  },
  face: stagedFace([31, 27, 26], [5.5, 5.5, 6]),
}

/** A round head of carved stone ringed with the tight curls of a guardian lion's mane. */
function guardian(pen: Pen, y: number, r: number, curls: number, curl: number) {
  for (let i = 0; i < curls; i++) {
    const angle = Math.PI * 0.75 + (i / (curls - 1)) * Math.PI * 1.5
    const [cx, cy] = [24 + Math.cos(angle) * r, y + Math.sin(angle) * r * 0.92]
    pen.part(ellipse(cx, cy, curl, curl), 'hard')
    pen.mark(minus(ellipse(cx, cy, curl * 0.6, curl * 0.6), ellipse(cx + 0.8, cy + 0.8, curl * 0.55, curl * 0.55)), 'hard', 'dark')
  }
  pen.pair(ellipse(24 - r * 0.9, y - r * 0.55, 3, 4, -0.7), 'hard')
  pen.part(ellipse(24, y, r, r * 0.9), 'hard')
  pen.front(ellipse(24, y + r * 0.12, r * 0.82, r * 0.68))
  pen.mark(ellipse(24, y - r * 0.68, 1.8, 1.8), 'accent')
}

const plinth = (pen: Pen, y: number, half: number) => {
  pen.part(box(24 - half, y, 24 + half, 46), 'belly')
  pen.part(box(24 - half - 2, y - 1, 24 + half + 2, y + 1.6), 'main')
}

export const stonelion: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 26], 12, 11, [34, 40], [24, 38]),
    anchors([24, 19], 11, 10, [34, 36], [24, 31]),
    anchors([24, 19], 12, 11, [36, 34], [24, 30]),
  ],
  body(pen) {
    const stage = pen.stage
    const paws = (y: number, dx: number) => {
      pen.pair(ellipse(24 - dx, y, 4.6, 3), 'hard')
      for (const x of [-1.6, 1.4]) pen.pair(box(24 - dx + x, y + 0.5, 24 - dx + x + 0.8, y + 3), 'main', true)
    }
    if (stage === 1) {
      pen.part(curve([32, 40], [45, 40], [40, 29], 2.6, 3.4), 'hard')
      pen.part(ellipse(24, 38, 10, 7.5), 'hard')
      guardian(pen, 25, 12, 9, 3.4)
      paws(43, 6)
    } else if (stage === 2) {
      // Sitting upright on its block, one paw on an embroidered ball.
      plinth(pen, 39, 15)
      pen.part(curve([31, 36], [47, 34], [42, 18], 3, 4.4), 'hard')
      pen.part(union(ellipse(24, 30, 10, 9), box(16, 30, 32, 39)), 'hard')
      pen.part(box(21, 29, 27, 38), 'hard')
      paws(37, 7)
      pen.part(ellipse(12, 33, 5, 5), 'accent')
      pen.mark(union(curve([8, 31], [12, 35], [16, 31], 0.6), curve([10, 37], [12, 33], [14, 29], 0.6)), 'glow')
      guardian(pen, 18, 11, 11, 3.8)
    } else {
      // The warden of the courtyard: a full mane, a ribbon across the chest and a tall carved base.
      pen.part(curve([32, 34], [52, 32], [43, 8], 3.6, 5.6), 'hard')
      pen.part(curve([16, 34], [-4, 32], [5, 14], 2.6, 3.6), 'hard')
      plinth(pen, 38, 19)
      pen.mark(union(...[11, 18, 25, 32].map((x) => ellipse(x + 2.5, 43, 2, 1.6))), 'main')
      pen.part(union(ellipse(24, 29, 13, 10), box(13, 29, 35, 38)), 'hard')
      pen.part(polygon([12, 26], [24, 33], [36, 26], [36, 30], [24, 37], [12, 30]), 'accent')
      pen.part(ellipse(24, 35, 3, 3), 'glow')
      paws(36.5, 10)
      guardian(pen, 17, 13, 13, 4.4)
    }
    if (pen.back) {
      const y = byStage(stage, 26, 19, 18)
      for (const [dx, dy] of [[-5, -3], [5, -3], [0, 1], [-5, 5], [5, 5]] as const) pen.mark(minus(ellipse(24 + dx, y + dy, 2.6, 2.6), ellipse(24.8 + dx, y + dy + 0.8, 2.2, 2.2)), 'hard', 'dark')
    }
  },
  face: stagedFace([26, 19, 18], [5.5, 5.5, 6]),
}

/** A petal: pointed, broad at the root. */
const petal = (pen: Pen, root: Point, tip: Point, width: number, material: 'accent' | 'belly') => {
  const [x0, y0] = root
  const [x1, y1] = tip
  const length = Math.hypot(x1 - x0, y1 - y0)
  const [nx, ny] = [(-(y1 - y0) / length) * width, ((x1 - x0) / length) * width]
  const [mx, my] = [x0 + (x1 - x0) * 0.5, y0 + (y1 - y0) * 0.5]
  pen.part(polygon([x0, y0], [mx + nx, my + ny], [x1, y1], [mx - nx, my - ny]), material)
}

const pad = (pen: Pen, x: number, y: number, rx: number, ry: number) => {
  pen.part(minus(ellipse(x, y, rx, ry), polygon([x, y], [x + rx, y - ry], [x + rx, y - ry * 0.2])))
  for (const dx of [-0.6, 0, 0.6]) pen.mark(curve([x, y], [x + dx * rx * 0.5, y + 1], [x + dx * rx, y + ry * 0.55], 0.5), 'main', 'light')
}

export const lotus: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 28], 12, 10, [34, 38], [24, 36]),
    anchors([24, 26], 11, 11, [32, 36], [24, 34]),
    anchors([24, 24], 11, 11, [34, 36], [24, 32]),
  ],
  body(pen) {
    const stage = pen.stage
    const seeds = (y: number, xs: readonly number[]) => {
      for (const x of xs) pen.part(ellipse(x, y, 2.2, 1.8), 'glow', true)
    }
    if (stage === 1) {
      // A seed pod sitting on a floating leaf.
      pad(pen, 24, 42, 20, 5)
      pen.part(union(polygon([9, 20], [39, 20], [31, 39], [17, 39]), ellipse(24, 30, 12, 10)), 'belly')
      pen.part(ellipse(24, 19, 16, 6))
      seeds(18.5, [15, 21, 27, 33])
    } else if (stage === 2) {
      // A child under a leaf as big as an umbrella.
      pad(pen, 24, 43, 17, 4)
      pen.pair(curve([17, 34], [6, 34], [6, 22], 2, 1.6), 'belly')
      pen.part(union(ellipse(24, 26, 12, 11), ellipse(24, 36, 9, 7)), 'belly')
      for (const x of [15, 24, 33]) petal(pen, [24, 42], [x + (x - 24) * 0.5, 31], 4.4, 'accent')
      pen.part(curve([37, 34], [41, 24], [36, 11], 1.4), 'main')
      pad(pen, 24, 10, 20, 8)
      pen.part(ellipse(24, 3, 3, 3.4), 'accent')
    } else {
      // The lord of the pond, enthroned in a flower fully open.
      pad(pen, 11, 41, 12, 6)
      pad(pen, 37, 41, 12, 6)
      for (const tip of [[24, -5], [8, 0], [0, 14], [1, 29]] as const) {
        petal(pen, [24, 30], tip, 9.5, 'accent')
        pen.mirrored(() => petal(pen, [24, 30], tip, 9.5, 'accent'))
      }
      for (const tip of [[13, 7], [8, 22]] as const) {
        petal(pen, [24, 34], tip, 7, 'belly')
        pen.mirrored(() => petal(pen, [24, 34], tip, 7, 'belly'))
      }
      pen.part(union(ellipse(24, 23, 12, 11.5), ellipse(24, 34, 9, 7)), 'belly')
      pen.part(ellipse(24, 12.5, 9, 3.4))
      seeds(12, [19, 24, 29])
      for (const x of [12, 24, 36]) petal(pen, [24, 45], [x, 32], 6, 'accent')
    }
    if (pen.back) {
      const y = byStage(stage, 30, 28, 26)
      for (const x of [16, 24, 32]) petal(pen, [24, y + 12], [x, y - 4], 4, 'accent')
    }
  },
  face: stagedFace([28, 25, 23], [5.5, 5.5, 5.5]),
}
