import { above, both, curve, ellipse, polygon, union } from '../raster.ts'
import { flame } from '../parts.ts'
import { anchors, byStage, plainFace, type Template } from './kit.ts'

export const serpent: Template = {
  anchors: [
    anchors([23, 27], 11.5, 10, [34, 42], [24, 39]),
    anchors([19, 13], 9.5, 8.5, [36, 42], [26, 36]),
    anchors([24, 14], 9, 8, [40, 40], [24, 34]),
  ],
  body(pen) {
    const tongue = (y: number) => {
      if (!pen.back) pen.part(curve([24, y], [24, y + 3], [22, y + 5], 0.8), 'accent', true)
    }
    if (pen.stage === 1) {
      pen.part(ellipse(24, 40, 13.5, 5.5))
      pen.front(ellipse(24, 43, 10, 2))
      pen.part(curve([34, 39], [42, 37], [39, 31], 2.6, 1))
      pen.part(ellipse(23, 28, 12, 10.5))
      tongue(35)
      return
    }
    if (pen.stage === 2) {
      pen.part(ellipse(25, 41, 18, 4.6))
      pen.front(ellipse(25, 43.5, 14, 1.8))
      pen.part(ellipse(26, 35, 12, 4.6))
      pen.part(curve([27, 34], [42, 24], [21, 15], 5, 4.6))
      pen.front(curve([26, 33], [37, 25], [23, 18], 2.4))
      pen.part(curve([40, 40], [48, 36], [44, 27], 2.4, 0.8))
      for (const [x, y] of [[12, 41], [37, 41], [31, 25]] as const) pen.mark(ellipse(x, y, 2, 1.8), 'accent')
      pen.part(ellipse(19, 13, 10, 8.5))
      tongue(20)
      return
    }
    // Rearing with a broad hood over three coils.
    const hood = polygon([15, 6], [4, 10], [1, 20], [7, 29], [19, 34], [29, 34], [41, 29], [47, 20], [44, 10], [33, 6])
    pen.part(ellipse(24, 41.5, 22, 4.4))
    pen.part(ellipse(24, 36.5, 17, 4.6))
    pen.part(curve([40, 38], [49, 32], [43, 24], 2.6, 0.8))
    pen.part(hood)
    pen.pair(polygon([5, 17], [13, 15], [11, 25]), 'accent')
    pen.pair(ellipse(9, 19, 1.8, 1.8), 'glow')
    pen.part(curve([24, 37], [24, 28], [24, 18], 6, 5))
    pen.front(curve([24, 38], [24, 29], [24, 21], 3.6))
    for (const y of [26, 30, 34]) pen.mark(curve([19, y], [24, y + 1], [29, y], 0.5), 'belly', 'dark')
    for (const x of [10, 38]) pen.mark(ellipse(x, 42, 2.2, 1.8), 'accent')
    pen.part(ellipse(24, 14, 9.5, 8.5))
    tongue(20)
  },
  face(pen, a) {
    const [x, y] = a.head
    pen.faceAt(x, () => {
      pen.eyes(y - 1, a.rx * 0.5)
      pen.mouth(y + 5)
    })
  },
}

export const grub: Template = {
  anchors: [
    anchors([24, 30], 12, 11, [34, 40], [30, 38]),
    anchors([24, 30], 12, 11, [34, 40], [30, 38]),
    anchors([24, 30], 12, 11, [34, 40], [30, 38]),
  ],
  body(pen) {
    pen.pair(ellipse(10, 39, 5.5, 5.5))
    pen.part(ellipse(24, 38, 13, 7))
    for (const x of [15, 24, 33]) pen.part(ellipse(x, 43.5, 3, 2), 'accent')
    pen.part(ellipse(24, 30, 12, 11))
    pen.pair(curve([19, 21], [16, 12], [11, 13], 1), 'accent', true)
    pen.pair(ellipse(11, 13, 2.6, 2.6), 'glow')
    if (pen.back) for (const y of [27, 33, 39]) pen.mark(curve([14, y], [24, y + 4], [34, y], 1), 'main', 'dark')
  },
  face(pen) {
    pen.eyes(29, 6)
    pen.mouth(35.5)
    pen.blush(34, 9)
  },
}

export const cocoon: Template = {
  anchors: [
    anchors([24, 23], 11, 17, [34, 40], [24, 34]),
    anchors([24, 23], 11, 17, [34, 40], [24, 34]),
    anchors([24, 23], 11, 17, [34, 40], [24, 34]),
  ],
  body(pen) {
    pen.pair(polygon([13, 26], [3, 18], [8, 30], [2, 38], [14, 36]), 'accent')
    pen.part(polygon([24, 3], [30, 12], [36, 24], [36, 33], [30, 42], [24, 45], [18, 42], [12, 33], [12, 24], [18, 12]))
    pen.part(union(curve([13, 30], [24, 38], [36, 29], 2.6), curve([14, 37], [24, 44], [33, 39], 2)), 'belly')
    pen.mark(curve([17, 14], [25, 16], [31, 12], 1), 'main', 'dark')
    if (!pen.back) pen.part(ellipse(24, 23, 9.5, 7), 'accent')
  },
  face(pen) {
    pen.eyes(23, 5)
    pen.mouth(28)
  },
}

export const moth: Template = {
  anchors: [
    anchors([24, 22], 9, 8.5, [28, 40], [24, 33]),
    anchors([24, 22], 9, 8.5, [28, 40], [24, 33]),
    anchors([24, 18], 9, 8.5, [28, 36], [24, 29]),
  ],
  floats: true,
  body(pen, form) {
    const petals = form.parts.includes('petals')
    const big = pen.stage === 3
    if (big) {
      // Full wingspan with trailing streamers and a crown.
      const upper = petals
        ? union(ellipse(11, 13, 12, 9, 0.6), ellipse(6, 23, 6, 6))
        : polygon([21, 24], [1, 1], [5, 10], [1, 14], [5, 18], [1, 25], [12, 28], [21, 29])
      const lower = petals ? union(ellipse(11, 34, 10, 7, -0.5), ellipse(10, 41, 4, 4)) : polygon([21, 29], [6, 31], [2, 40], [9, 39], [8, 47], [16, 40], [21, 36])
      pen.pair(curve([19, 36], [15, 42], [8, 46], 1.6, 0.8), 'accent')
      pen.pair(lower, petals ? 'belly' : 'main')
      pen.pair(upper, petals ? 'accent' : 'main')
      pen.pair(ellipse(10, 14, 4.2, 4.2), petals ? 'belly' : 'accent')
      pen.pair(ellipse(10, 14, 1.8, 1.8), 'glow', true)
      pen.pair(ellipse(11, 35, 2.6, 2.6), petals ? 'glow' : 'accent')
    } else {
      const upper = petals ? ellipse(13, 26, 9, 7, 0.5) : polygon([21, 29], [6, 17], [5, 28], [12, 34], [21, 33])
      pen.pair(petals ? ellipse(15, 37, 6, 4.5, -0.4) : polygon([21, 33], [11, 36], [13, 42], [21, 37]), petals ? 'belly' : 'main')
      pen.pair(upper, petals ? 'accent' : 'main')
      pen.pair(ellipse(11, 26, 2.6, 2.6), petals ? 'belly' : 'accent')
    }
    const lift = big ? 4 : 0
    pen.part(curve([24, 30 - lift], [24, 37 - lift], [24, big ? 41 : 42], 6, big ? 3 : 4.5), 'hard')
    for (const y of [33, 37]) pen.mark(curve([18, y - lift], [24, y + 2 - lift], [30, y - lift], 0.9), 'belly')
    const hy = big ? 18 : 22
    pen.pair(curve([21, hy - 7], [17, hy - 16], [big ? 14 : 16, hy - (big ? 12 : 11)], 0.9), 'hard', true)
    pen.pair(ellipse(big ? 14 : 16, hy - (big ? 12 : 11), 2, 2), 'accent')
    if (big) pen.part(polygon([17, hy - 6], [16, hy - 13], [21, hy - 9], [24, hy - 16], [27, hy - 9], [32, hy - 13], [31, hy - 6]), 'glow')
    pen.part(ellipse(24, hy, 9.5, 8.5))
    pen.part(union(ellipse(20, hy + 8, 4, 3), ellipse(28, hy + 8, 4, 3), ellipse(24, hy + 9, 4, 3)), 'belly')
  },
  face(pen, a) {
    pen.eyes(a.head[1], 4.8)
    pen.mouth(a.head[1] + 5, 4)
  },
}

export const mushroom: Template = {
  anchors: [
    anchors([24, 35], 12, 10, [31, 40], [24, 39], 6),
    anchors([24, 28], 9, 8, [31, 40], [24, 35], 7),
    anchors([24, 28], 10, 9, [36, 40], [24, 36], 10),
  ],
  body(pen) {
    const dots = (list: ReadonlyArray<readonly [number, number, number]>) => {
      for (const [x, y, r] of list) pen.mark(ellipse(x, y, r, r * 0.8), 'accent')
    }
    if (pen.stage === 1) {
      pen.pair(ellipse(18, 44, 4.4, 2.4), 'hard')
      pen.part(union(ellipse(24, 36, 10, 9), ellipse(24, 40, 9, 5)), 'belly')
      pen.part(both(ellipse(24, 27, 14, 14), above(29)))
      dots([[17, 22, 3], [30, 19, 2.6], [24, 16, 1.8]])
      return
    }
    if (pen.stage === 2) {
      // A guard: tall, legged, with a pointed helmet and raised arms.
      pen.pair(curve([21, 35], [18, 39], [17, 43], 3, 2.6), 'belly')
      pen.pair(ellipse(16, 44, 4.6, 2.2), 'hard')
      pen.part(union(ellipse(24, 30, 9, 10), ellipse(24, 34, 8, 6)), 'belly')
      pen.pair(curve([17, 30], [8, 32], [8, 24], 2.6, 2.4), 'belly')
      pen.part(polygon([3, 23], [12, 13], [24, 1], [36, 13], [45, 23], [24, 20]))
      dots([[14, 17, 2.8], [31, 12, 2.6], [23, 8, 2], [37, 20, 2]])
      return
    }
    // An elder: a canopy of a cap with a ragged fringe, a long beard and sprouts at its feet.
    pen.part(curve([35, 34], [44, 30], [43, 20], 1.4), 'hard')
    pen.part(union(ellipse(24, 33, 12, 11), ellipse(24, 40, 14, 5)), 'belly')
    const top = both(ellipse(24, 20, 23, 19), above(19))
    const fringe = union(...[4, 12, 36, 44].map((x) => polygon([x - 4, 18], [x, x < 8 || x > 40 ? 31 : 26], [x + 4, 18])))
    pen.part(union(top, fringe, ellipse(24, 19, 22, 3.6)))
    dots([[12, 13, 4], [34, 9, 3.6], [23, 5, 3], [41, 17, 2.4], [5, 18, 2.4]])
    pen.part(polygon([15, 32], [33, 32], [32, 37], [28, 36], [27, 43], [24, 39], [21, 43], [20, 36], [16, 37]), 'hard')
    for (const [x, y, r] of [[7, 39, 5.5], [41, 40, 5]] as const) {
      pen.part(ellipse(x, y + 3, r * 0.45, r * 0.6), 'belly')
      pen.part(both(ellipse(x, y, r, r), above(y)), 'accent')
    }
  },
  face(pen, a) {
    const y = a.head[1]
    pen.eyes(y, a.rx * 0.48)
    pen.mouth(y + byStage(pen.stage, 6, 6, 5))
    if (pen.stage < 3) pen.blush(y + 4, 8)
  },
}

export const cactus: Template = {
  anchors: [
    anchors([24, 32], 12, 11, [31, 40], [24, 36], 6),
    anchors([24, 17], 9, 10, [29, 36], [24, 28], 6),
    anchors([24, 20], 10, 11, [31, 40], [24, 32], 9),
  ],
  body(pen) {
    const bloom = (x: number, y: number, r: number) => {
      for (let i = 0; i < 5; i++) pen.part(ellipse(x + Math.cos(i * 1.257 - 1.57) * r * 0.75, y + Math.sin(i * 1.257 - 1.57) * r * 0.75, r * 0.6, r * 0.6), 'accent')
      pen.mark(ellipse(x, y, r * 0.45, r * 0.45), 'glow')
    }
    const spines = (list: ReadonlyArray<readonly [number, number]>) => {
      for (const [x, y] of list) pen.mark(ellipse(x, y, 0.8, 0.8), 'belly', 'light')
    }
    const rib = (top: number) => {
      for (const x of [19, 29]) pen.mark(curve([x, top], [x + (x - 24) * 0.5, (top + 44) / 2], [x, 44], 0.5), 'main', 'dark')
      if (pen.back) pen.mark(curve([24, top], [24, (top + 44) / 2], [24, 44], 0.5), 'main', 'dark')
    }
    if (pen.stage === 1) {
      pen.pair(ellipse(18, 44, 4.4, 2.4))
      pen.part(ellipse(24, 33, 13, 12))
      rib(23)
      spines([[14, 30], [34, 31], [24, 42], [18, 24]])
      bloom(24, 20, 4.5)
      return
    }
    if (pen.stage === 2) {
      // A boxer: a slim trunk, legs, and two big fists held out.
      pen.pair(curve([20, 34], [16, 38], [15, 43], 3.6, 3))
      pen.pair(ellipse(14, 44, 5, 2.4))
      pen.pair(curve([17, 27], [10, 30], [8, 23], 3, 3))
      pen.part(curve([24, 14], [24, 24], [24, 33], 9, 8))
      rib(9)
      pen.pair(ellipse(7, 19, 6.5, 6.5))
      for (const x of [7, 41]) pen.mark(curve([x - 3, 16], [x, 19], [x + 3, 16], 0.5), 'main', 'dark')
      spines([[17, 12], [31, 13], [24, 34], [5, 21], [43, 21]])
      bloom(24, 6, 4)
      return
    }
    // An emperor: a towering trunk with two tiers of arms and a crown of flowers.
    pen.pair(ellipse(15, 43.5, 6.5, 3))
    pen.pair(curve([17, 26], [3, 26], [5, 10], 4.2, 3.6))
    pen.pair(curve([17, 38], [7, 40], [6, 31], 3.4, 3))
    pen.part(curve([24, 16], [24, 28], [24, 39], 10.5, 12))
    rib(8)
    spines([[16, 15], [32, 16], [15, 36], [33, 35], [24, 41], [5, 18], [43, 18], [8, 36], [40, 36]])
    bloom(24, 6, 5)
    bloom(14, 9, 3.6)
    bloom(34, 9, 3.6)
    bloom(5, 8, 3)
    bloom(43, 8, 3)
    pen.part(polygon([12, 31], [18, 34], [24, 32], [30, 34], [36, 31], [34, 39], [24, 37], [14, 39]), 'accent')
  },
  face(pen, a) {
    plainFace(pen, a)
  },
}

export const lantern: Template = {
  anchors: [
    anchors([24, 32], 11, 11, [32, 40], [24, 36]),
    anchors([24, 19], 10, 11, [30, 38], [24, 28]),
    anchors([24, 25], 11, 12, [34, 38], [24, 30]),
  ],
  floats: true,
  body(pen) {
    const ribs = (x0: number, top: number, bottom: number) => {
      for (const side of [-1, 1]) pen.mark(curve([24 + side * x0 * 0.5, top], [24 + side * x0 * 1.5, (top + bottom) / 2], [24 + side * x0 * 0.5, bottom], 0.6), 'belly', 'dark')
    }
    const hanging = (x: number, y: number) => {
      pen.part(curve([x, y - 8], [x, y - 6], [x, y - 3], 0.7), 'hard', true)
      pen.part(ellipse(x, y + 1, 4.4, 5), 'accent')
      pen.part(union(ellipse(x, y - 3.5, 3, 1.4), ellipse(x, y + 5.5, 3, 1.4)), 'hard')
      pen.mark(ellipse(x, y + 1, 1.8, 2.4), 'glow')
    }
    if (pen.stage === 1) {
      pen.part(ellipse(24, 34, 12, 11), 'belly')
      ribs(9, 25, 43)
      pen.part(union(ellipse(24, 23.5, 7.5, 3), ellipse(24, 44, 6, 2.2)), 'main')
      flame(pen, 24, 18, 3)
      return
    }
    if (pen.stage === 2) {
      // A child: the lantern is its head, over a small robed body carrying a lamp.
      pen.pair(ellipse(19, 44, 3.6, 2), 'hard')
      pen.part(polygon([19, 29], [29, 29], [35, 43], [13, 43]), 'main')
      pen.front(polygon([22, 31], [26, 31], [28, 42], [20, 42]), 'accent')
      pen.pair(curve([19, 32], [11, 33], [9, 37], 2.6, 2.2), 'main')
      pen.part(ellipse(24, 19, 11, 11.5), 'belly')
      ribs(8, 10, 29)
      pen.part(union(ellipse(24, 9, 8, 3), ellipse(24, 30, 7, 2.4)), 'main')
      hanging(8, 39)
      flame(pen, 24, 4, 2.8)
      return
    }
    // A palace: a wide pagoda roof with lanterns hanging from the eaves.
    pen.part(polygon([14, 33], [34, 33], [44, 45], [31, 43], [24, 47], [17, 43], [4, 45]), 'main')
    pen.part(ellipse(24, 27, 13, 13), 'belly')
    ribs(10, 15, 39)
    pen.part(ellipse(24, 40, 9, 3), 'hard')
    pen.part(polygon([0, 12], [8, 13], [16, 6], [32, 6], [40, 13], [48, 12], [43, 18], [33, 16], [15, 16], [5, 18]), 'hard')
    pen.part(polygon([13, 8], [19, 3], [29, 3], [35, 8]), 'main')
    flame(pen, 24, 0.5 + 2.5, 2.6)
    hanging(5, 26)
    hanging(43, 26)
    for (const x of [15, 24, 33]) pen.mark(ellipse(x, 11, 1.6, 1.6), 'glow')
  },
  face(pen, a) {
    const y = a.head[1]
    pen.eyes(y - 1, 5.5)
    pen.mouth(y + 6)
    pen.blush(y + 4, 8)
  },
}

