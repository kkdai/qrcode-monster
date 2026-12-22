import { above, below, both, curve, ellipse, minus, polygon, union, type Point } from '../raster.ts'
import { anchors, byStage, plainFace, type Template } from './kit.ts'

/** A scalloped half fan opening upwards from `hinge`. */
const fan = (cx: number, hinge: number, rx: number, ry: number, ribs: number, spike = 1.16) => {
  const points: Point[] = [[cx, hinge]]
  for (let i = 0; i <= ribs; i++) {
    const angle = Math.PI * (1.02 + (i / ribs) * 0.96)
    const k = i % 2 ? spike : 1
    points.push([cx + Math.cos(angle) * rx * k, hinge - 8 + Math.sin(angle) * ry * k])
  }
  return polygon(...points)
}

export const clam: Template = {
  anchors: [
    anchors([24, 34], 10, 8, [35, 41], [24, 38]),
    anchors([24, 22], 9, 8, [36, 40], [24, 32]),
    anchors([24, 22], 9, 8, [36, 40], [24, 32]),
  ],
  body(pen) {
    const rib = (top: number, spread: number) => {
      for (const k of [-1, -0.5, 0, 0.5, 1]) pen.mark(curve([24 + k * 4, 34], [24 + k * spread * 0.7, (34 + top) / 2], [24 + k * spread, top + Math.abs(k) * 7], 0.7), 'main', 'dark')
    }
    if (pen.stage === 1) {
      pen.part(both(ellipse(24, 30, 15, 13), above(30)), 'main')
      pen.part(ellipse(24, 35, 10.5, 8), 'belly')
      pen.part(both(ellipse(24, 37, 16, 9), below(39)), 'main')
      return
    }
    if (pen.stage === 2) {
      pen.part(fan(24, 38, 19, 24, 10), 'main')
      rib(9, 15)
      pen.part(both(ellipse(24, 36, 17, 10), below(36)), 'main')
      pen.part(union(curve([24, 38], [24, 32], [24, 24], 6, 4)), 'belly')
      pen.pair(curve([20, 29], [13, 30], [12, 24], 2.2, 2), 'belly')
      pen.part(ellipse(24, 21, 9.5, 8.5), 'belly')
      pen.part(ellipse(24, 38, 4, 3.6), 'glow')
      return
    }
    // A shell lord: a tall pointed fan, two side shells for wings and a pearl held overhead.
    pen.part(fan(24, 34, 20, 24, 8, 1.3), 'accent')
    pen.part(fan(24, 36, 17, 21, 10), 'main')
    rib(10, 13)
    pen.pair(fan(9, 42, 8, 11, 6, 1.3), 'main')
    pen.part(both(ellipse(24, 38, 20, 9), below(37)), 'main')
    pen.mark(curve([7, 40], [24, 47], [41, 40], 0.8), 'main', 'light')
    pen.part(polygon([17, 28], [31, 28], [36, 42], [12, 42]), 'belly')
    pen.pair(curve([19, 30], [9, 27], [9, 20], 2.4, 2), 'belly')
    pen.pair(ellipse(9, 18, 3.4, 3.4), 'glow')
    pen.part(polygon([15, 17], [13, 6], [19, 12], [24, 2], [29, 12], [35, 6], [33, 17]), 'hard')
    pen.part(ellipse(24, 21, 9, 8.5), 'belly')
    pen.part(ellipse(24, 38, 5, 4.4), 'glow')
  },
  face: (pen, a) => plainFace(pen, a),
}

export const jelly: Template = {
  anchors: [
    anchors([24, 29], 11.5, 10, [34, 34], [24, 31]),
    anchors([24, 16], 10, 11, [33, 24], [24, 20]),
    anchors([24, 19], 12, 10, [36, 28], [24, 22]),
  ],
  floats: true,
  body(pen) {
    const tentacle = (x: number, from: number, to: number, sway: number, i: number, r = 2.2) =>
      pen.part(curve([x, from], [x + sway, (from + to) / 2], [x - sway * 0.4, to], r, 1), i % 2 ? 'accent' : 'main')
    const glint = (x: number, y: number) => pen.mark(ellipse(x, y, 3.4, 2.2, -0.6), 'main', 'light')
    if (pen.stage === 1) {
      for (const [i, x] of [17, 24, 31].entries()) pen.part(ellipse(x, 38, 3, 4), i === 1 ? 'accent' : 'main')
      pen.part(both(ellipse(24, 33, 13.5, 16), above(36)))
      glint(18, 22)
      return
    }
    if (pen.stage === 2) {
      for (const [i, x] of [16, 21, 27, 32].entries()) tentacle(x, 25, i % 3 ? 45 : 40, i % 2 ? 5 : -5, i)
      pen.pair(polygon([15, 17], [3, 22], [8, 24], [5, 30], [16, 27]), 'accent')
      pen.part(union(both(ellipse(24, 20, 12, 18), above(27)), ellipse(16, 26, 4, 3), ellipse(24, 27, 4, 3), ellipse(32, 26, 4, 3)))
      glint(19, 8)
      return
    }
    // A queen: tiara, trailing veils and a wide flounced bell.
    pen.pair(curve([10, 22], [0, 30], [6, 46], 3.6, 1), 'belly')
    for (const [i, x] of [13, 18, 24, 30, 35].entries()) tentacle(x, 28, i % 2 ? 46 : 41, i % 2 ? 5 : -5, i, 2.4)
    pen.part(polygon([11, 15], [9, 3], [17, 9], [20, 2], [24, 8], [28, 2], [31, 9], [39, 3], [37, 15]), 'accent')
    const flounce = union(...[7, 13, 19, 24, 29, 35, 41].map((x) => ellipse(x, 28, 4.4, 3.6)))
    pen.part(union(both(ellipse(24, 27, 20, 19), above(28)), flounce))
    pen.part(union(...[13, 24, 35].map((x) => ellipse(x, 30, 4.5, 2.4))), 'belly')
    for (const x of [13, 24, 35]) pen.mark(ellipse(x, 11 + Math.abs(x - 24) / 3, 1.8, 1.8), 'glow')
    glint(13, 17)
  },
  face: (pen, a) => plainFace(pen, a, 1),
}

export const blob: Template = {
  anchors: [
    anchors([24, 33], 13, 11, [34, 39], [24, 36], 8),
    anchors([24, 23], 10, 10, [31, 39], [24, 33], 7),
    anchors([24, 23], 10, 10, [31, 39], [24, 33], 7),
  ],
  body(pen) {
    if (pen.stage === 1) {
      pen.pair(ellipse(17, 43.5, 5, 2.6))
      pen.part(union(ellipse(24, 34, 13, 10.5), ellipse(24, 39, 15, 6)))
      pen.front(ellipse(24, 40, 8, 3.6))
      pen.pair(ellipse(11, 37, 2.8, 3.4, 0.6))
      return
    }
    // Stretched into a tall drop with reaching arms.
    pen.pair(ellipse(15, 43.5, 6, 2.4))
    pen.pair(curve([16, 30], [5, 30], [6, 21], 3.4, 2.4))
    pen.part(union(ellipse(24, 34, 11, 11), polygon([14, 30], [20, 13], [29, 2], [28, 13], [34, 30])))
    pen.front(ellipse(24, 36, 6.5, 7))
    pen.part(curve([9, 43], [24, 49], [40, 40], 2.4, 1.2), 'accent')
  },
  face(pen, a) {
    pen.eyes(a.head[1], a.rx * 0.55)
    pen.mouth(a.head[1] + 7)
    pen.blush(a.head[1] + 6, a.rx * 0.8)
  },
}

export const fish: Template = {
  anchors: [
    anchors([24, 29], 11.5, 11, [32, 35], [24, 32]),
    anchors([24, 23], 11, 12, [30, 35], [24, 28]),
    anchors([24, 15], 9.5, 9, [32, 36], [24, 30]),
  ],
  floats: true,
  body(pen) {
    const scales = (spots: ReadonlyArray<readonly [number, number]>) => {
      if (pen.back) for (const [x, y] of spots) pen.mark(curve([x - 3, y], [x, y + 3], [x + 3, y], 0.6), 'main', 'dark')
    }
    if (pen.stage === 1) {
      pen.part(polygon([20, 21], [25, 13], [30, 21]), 'accent')
      pen.pair(ellipse(11, 32, 4.5, 3, 0.4), 'accent')
      pen.part(polygon([20, 38], [17, 45], [24, 41], [31, 45], [28, 38]), 'accent')
      pen.part(ellipse(24, 30, 12.5, 11.5))
      pen.front(ellipse(24, 36, 8, 5))
      scales([[20, 27], [28, 27], [24, 33]])
      return
    }
    if (pen.stage === 2) {
      pen.part(polygon([16, 15], [20, 1], [25, 8], [34, 3], [31, 17]), 'accent')
      pen.pair(polygon([15, 24], [1, 10], [5, 22], [1, 26], [6, 29], [3, 37], [16, 31]), 'accent')
      pen.part(polygon([19, 34], [11, 46], [24, 41], [37, 46], [29, 34]), 'accent')
      pen.part(union(ellipse(24, 24, 11, 13), polygon([15, 29], [33, 29], [27, 40], [21, 40])))
      pen.front(ellipse(24, 32, 7, 7))
      for (const dy of [0, 3.5]) pen.pair(curve([15, 25 + dy], [17, 27 + dy], [15.5, 29 + dy], 0.6), 'main', true)
      scales([[20, 20], [28, 20], [24, 26], [20, 32], [28, 32]])
      return
    }
    // Grown into a drake: a rearing neck, a coiled tail, horns, whiskers and fin wings.
    const wing = polygon([19, 24], [8, 8], [1, 5], [3, 15], [1, 19], [6, 22], [3, 29], [10, 29], [11, 35], [20, 32])
    if (!pen.back) pen.pair(wing, 'accent')
    pen.part(curve([22, 36], [44, 34], [41, 22], 5, 2))
    pen.part(polygon([41, 24], [47, 14], [40, 17], [36, 13], [38, 23]), 'accent')
    pen.part(union(ellipse(23, 39, 15, 6), curve([22, 38], [19, 28], [24, 17], 7, 6)))
    pen.front(curve([22, 39], [20, 28], [24, 22], 4))
    for (const y of [29, 33, 37]) pen.mark(curve([18, y], [22, y + 1], [26, y], 0.5), 'belly', 'dark')
    pen.pair(curve([19, 9], [13, 8], [12, 1], 2.2, 0.6), 'hard')
    pen.part(polygon([20, 9], [24, 1], [28, 9]), 'accent')
    pen.part(union(ellipse(24, 14, 10, 8.5), ellipse(24, 19, 8, 5)))
    pen.pair(curve([17, 19], [9, 19], [9, 27], 1.2, 0.7), 'glow', true)
    if (pen.back) pen.pair(wing, 'accent')
    scales([[20, 27], [25, 32], [20, 37]])
  },
  face(pen, a) {
    const [, y] = a.head
    pen.eyes(y - 1, byStage(pen.stage, 6.5, 6, 5.5))
    pen.front(ellipse(24, y + byStage(pen.stage, 7, 7, 5), 4, 2.6), 'belly')
    pen.mouth(y + byStage(pen.stage, 7, 7, 5), 4)
    if (pen.stage < 3) pen.blush(y + 4, 9)
  },
}

export const frog: Template = {
  anchors: [
    anchors([24, 31], 11.5, 10, [32, 39], [24, 36], 7),
    anchors([24, 20], 11, 8, [30, 34], [24, 31], 9),
    anchors([24, 22], 15, 9, [38, 38], [24, 34], 13),
  ],
  body(pen) {
    const bulge = (dx: number, y: number, r: number) => pen.pair(ellipse(24 - dx, y, r, r))
    const spots = (list: ReadonlyArray<readonly [number, number]>) => {
      if (pen.back) for (const [x, y] of list) pen.mark(ellipse(x, y, 2.6, 2), 'main', 'dark')
    }
    if (pen.stage === 1) {
      // A froglet that still has its tadpole tail.
      pen.part(curve([30, 39], [45, 43], [41, 27], 4, 1.2))
      pen.pair(ellipse(17, 43.5, 4.4, 2.2))
      pen.part(ellipse(24, 33, 12, 10.5))
      bulge(6.5, 24, 5.5)
      pen.front(ellipse(24, 39, 7, 4.5))
      spots([[21, 30], [28, 36]])
      return
    }
    if (pen.stage === 2) {
      // Long hind legs folded with the knees high.
      pen.pair(curve([19, 36], [3, 20], [5, 34], 4.6, 3.6))
      pen.pair(curve([5, 33], [6, 40], [12, 43], 3, 2.4))
      pen.pair(ellipse(10, 43.8, 7, 2))
      pen.part(union(ellipse(24, 31, 9, 10), ellipse(24, 22, 12, 8)))
      bulge(8, 13, 5.8)
      pen.front(ellipse(24, 33, 6, 8))
      pen.pair(curve([18, 30], [16, 37], [19, 43], 2.6, 2))
      pen.pair(ellipse(19, 43.8, 3.6, 1.8))
      for (const [x, y] of [[24, 15], [20, 17], [28, 17]] as const) pen.mark(ellipse(x, y, 1.6, 1.4), 'accent')
      spots([[20, 27], [28, 31], [24, 37]])
      return
    }
    // A toad king, far wider than tall, with a crown and a swollen throat.
    pen.pair(ellipse(7, 36, 7, 8, 0.5))
    pen.pair(ellipse(7, 43.5, 7, 2.4))
    pen.part(union(ellipse(24, 33, 19, 11), ellipse(24, 23, 17, 9)))
    pen.pair(ellipse(9, 26, 4, 3.2), 'accent')
    pen.part(ellipse(24, 37, 12, 8), 'belly')
    pen.pair(curve([12, 34], [11, 40], [14, 43], 3.4, 2.8))
    pen.pair(ellipse(14, 43.8, 5, 2))
    bulge(11, 16, 6)
    pen.part(polygon([17, 17], [15, 5], [20, 10], [24, 3], [28, 10], [33, 5], [31, 17]), 'hard')
    pen.mark(ellipse(24, 13, 2, 2), 'accent')
    spots([[14, 27], [34, 30], [24, 36], [18, 38]])
  },
  face(pen, a) {
    const y = a.head[1]
    const eye = byStage(pen.stage, 25, 14, 17)
    pen.eyes(eye, byStage(pen.stage, 6.5, 8, 11))
    if (pen.back) return
    pen.mark(curve([24 - a.rx + 2, y + 1], [24, y + 7], [24 + a.rx - 2, y + 1], 0.7), 'main', 'line')
    pen.blush(y + 2, a.rx - 2)
  },
}

export const turtle: Template = {
  anchors: [
    anchors([24, 30], 11, 9.5, [34, 41], [24, 37], 8),
    anchors([24, 17], 8.5, 8, [37, 38], [24, 32], 9),
    anchors([24, 31], 9.5, 8, [40, 39], [24, 25], 14),
  ],
  body(pen, form) {
    const rock = form.parts.includes('rock')
    const plates = (list: ReadonlyArray<readonly [number, number, number]>) => {
      for (const [x, y, r] of list) pen.mark(minus(ellipse(x, y, r, r), ellipse(x, y, r - 1.4, r - 1.4)), 'hard', 'dark')
    }
    const bloom = (x: number, y: number) => {
      pen.part(ellipse(x, y, 2.8, 2.8), 'accent')
      pen.mark(ellipse(x, y, 1, 1), 'glow')
    }
    if (pen.stage === 1) {
      pen.part(both(ellipse(24, 34, 16, 17), above(40)), 'hard')
      plates([[14, 27, 3.6], [34, 27, 3.6]])
      pen.part(ellipse(24, 40, 16, 3), 'belly')
      if (!pen.back) {
        pen.pair(ellipse(16, 43.5, 4.6, 2.6))
        pen.part(ellipse(24, 30, 11.5, 10))
      } else pen.pair(ellipse(15, 43.5, 4.6, 2.6))
      if (!rock) pen.part(ellipse(24, 17, 4.5, 2.6, 0.3), 'main')
      return
    }
    if (pen.stage === 2) {
      // Longer legs, a raised neck and a wide shell with a toothed rim.
      pen.pair(curve([15, 35], [8, 37], [9, 43], 4, 3.4))
      // From behind, the raised head shows beyond the shell.
      if (pen.back) {
        pen.part(curve([24, 30], [24, 24], [24, 18], 5, 4.5))
        pen.part(ellipse(24, 16, 9, 8))
      }
      pen.part(polygon([3, 37], [5, 27], [11, 30], [11, 21], [18, 25], [24, 18], [30, 25], [37, 21], [37, 30], [43, 27], [45, 37]), 'hard')
      plates([[12, 31, 4.2], [36, 31, 4.2]])
      pen.part(ellipse(24, 37, 21, 3), 'belly')
      pen.pair(ellipse(9, 43.5, 4.8, 2.4))
      if (!rock) {
        pen.part(ellipse(12, 22, 5, 4), 'main')
        pen.part(ellipse(36, 22, 5, 4), 'main')
        bloom(36, 19)
      }
      if (!pen.back) {
        pen.part(curve([24, 37], [24, 28], [24, 20], 6, 5))
        pen.front(curve([24, 37], [24, 29], [24, 23], 3))
        pen.pair(ellipse(17, 43.5, 4, 2.4))
        pen.part(ellipse(24, 16, 9.5, 8.5))
      }
      return
    }
    // A walking island: pillar legs, a mountain of a shell and the head carried low.
    pen.pair(curve([10, 33], [5, 36], [6, 43], 5.5, 5))
    pen.part(both(ellipse(24, 34, 21, 21), above(40)), 'hard')
    if (rock) {
      pen.part(polygon([6, 24], [8, 5], [18, 17]), 'accent')
      pen.part(polygon([30, 17], [40, 5], [42, 24]), 'accent')
      pen.part(polygon([13, 18], [24, 0], [35, 18]), 'hard')
      pen.mark(polygon([20, 6], [24, 0], [28, 6], [25, 5], [23, 8]), 'belly')
      plates([[12, 31, 4], [36, 31, 4]])
    } else {
      pen.part(curve([24, 24], [22, 16], [24, 10], 3.4, 2.6), 'hard')
      for (const [x, y, r] of [[13, 15, 8], [35, 15, 8], [24, 8, 9.5]] as const) pen.part(ellipse(x, y, r, r * 0.82), 'main')
      for (const [x, y] of [[9, 14], [37, 11], [22, 4], [29, 17]] as const) bloom(x, y)
    }
    pen.part(ellipse(24, 39, 22, 3.2), 'belly')
    pen.pair(ellipse(6, 43.5, 6, 2.4))
    if (!pen.back) {
      pen.part(ellipse(24, 40, 9, 5), 'belly')
      pen.pair(ellipse(16, 43.5, 4.4, 2.4))
      pen.part(ellipse(24, 31, 10.5, 9))
      pen.part(polygon([13, 28], [15, 22], [24, 25], [33, 22], [35, 28], [24, 26]), 'hard')
    }
  },
  face(pen, a) {
    const y = a.head[1]
    pen.eyes(y - 1, a.rx * 0.52)
    pen.mouth(y + 5)
    if (pen.stage < 3) pen.blush(y + 4, a.rx * 0.75)
  },
}

export const snail: Template = {
  anchors: [
    anchors([17, 33], 9.5, 9, [34, 41], [31, 33]),
    anchors([16, 27], 9, 8.5, [36, 42], [31, 27]),
    anchors([17, 31], 11, 9.5, [38, 42], [31, 24]),
  ],
  body(pen) {
    const s = pen.stage
    const [sx, sy, r] = pen.back ? byStage(s, [24, 31, 11], [24, 25, 13], [24, 24, 13]) : byStage(s, [31, 34, 10], [31, 28, 12], [29, 24, 12])
    const hx = byStage(s, 17, 16, 17)
    const stalk = byStage(s, [23, 6], [12, 7], [16, 9])
    const [top, reach] = stalk as [number, number]
    pen.part(ellipse(24, 41.5, byStage(s, 15, 19, 22), byStage(s, 3.6, 4.2, 4.6)))
    if (!pen.back) {
      pen.part(curve([hx - 2, 28], [hx - reach, top + 4], [hx - reach, top], 1.4), 'main')
      pen.part(curve([hx + 3, 28], [hx + reach, top + 4], [hx + reach, top - 2], 1.4), 'main')
    }
    if (s === 3) {
      for (let i = 0; i < 7; i++) {
        const angle = Math.PI * (0.85 + i * 0.22)
        const tip: Point = [sx + Math.cos(angle) * (r + 10), sy + Math.sin(angle) * (r + 10)]
        const side = (d: number): Point => [sx + Math.cos(angle + d) * (r - 2), sy + Math.sin(angle + d) * (r - 2)]
        pen.part(polygon(side(-0.3), tip, side(0.3)), i % 2 ? 'glow' : 'accent')
      }
    }
    if (s === 2) {
      pen.part(polygon([sx - 7, sy - 8], [sx + 8, sy - 20], [sx + 10, sy - 4]), 'hard')
      pen.mark(curve([sx - 1, sy - 12], [sx + 4, sy - 11], [sx + 9, sy - 13], 0.7), 'glow')
    }
    pen.part(ellipse(sx, sy, r, r), 'hard')
    for (const [k, tone] of [[0.72, 'glow'], [0.46, 'hard'], [0.22, 'glow']] as const) pen.part(ellipse(sx + (1 - k) * 2, sy + (1 - k) * 2, r * k, r * k), tone)
    if (pen.back) return
    const [, hy] = byStage(s, [17, 33], [16, 27], [17, 31])
    pen.part(union(ellipse(hx, hy! + 1, byStage(s, 9.5, 9, 11), byStage(s, 9, 9, 10)), curve([hx, hy!], [hx, 36], [hx + 3, 41], 5, 5)))
    pen.part(ellipse(hx, 43, 7, 2), 'belly')
    pen.part(ellipse(hx - reach, top, 2.8, 2.8), 'glow')
    pen.part(ellipse(hx + reach, top - 2, 2.8, 2.8), 'glow')
  },
  face(pen, a) {
    if (pen.back) return
    // The head sits left of the shell.
    const [x, y] = a.head
    pen.faceAt(x, () => {
      pen.eyes(y, byStage(pen.stage, 4.6, 4.4, 5.4))
      pen.mouth(y + 6)
      pen.blush(y + 5, a.rx * 0.75)
    })
  },
}
