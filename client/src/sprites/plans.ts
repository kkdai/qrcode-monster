import type { Form, Plan } from '@qrm/shared'
import { flame, type Anchors } from './parts.ts'
import type { Pen } from './pen.ts'
import { above, both, curve, ellipse, minus, polygon, union, type Point } from './raster.ts'

export interface Template {
  anchors: Anchors
  body(pen: Pen, form: Form): void
  face(pen: Pen): void
  /** Floating creatures get no feet and a detached shadow. */
  floats?: boolean
}

const anchors = (head: Point, rx: number, ry: number, tail: Point, body: Point): Anchors => ({ head, rx, ry, tail, body })

const quad: Template = {
  anchors: anchors([24, 19], 13, 11, [33, 37], [24, 33]),
  body(pen, form) {
    const wool = form.parts.includes('wool')
    pen.part(ellipse(24, 33, 11, 9))
    pen.pair(union(ellipse(13.5, 38, 5.5, 6.5), ellipse(12, 43, 4.6, 2.6)))
    if (wool) {
      for (const [x, y, r] of [[14, 29, 5], [34, 29, 5], [17, 35, 5.5], [31, 35, 5.5], [24, 37, 6], [13, 22, 4], [35, 22, 4]] as const) {
        pen.part(ellipse(x, y, r, r), 'belly')
      }
    } else pen.front(ellipse(24, 33, 6, 8))
    pen.pair(union(curve([19.5, 33], [19, 38], [19, 42.5], 3), ellipse(18.5, 43, 3.8, 2.6)))
    for (const x of [12, 18.5]) {
      pen.mark(union(ellipse(x, 44, 3.6, 2.2), ellipse(48 - x, 44, 3.6, 2.2)), 'belly')
    }
    pen.part(ellipse(24, 19, 13, 11))
    if (wool) for (const [x, r] of [[19, 4], [24, 4.8], [29, 4]] as const) pen.part(ellipse(x, 9.5, r, r), 'belly')
  },
  face(pen) {
    pen.front(ellipse(24, 26, 7, 4.6))
    pen.eyes(19, 6.5)
    pen.front(ellipse(24, 23, 1.6, 1.1), 'hard')
    pen.mouth(26.5)
    pen.blush(24, 10)
  },
}

const biped: Template = {
  anchors: anchors([24, 17], 12, 11, [31, 36], [24, 32]),
  body(pen) {
    pen.pair(ellipse(17.5, 42, 5.5, 3.6))
    pen.part(ellipse(24, 33, 10, 10))
    pen.front(ellipse(24, 35, 6.2, 7))
    pen.pair(curve([16, 29], [10, 31], [11.5, 37], 3.4, 3))
    pen.part(ellipse(24, 17, 12.5, 11.5))
  },
  face(pen) {
    pen.front(ellipse(24, 23.5, 6.5, 4.4))
    pen.eyes(17, 6)
    pen.front(ellipse(24, 21, 1.5, 1), 'hard')
    pen.mouth(24.5)
    pen.blush(22, 9.5)
  },
}

const bird: Template = {
  anchors: anchors([24, 18], 11, 10, [31, 35], [24, 31]),
  body(pen) {
    const s = pen.stage
    const wing = polygon([17, 25], [9 - s * 2, 21 - s * 4], [7, 27], [1 + (3 - s), 27], [8, 32], [4, 35], [11, 35], [10, 39], [19, 35])
    if (!pen.back) pen.pair(wing, 'accent')
    for (const x of [19, 29]) {
      pen.part(curve([x, 39], [x, 41], [x, 43], 1.3), 'hard', true)
      pen.part(polygon([x - 4, 45], [x, 41.5], [x + 4, 45]), 'hard', true)
    }
    pen.part(ellipse(24, 32, 10.5, 9.5))
    pen.front(ellipse(24, 34, 6.5, 6.5))
    pen.part(ellipse(24, 19, 11.5, 10.5))
    if (pen.back) {
      pen.pair(polygon([20, 26], [11, 25 - s], [9, 33], [13, 32], [13, 37], [17, 35], [20, 39], [22, 30]), 'accent')
    }
  },
  face(pen) {
    pen.eyes(17, 6)
    if (pen.back) return
    pen.part(polygon([20, 21], [28, 21], [24, 28]), 'hard')
    pen.mark(curve([21, 23], [24, 23.6], [27, 23], 0.5), 'hard', 'line')
    pen.blush(22, 9)
  },
}

const serpent: Template = {
  anchors: anchors([22, 15], 11, 9, [36, 41], [24, 38]),
  body(pen) {
    pen.part(ellipse(24, 40, 17, 5.5))
    pen.front(ellipse(24, 42.5, 13, 2.2))
    pen.part(ellipse(23, 35, 12.5, 5))
    pen.front(ellipse(23, 37, 9, 1.8))
    pen.part(curve([28, 34], [37, 27], [24, 19], 5.2, 5))
    pen.front(curve([27, 33], [33, 27], [24, 23], 2.6))
    for (const [x, y] of [[13, 40], [34, 40], [31, 28]] as const) pen.mark(ellipse(x, y, 2, 1.8), 'accent')
    pen.part(ellipse(22, 15, 11.5, 9.5))
  },
  face(pen) {
    pen.eyes(14, 5.5)
    pen.front(ellipse(24, 20, 6, 3))
    pen.mouth(20)
    if (!pen.back) pen.part(curve([24, 23], [24, 26], [22, 28], 0.8), 'accent', true)
  },
}

const turtle: Template = {
  anchors: anchors([24, 26], 10, 9, [36, 39], [24, 28]),
  body(pen, form) {
    const s = pen.stage
    pen.pair(ellipse(9.5, 40, 5.2, 4.8))
    pen.part(both(ellipse(24, 36, 18, 18 + s), above(38)), 'hard')
    for (const [x, y, r] of [[24, 22, 6], [13.5, 29, 4.5], [34.5, 29, 4.5]] as const) {
      pen.mark(minus(ellipse(x, y, r, r), ellipse(x, y, r - 1.4, r - 1.4)), 'hard', 'dark')
    }
    pen.part(ellipse(24, 38, 18.5, 3.4), 'belly')
    if (form.parts.includes('rock') && s > 1) {
      pen.part(polygon([10, 25], [13 - s, 14 - s * 2], [19, 22]), 'accent')
      pen.part(polygon([29, 21], [35 + s, 13 - s * 2], [38, 25]), 'accent')
      if (s === 3) pen.part(polygon([19, 19], [24, 5], [29, 19]), 'accent')
    }
    if (form.parts.includes('garden')) {
      pen.part(ellipse(14, 22, 3 + s, 2.5 + s), 'main')
      pen.part(ellipse(34, 22, 3 + s, 2.5 + s), 'main')
      pen.part(ellipse(24, 17 - s, 4 + s, 3 + s), 'main')
      for (const [x, y] of ([[13, 20], [35, 21], [25, 14 - s]] as Point[]).slice(0, s)) pen.part(ellipse(x, y, 2.4, 2.4), 'accent')
    }
    if (!pen.back) {
      pen.pair(ellipse(16, 42, 4.8, 3.4))
      pen.part(ellipse(24, 39, 8, 5), 'belly')
      pen.part(ellipse(24, 30, 10.5, 9.5))
    } else pen.pair(ellipse(15, 42, 4.8, 3.4))
  },
  face(pen) {
    pen.eyes(29, 5.5)
    pen.mouth(35)
    pen.blush(34, 8)
  },
}

const clam: Template = {
  anchors: anchors([24, 28], 10, 8, [36, 40], [24, 30]),
  body(pen) {
    const fan: Point[] = [[24, 40]]
    for (let i = 0; i <= 10; i++) {
      const angle = Math.PI * (1.02 + (i / 10) * 0.96)
      const r = i % 2 ? 20 : 17.5
      fan.push([24 + Math.cos(angle) * r * 1.02, 30 + Math.sin(angle) * r * 1.15])
    }
    pen.part(polygon(...fan), 'main')
    for (const x of [9, 16, 24, 32, 39]) pen.mark(curve([24, 36], [(24 + x) / 2, 22], [x, x === 24 ? 11 : 17], 0.7), 'main', 'dark')
    if (!pen.back) pen.part(ellipse(24, 31, 11, 9), 'belly')
    pen.part(both(ellipse(24, 35, 18, 11), (_, y) => y >= 36), 'main')
    pen.mark(curve([8, 39], [24, 45], [40, 39], 0.7), 'main', 'light')
    if (!pen.back) {
      pen.part(ellipse(24, 38.5, 3.2 + pen.stage * 0.4, 3.2 + pen.stage * 0.4), 'glow')
      pen.pair(ellipse(14, 36, 3.2, 2.6), 'belly')
    }
  },
  face(pen) {
    pen.eyes(29, 5.5)
    pen.mouth(34)
    pen.blush(33, 8.5)
  },
}

const jelly: Template = {
  anchors: anchors([24, 19], 14, 12, [34, 28], [24, 20]),
  floats: true,
  body(pen) {
    const s = pen.stage
    const arms = s === 1 ? [17, 24, 31] : s === 2 ? [13, 20, 28, 35] : [10, 16, 24, 32, 38]
    arms.forEach((x, i) => {
      const sway = i % 2 ? 5 : -5
      pen.part(curve([x, 26], [x + sway, 34], [x - sway * 0.4, 42], 2.4, 1.2), i % 2 ? 'accent' : 'main')
    })
    const skirt = union(...[11, 17.5, 24, 30.5, 37].map((x) => ellipse(x, 27, 4, 3.2)))
    pen.part(union(both(ellipse(24, 27, 17, 20), above(27)), skirt))
    pen.mark(ellipse(17, 13, 4, 2.6, -0.6), 'main', 'light')
    if (s === 3) for (const x of [15, 24, 33]) pen.mark(ellipse(x, 10 + Math.abs(x - 24) / 3, 1.8, 1.8), 'glow')
  },
  face(pen) {
    pen.eyes(20, 6)
    pen.mouth(25)
    pen.blush(24, 10)
  },
}

const blob: Template = {
  anchors: anchors([24, 28], 14, 13, [35, 37], [24, 33]),
  body(pen) {
    pen.pair(ellipse(16, 43, 5, 2.8))
    pen.part(union(ellipse(24, 30, 15, 13.5), ellipse(24, 36, 16, 8.5)))
    pen.front(ellipse(24, 38, 9, 5))
    pen.pair(ellipse(9, 34, 3.4, 4.2, 0.6))
  },
  face(pen) {
    pen.eyes(28, 7)
    pen.mouth(35)
    pen.blush(34, 11)
  },
}

const fish: Template = {
  anchors: anchors([24, 26], 14, 14, [33, 30], [24, 28]),
  floats: true,
  body(pen) {
    const s = pen.stage
    pen.part(polygon([17, 16], [21, 3 + (3 - s) * 2], [26, 9], [31, 5], [31, 17]), 'accent')
    pen.pair(polygon([13, 27], [1 + (3 - s) * 2, 20], [5, 28], [2, 36], [14, 33]), 'accent')
    pen.part(polygon([19, 37], [13, 44], [24, 41], [35, 44], [29, 37]), 'accent')
    pen.part(ellipse(24, 26, 14.5, 14.5))
    pen.front(ellipse(24, 33, 10, 7))
    for (const dy of [0, 3.5]) pen.pair(curve([12, 28 + dy], [14, 30 + dy], [12.5, 32 + dy], 0.6), 'main', true)
    if (pen.back) for (const [x, y] of [[20, 22], [28, 22], [24, 28], [19, 33], [29, 33]] as const) pen.mark(curve([x - 3, y], [x, y + 3], [x + 3, y], 0.6), 'main', 'dark')
  },
  face(pen) {
    pen.eyes(23, 7.5)
    pen.front(ellipse(24, 31.5, 4.4, 2.8), 'accent')
    pen.mouth(31.5, 4)
    pen.blush(29, 11)
  },
}

const frog: Template = {
  anchors: anchors([24, 26], 14, 10, [36, 39], [24, 34]),
  body(pen) {
    const s = pen.stage
    pen.pair(ellipse(10, 38, 7, 6, 0.5))
    pen.pair(ellipse(9, 43.5, 6, 2.2))
    pen.part(ellipse(24, 35, 13, 9.5))
    pen.front(ellipse(24, 37, 9, 7))
    pen.pair(curve([17, 35], [16, 39], [17, 43], 2.6))
    pen.pair(ellipse(17, 43.6, 4, 1.8))
    pen.part(union(ellipse(24, 26, 15, 10), ellipse(14.5, 17, 7, 7), ellipse(33.5, 17, 7, 7)))
    if (s > 1) for (const [x, y] of ([[24, 19], [20, 21], [28, 21]] as Point[]).slice(0, s === 3 ? 3 : 1) as Point[]) pen.mark(ellipse(x, y, 1.8, 1.5), 'accent')
    if (pen.back) for (const [x, y] of [[18, 30], [30, 33], [24, 38]] as const) pen.mark(ellipse(x, y, 2.6, 2), 'main', 'dark')
  },
  face(pen) {
    pen.eyes(17, 9.5)
    if (pen.back) return
    pen.mark(curve([13, 28], [24, 34], [35, 28], 0.7), 'main', 'line')
    pen.blush(29, 12)
  },
}

const lizard: Template = {
  anchors: anchors([24, 17], 12, 10, [30, 38], [24, 32]),
  body(pen) {
    pen.pair(curve([18, 36], [11, 38], [12, 43], 4.2, 3))
    pen.pair(ellipse(11.5, 43.5, 4.8, 2.2))
    pen.part(union(ellipse(24, 34, 9.5, 10), ellipse(24, 26, 6, 6)))
    pen.front(ellipse(24, 34, 5.8, 8.5))
    if (!pen.back) for (const y of [31, 35, 39]) pen.mark(curve([19.5, y], [24, y + 1], [28.5, y], 0.5), 'belly', 'dark')
    pen.pair(curve([17, 29], [11, 29], [10, 34], 2.8, 2.4))
    pen.part(union(ellipse(24, 15, 11, 9), ellipse(24, 21, 12.5, 6.5)))
  },
  face(pen) {
    pen.eyes(15, 6.5)
    pen.front(ellipse(24, 23, 8, 4))
    if (pen.back) return
    for (const x of [22, 26]) pen.mark(ellipse(x, 20.5, 0.8, 0.8), 'main', 'line')
    pen.mouth(24)
  },
}

const grub: Template = {
  anchors: anchors([24, 30], 12, 11, [34, 40], [30, 38]),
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

const cocoon: Template = {
  anchors: anchors([24, 25], 11, 17, [34, 40], [24, 34]),
  body(pen) {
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

const moth: Template = {
  anchors: anchors([24, 19], 9, 8.5, [28, 38], [24, 31]),
  floats: true,
  body(pen, form) {
    const s = pen.stage
    const petals = form.parts.includes('petals')
    const upper = petals
      ? ellipse(11, 20, 11, 9 + s, 0.55)
      : polygon([21, 24], [4 - s, 6 - s], [1, 17], [3, 27], [13, 31], [21, 30])
    const lower = petals ? ellipse(13, 34, 8, 6 + s * 0.6, -0.4) : polygon([21, 30], [8, 32], [6, 41], [13, 43], [22, 35])
    pen.pair(lower, petals ? 'belly' : 'main')
    pen.pair(upper, petals ? 'accent' : 'main')
    pen.pair(ellipse(10, 19, 3.6, 3.6), petals ? 'belly' : 'accent')
    pen.pair(ellipse(10, 19, 1.6, 1.6), 'glow', true)
    pen.pair(ellipse(12, 35, 2.2, 2.2), petals ? 'glow' : 'accent')
    pen.part(ellipse(24, 33, 6, 10.5), 'hard')
    for (const y of [32, 36.5]) pen.mark(curve([18, y], [24, y + 2], [30, y], 0.9), 'belly')
    pen.pair(curve([21, 12], [17, 3], [12, 5], 0.9), 'hard', true)
    pen.pair(ellipse(12, 5, 2, 2), 'accent')
    pen.part(ellipse(24, 19, 10, 9))
    pen.part(union(ellipse(20, 27, 4, 3), ellipse(28, 27, 4, 3), ellipse(24, 28, 4, 3)), 'belly')
  },
  face(pen) {
    pen.eyes(19, 4.8)
    pen.mouth(24, 4)
  },
}

const mushroom: Template = {
  anchors: anchors([24, 17], 17, 12, [31, 40], [24, 34]),
  body(pen) {
    const s = pen.stage
    pen.pair(ellipse(17, 43, 5, 2.8), 'hard')
    pen.part(union(ellipse(24, 34, 10, 10), ellipse(24, 39, 11, 6)), 'belly')
    pen.pair(curve([15, 32], [9, 33], [9, 38], 2.6, 2.2), 'belly')
    const top = both(ellipse(24, 23, 16 + s, 15 + s * 1.5), above(24))
    pen.part(union(top, ellipse(24, 24, 16 + s, 3)), 'main')
    for (const [x, y, r] of [[14, 17, 3.4], [33, 14, 3], [24, 9, 2.6], [39, 22, 2], [8, 23, 2]] as const) pen.mark(ellipse(x, y, r, r * 0.8), 'accent')
    if (s === 3) {
      pen.part(both(ellipse(9, 12, 5, 5), above(13)), 'accent')
      pen.part(both(ellipse(39, 9, 4.5, 4.5), above(10)), 'accent')
    }
  },
  face(pen) {
    pen.eyes(32, 5.5)
    pen.mouth(38)
    pen.blush(36, 8)
  },
}

const cactus: Template = {
  anchors: anchors([24, 20], 10, 11, [31, 40], [24, 32]),
  body(pen) {
    const s = pen.stage
    pen.pair(ellipse(18, 43, 5, 2.8))
    if (s > 1) pen.part(curve([16, 33], [6, 34], [7, 25 - s], 3.8, 3.4))
    if (s > 1) pen.part(curve([32, 29], [42, 30], [40, 20 - s], 3.8, 3.4))
    if (s === 1) pen.pair(curve([17, 30], [11, 30], [11, 27], 3, 2.6))
    pen.part(curve([24, 17], [24, 28], [24, 39], 11, 11.5))
    for (const [x, y] of [[16, 16], [32, 17], [15, 36], [33, 35], [24, 41], [24, 8]] as const) {
      pen.mark(ellipse(x, y, 0.8, 0.8), 'belly', 'light')
    }
    for (const x of [19, 29]) pen.mark(curve([x, 9], [x + (x - 24) * 0.5, 26], [x, 44], 0.5), 'main', 'dark')
    if (pen.back) pen.mark(curve([24, 8], [24, 26], [24, 44], 0.5), 'main', 'dark')
    for (const [x, y, r] of [[24, 6, 4.5], [14, 10, 3], [35, 12, 2.6]].slice(0, s) as [number, number, number][]) {
      for (let i = 0; i < 5; i++) pen.part(ellipse(x + Math.cos(i * 1.257 - 1.57) * r * 0.75, y + Math.sin(i * 1.257 - 1.57) * r * 0.75, r * 0.6, r * 0.6), 'accent')
      pen.mark(ellipse(x, y, r * 0.45, r * 0.45), 'glow')
    }
  },
  face(pen) {
    pen.eyes(22, 5.5)
    pen.mouth(28)
    pen.blush(27, 8)
  },
}

const lantern: Template = {
  anchors: anchors([24, 24], 13, 14, [34, 36], [24, 28]),
  floats: true,
  body(pen) {
    const s = pen.stage
    if (s === 3) {
      pen.pair(curve([15, 20], [3, 16], [5, 27], 1.2), 'hard', true)
      pen.pair(ellipse(6, 32, 5, 6), 'belly')
      pen.pair(ellipse(6, 26, 3.5, 1.8), 'hard')
    }
    if (s === 2) pen.pair(curve([14, 30], [7, 31], [7, 37], 2.4, 2), 'main')
    pen.part(ellipse(24, 27, 13.5, 14), 'belly')
    for (const x of [15, 33]) pen.mark(curve([24 + (x - 24) * 0.4, 14], [x - (24 - x) * 0.5, 27], [24 + (x - 24) * 0.4, 40], 0.6), 'belly', 'dark')
    pen.part(union(ellipse(24, 14, 9, 3.4), ellipse(24, 40, 8, 3)), 'main')
    pen.part(curve([24, 42], [23, 44], [21, 47], 1.6, 1), 'accent')
    flame(pen, 24, 9.5 - s * 0.5, 3 + s * 0.6)
  },
  face(pen) {
    pen.eyes(25, 6)
    pen.mouth(32)
    pen.blush(30, 9)
  },
}

const snail: Template = {
  anchors: anchors([24, 30], 10, 9, [34, 41], [33, 27]),
  body(pen) {
    const s = pen.stage
    const [sx, sy, r] = pen.back ? [24, 27, 13 + s] : [31, 24, 12 + s]
    pen.part(ellipse(24, 41, 19, 4.6))
    if (!pen.back) pen.part(curve([17, 26], [12, 18], [11, 12], 1.4), 'main')
    if (!pen.back) pen.part(curve([29, 25], [28, 14], [24, 10], 1.4), 'main')
    pen.part(ellipse(sx, sy, r, r), 'hard')
    for (const [k, tone] of [[0.72, 'glow'], [0.46, 'hard'], [0.22, 'glow']] as const) pen.part(ellipse(sx + (1 - k) * 2, sy + (1 - k) * 2, r * k, r * k), tone)
    if (pen.back) return
    pen.part(ellipse(19, 32, 11, 10.5))
    pen.pair(ellipse(19, 41, 5, 3))
    pen.part(ellipse(11, 12, 2.8, 2.8), 'glow')
    pen.part(ellipse(24, 10, 2.8, 2.8), 'glow')
  },
  face(pen) {
    if (pen.back) return
    // The head sits left of the shell.
    pen.faceAt(19, () => {
      pen.eyes(31, 5)
      pen.mouth(37)
      pen.blush(36, 8)
    })
  },
}

export const TEMPLATES: Record<Plan, Template> = {
  quad, biped, bird, serpent, turtle, clam, jelly, blob, fish, frog, lizard, grub, cocoon, moth, mushroom, cactus,
  lantern, snail,
}
