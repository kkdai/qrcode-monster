import { isBrute } from '../regalia.ts'
import { curve, ellipse, polygon, union, type Point } from '../raster.ts'
import { anchors, byStage, snoutFace, type Template } from './kit.ts'

export const quad: Template = {
  anchors: [
    anchors([24, 26], 13, 11, [31, 40], [24, 37], 6),
    anchors([24, 16], 10, 9, [30, 30], [24, 29], 7),
    anchors([24, 17], 9.5, 8.5, [32, 31], [24, 31], 13),
  ],
  body(pen, form) {
    const wool = form.parts.includes('wool')
    const fluff = (list: ReadonlyArray<readonly [number, number, number]>) => {
      for (const [x, y, r] of list) pen.part(ellipse(x, y, r, r), 'belly')
    }
    if (pen.stage === 1) {
      pen.part(ellipse(24, 38, 9, 6.5))
      if (wool) fluff([[15, 37, 4.5], [33, 37, 4.5], [24, 40, 5]])
      else pen.front(ellipse(24, 38, 5, 5))
      pen.pair(ellipse(18.5, 43, 4.2, 2.8))
      pen.mark(union(ellipse(18.5, 44, 3, 1.8), ellipse(29.5, 44, 3, 1.8)), 'belly')
      pen.part(ellipse(24, 26, 13.5, 11.5))
      if (wool) fluff([[20, 16, 3.6], [24, 15, 4.2], [28, 16, 3.6]])
      return
    }
    if (pen.stage === 2) {
      // Up on long legs with daylight between them.
      pen.pair(curve([17, 30], [11, 34], [12.5, 43], 4, 2.2))
      pen.pair(ellipse(12, 43.5, 3.8, 2.4))
      pen.part(ellipse(24, 30, 8, 7.5))
      pen.pair(curve([20, 31], [18.5, 37], [18, 43], 2.6, 2.3))
      pen.pair(ellipse(17.5, 43.5, 3.6, 2.4))
      pen.mark(union(ellipse(17.5, 44.5, 3, 1.6), ellipse(30.5, 44.5, 3, 1.6)), 'belly')
      if (wool) fluff([[16, 29, 4.5], [32, 29, 4.5], [20, 33, 4.5], [28, 33, 4.5], [24, 31, 5]])
      else pen.front(ellipse(24, 30, 4.5, 7))
      pen.part(curve([24, 29], [24, 24], [24, 19], 4.6, 4.2))
      pen.part(polygon([16, 22], [32, 22], [30, 27], [27, 25], [24, 30], [21, 25], [18, 27]), 'belly')
      pen.part(ellipse(24, 16, 10.5, 9.5))
      if (wool) fluff([[20, 8, 3.2], [24, 7, 3.8], [28, 8, 3.2]])
      return
    }
    // Broad chest, legs planted wide, a heavy ruff and a proportionally small head.
    pen.pair(curve([16, 31], [8, 33], [9, 43], 5.5, 3.6))
    pen.pair(ellipse(9, 43, 6, 3))
    pen.part(ellipse(24, 31, 13, 9))
    pen.pair(curve([19, 32], [17.5, 38], [18, 43], 4, 3.4))
    pen.pair(ellipse(17.5, 43.3, 4.8, 2.8))
    pen.mark(union(ellipse(17.5, 44.5, 4, 1.8), ellipse(30.5, 44.5, 4, 1.8), ellipse(8, 44.5, 4.5, 1.8), ellipse(40, 44.5, 4.5, 1.8)), 'belly')
    if (wool) {
      fluff([[11, 25, 6], [37, 25, 6], [8, 32, 5.5], [40, 32, 5.5], [15, 33, 6], [33, 33, 6], [24, 35, 7], [16, 22, 5], [32, 22, 5]])
    } else {
      const ruff: Point[] = [[14, 19], [6, 21], [11, 25], [7, 30], [14, 30], [14, 36], [20, 33], [24, 40], [28, 33], [34, 36], [34, 30], [41, 30], [37, 25], [42, 21], [34, 19]]
      pen.part(polygon(...ruff), 'belly')
    }
    pen.part(ellipse(24, 17, 10, 9))
    if (wool) fluff([[20, 9, 3.4], [24, 8, 4], [28, 9, 3.4]])
  },
  face(pen, a) {
    snoutFace(pen, a, (x, y, rx, ry) => pen.front(ellipse(x, y, rx, ry)))
    pen.front(ellipse(24, a.head[1] + a.ry * 0.36, 1.6, 1.1), 'hard')
  },
}

export const biped: Template = {
  anchors: [
    anchors([24, 26], 12.5, 11, [31, 40], [24, 37], 6),
    anchors([24, 14], 9.5, 9, [28, 33], [24, 28], 7),
    anchors([24, 13], 8.5, 8, [31, 34], [24, 29], 13),
  ],
  body(pen, form) {
    if (pen.stage === 1) {
      pen.pair(ellipse(19, 43.5, 4.6, 2.6))
      pen.part(ellipse(24, 38, 8, 6.5))
      pen.front(ellipse(24, 39, 5, 4.5))
      pen.pair(ellipse(15.5, 37.5, 2.8, 3.8, 0.5))
      pen.part(ellipse(24, 26, 13, 11.5))
      return
    }
    if (pen.stage === 2) {
      pen.pair(curve([21, 33], [18, 38], [17.5, 43], 3.2, 2.6))
      pen.pair(ellipse(16, 43.5, 4.6, 2.4))
      pen.part(union(ellipse(24, 27, 7.5, 9.5), ellipse(24, 32, 6.5, 5)))
      pen.front(ellipse(24, 29, 4.4, 7))
      pen.pair(curve([18, 23], [9, 25], [9, 35], 2.9, 2.4))
      pen.pair(ellipse(9, 36, 3, 3))
      pen.part(ellipse(24, 14, 10, 9.5))
      return
    }
    if (isBrute(form)) {
      pen.pair(curve([19, 34], [13, 37], [13, 43], 5, 4.2))
      pen.pair(ellipse(11.5, 43.3, 6, 2.8))
      // Shoulders far wider than the hips.
      pen.part(union(polygon([12, 19], [36, 19], [32, 30], [29, 38], [19, 38], [16, 30]), ellipse(24, 22, 13, 6)))
      pen.front(polygon([18, 24], [30, 24], [28, 36], [20, 36]))
      pen.pair(curve([11, 23], [4, 28], [7, 36], 4, 4.6))
      pen.pair(ellipse(7.5, 36.5, 5, 4.8))
    } else {
      // Tall and narrow in a floor-length coat of its own fur.
      pen.pair(ellipse(17, 44, 4.6, 2.2))
      pen.part(union(ellipse(24, 23, 8.5, 6), polygon([17, 21], [31, 21], [33, 32], [38, 45], [28, 42], [24, 45], [20, 42], [10, 45], [15, 32])))
      pen.front(polygon([21, 23], [27, 23], [29, 40], [24, 43], [19, 40]))
      pen.pair(curve([18, 23], [11, 25], [12, 33], 2.8, 2.4))
      pen.pair(ellipse(12.5, 34, 2.8, 2.8))
      pen.part(polygon([14, 19], [24, 27], [34, 19], [29, 18], [19, 18]), 'belly')
    }
    pen.part(ellipse(24, 13, 9, 8.5))
  },
  face(pen, a) {
    snoutFace(pen, a, (x, y, rx, ry) => pen.front(ellipse(x, y, rx, ry)))
    pen.front(ellipse(24, a.head[1] + a.ry * 0.38, 1.4, 1), 'hard')
  },
}

export const bird: Template = {
  anchors: [
    anchors([24, 30], 12, 10, [32, 37], [24, 37], 5),
    anchors([24, 14], 8.5, 8, [28, 33], [24, 29], 5),
    anchors([24, 16], 8, 7.5, [28, 34], [24, 29], 6),
  ],
  body(pen) {
    const toes = (x: number, top: number) => {
      pen.part(curve([x, top], [x, 42], [x, 44], 1.3), 'hard', true)
      pen.part(polygon([x - 3.5, 45.5], [x, 42], [x + 3.5, 45.5]), 'hard', true)
    }
    if (pen.stage === 1) {
      // A single round puff: no neck, stubby wings.
      toes(20, 42)
      toes(28, 42)
      pen.pair(ellipse(11.5, 35, 4, 5.5, 0.6), 'accent')
      pen.part(ellipse(24, 32, 12.5, 11.5))
      pen.front(ellipse(24, 38, 7.5, 5))
      return
    }
    const wing =
      pen.stage === 2
        ? polygon([19, 23], [8, 21], [2, 27], [7, 28], [3, 34], [10, 32], [9, 38], [19, 34])
        : polygon([19, 27], [13, 15], [2, 2], [2, 10], [6, 12], [2, 17], [7, 20], [3, 26], [10, 27], [7, 34], [19, 34])
    if (!pen.back) pen.pair(wing, 'accent')
    if (pen.stage === 3) {
      for (const [x, y] of [[9, 43], [39, 43], [17, 45]] as const) pen.part(curve([24, 33], [(24 + x) / 2, 34], [x, y], 2.6, 1.6), 'accent')
      pen.part(curve([24, 33], [30, 36], [31, 45], 2.6, 1.6), 'accent')
    } else pen.part(polygon([19, 33], [29, 33], [32, 42], [27, 39], [24, 43], [21, 39], [16, 42]), 'accent')
    toes(20, 35)
    toes(28, 35)
    pen.part(union(ellipse(24, 29, byStage(pen.stage, 0, 8, 9), 9), curve([24, 28], [24, 22], [24, 17], 4.5, 4)))
    pen.front(ellipse(24, 30, 5.5, 7))
    pen.part(ellipse(24, byStage(pen.stage, 0, 14, 16), 9, 8.5))
    if (pen.back) {
      pen.pair(wing, 'accent')
    } else if (pen.stage === 3) {
      pen.pair(polygon([19, 24], [13, 25], [15, 30], [21, 33]), 'main')
    }
  },
  face(pen, a) {
    const [, y] = a.head
    pen.eyes(y - 1, a.rx * 0.55)
    if (pen.back) return
    const beak = byStage(pen.stage, 5, 6, 8)
    pen.part(polygon([21, y + 2.5], [27, y + 2.5], [24, y + 2.5 + beak]), 'hard')
    pen.blush(y + 3, a.rx * 0.72)
  },
}

export const lizard: Template = {
  anchors: [
    anchors([24, 27], 12, 10, [31, 40], [24, 37], 6),
    anchors([24, 12], 8.5, 8, [27, 33], [24, 28], 8),
    anchors([24, 14], 9, 8, [31, 36], [24, 30], 11),
  ],
  body(pen) {
    const head = (y: number, w: number) => pen.part(union(ellipse(24, y - 1, w, w * 0.82), ellipse(24, y + 4, w * 1.12, w * 0.6)))
    if (pen.stage === 1) {
      // A hatchling still sitting in the bottom of its egg.
      head(26, 11)
      pen.pair(ellipse(14, 34, 3, 2.6))
      pen.part(polygon([11, 34], [15, 37], [18, 33], [21, 37], [24, 33], [27, 37], [30, 33], [33, 37], [37, 34], [35, 42], [29, 45], [19, 45], [13, 42]), 'belly')
      return
    }
    if (pen.stage === 2) {
      pen.pair(curve([20, 33], [13, 37], [16, 43], 4, 2.4))
      pen.pair(ellipse(15, 43.6, 4.6, 2))
      pen.part(union(ellipse(24, 30, 7, 9), curve([24, 27], [24, 20], [24, 15], 4.2, 3.8)))
      pen.front(union(ellipse(24, 30, 4, 7.5), ellipse(24, 21, 2.2, 6)))
      pen.pair(curve([19, 24], [12, 24], [12, 30], 2.4, 2))
      head(12, 8.5)
      return
    }
    const wing = polygon([20, 25], [11, 9], [1, 6], [4, 14], [1, 19], [7, 21], [4, 28], [11, 26], [12, 33], [20, 31])
    if (!pen.back) pen.pair(wing, 'hard')
    pen.pair(curve([19, 33], [8, 34], [11, 43], 5.6, 3.4))
    pen.pair(ellipse(10.5, 43.4, 6, 2.6))
    pen.part(union(ellipse(24, 30, 11, 9.5), curve([24, 27], [24, 22], [24, 17], 6, 5)))
    pen.front(ellipse(24, 31, 7, 9))
    if (!pen.back) for (const y of [27, 31, 35, 38]) pen.mark(curve([17.5, y], [24, y + 1], [30.5, y], 0.5), 'belly', 'dark')
    pen.pair(curve([15, 26], [8, 30], [13, 35], 3.2, 2.8))
    pen.pair(curve([19, 11], [13, 9], [11, 2], 2.4, 0.6), 'hard')
    head(14, 9)
    if (pen.back) pen.pair(wing, 'hard')
  },
  face(pen, a) {
    const [, y] = a.head
    pen.eyes(y, a.rx * 0.55)
    pen.front(ellipse(24, y + a.ry * 0.75, a.rx * 0.7, a.ry * 0.42))
    if (pen.back) return
    for (const x of [22, 26]) pen.mark(ellipse(x, y + a.ry * 0.5, 0.8, 0.8), 'main', 'line')
    pen.mouth(y + a.ry * 0.85)
    if (pen.stage === 1) pen.blush(y + 5, 9)
  },
}

