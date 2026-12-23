import { both, above, below, curve, ellipse, minus, polygon, union, type Point } from '../raster.ts'
import type { Pen } from '../pen.ts'
import { anchors, byStage, type Template } from './kit.ts'

/** A round dot painted on top, such as a sucker or a spot. */
const dots = (pen: Pen, list: ReadonlyArray<readonly [number, number, number]>, material: 'belly' | 'glow' | 'accent' | 'main', tone: 'light' | 'base' | 'dark' = 'base') => {
  for (const [x, y, r] of list) pen.mark(ellipse(x, y, r, r), material, tone)
}

const WHITE = 0xffffff

/** A wide grin with a row of saw teeth, placed pixel by pixel so the teeth stay crisp. */
function grin(pen: Pen, y: number, half: number) {
  if (pen.back) return
  const [cx, cy] = pen.place([24, y])
  const w = Math.round(half * pen.scale)
  const left = Math.round(cx) - w
  const top = Math.round(cy) - 2
  for (let i = 0; i < w * 2; i++) {
    const edge = i === 0 || i === w * 2 - 1
    const drop = edge ? 2 : i === 1 || i === w * 2 - 2 ? 4 : 5
    for (let j = 0; j <= drop; j++) {
      const tooth = !edge && ((j === 1 && i % 4 !== 0) || (j === 2 && i % 4 === 2) || (j === drop - 1 && i % 4 === 0))
      pen.dot(left + i, top + j, j === 0 || j === drop ? 0x1a1028 : tooth ? WHITE : 0x8a2848)
    }
  }
}

export const octopus: Template = {
  anchors: [
    anchors([24, 26], 16, 15, [36, 40], [24, 34], 10),
    anchors([24, 20], 12.5, 13, [34, 38], [24, 28], 10),
    anchors([24, 21], 11.5, 12, [36, 38], [24, 30], 14),
  ],
  body(pen) {
    const arm = (from: Point, via: Point, to: Point, r0: number, r1: number) => pen.pair(curve(from, via, to, r0, r1))
    if (pen.stage === 1) {
      arm([13, 34], [3, 46], [3, 36], 4.2, 2)
      arm([18, 36], [14, 47], [9, 44], 4, 2.2)
      arm([22, 37], [21, 43], [20, 43.5], 3.4, 2.6)
      pen.part(ellipse(24, 25, 16, 15))
      dots(pen, [[15, 16, 3], [20, 13, 1.6]], 'main', 'light')
      dots(pen, [[5, 41, 1.2], [13, 44, 1.2], [35, 44, 1.2], [43, 41, 1.2]], 'belly')
    } else if (pen.stage === 2) {
      // Swirling arms: two thrown high with their tips curled in.
      arm([15, 29], [-1, 36], [4, 19], 4.6, 2.4)
      arm([4, 19], [7, 11], [12, 17], 2.4, 1.2)
      arm([18, 31], [9, 48], [3, 40], 4.4, 1.6)
      arm([22, 32], [23, 43], [15, 44], 4, 1.8)
      pen.part(union(ellipse(24, 18, 12.5, 13.5), ellipse(24, 28, 9, 6)))
      dots(pen, [[18, 10, 2.8], [23, 7, 1.5]], 'main', 'light')
      dots(pen, [[6, 29, 1.4], [8, 25, 1.2], [8, 43, 1.3], [40, 43, 1.3], [42, 29, 1.4], [40, 25, 1.2], [18, 43, 1.3], [30, 43, 1.3]], 'belly')
    } else {
      // The emperor: eight great arms fanned to both edges under a crown of ink drops.
      arm([16, 28], [1, 29], [4, 12], 4.8, 2.6)
      arm([4, 12], [6, 3], [11, 9], 2.6, 1.1)
      arm([16, 33], [4, 36], [3, 26], 4.4, 1.2)
      arm([18, 35], [10, 48], [2, 40], 4.8, 1.4)
      arm([22, 35], [24, 46], [13, 43], 4.6, 1.8)
      const drop = (x: number, y: number, r: number) =>
        pen.part(union(ellipse(x, y, r, r), polygon([x - r * 0.95, y - r * 0.2], [x, y - r * 2.6], [x + r * 0.95, y - r * 0.2])), 'accent')
      drop(16, 11, 2.8)
      drop(32, 11, 2.8)
      drop(24, 8, 3.4)
      pen.part(union(ellipse(24, 21, 12, 12.5), ellipse(24, 31, 10, 6)))
      pen.part(union(curve([13, 17], [24, 9], [35, 17], 1.7), ellipse(24, 13.5, 2.8, 2.8)), 'hard')
      pen.mark(ellipse(24, 13.5, 1.5, 1.5), 'glow')
      dots(pen, [[5, 22, 1.5], [6, 17, 1.4], [43, 22, 1.5], [42, 17, 1.4], [7, 43, 1.4], [41, 43, 1.4], [6, 33, 1.1], [42, 33, 1.1], [18, 43, 1.4], [30, 43, 1.4]], 'belly')
    }
    if (pen.back) dots(pen, byStage<ReadonlyArray<readonly [number, number, number]>>(pen.stage, [[19, 24, 3], [30, 29, 2.4], [28, 18, 2]], [[20, 19, 2.8], [29, 24, 2.2], [27, 12, 2]], [[20, 23, 3], [29, 29, 2.4], [27, 18, 2]]), 'main', 'dark')
  },
  face(pen, a) {
    const y = a.head[1] + byStage(pen.stage, 4, 3, 2)
    pen.eyes(y, byStage(pen.stage, 7, 5.5, 5.5))
    pen.mouth(y + 7)
    pen.blush(y + 5, a.rx * 0.65)
  },
}

export const ray: Template = {
  anchors: [
    anchors([24, 25], 12, 12, [30, 36], [24, 30]),
    anchors([24, 24], 10, 12, [30, 36], [24, 29]),
    anchors([24, 23], 9, 11, [28, 34], [24, 29]),
  ],
  floats: true,
  body(pen) {
    // Every stage: two head horns, a kite of wings and a whip tail ending in a dart.
    const whip = (from: Point, via: Point, to: Point, r: number) => {
      pen.part(curve(from, via, to, r, 0.7), 'main')
      const [x, y] = to
      pen.part(polygon([x - 3, y], [x, y - 4], [x + 3, y], [x, y + 3]), 'accent')
    }
    const horns = (x: number, y: number, tip: Point) => pen.pair(curve([x, y], [x - 4, y - 5], tip, 2.6, 1.2), 'accent')
    if (pen.stage === 1) {
      if (!pen.back) whip([26, 37], [30, 46], [41, 39], 1.8)
      horns(18, 17, [17, 8])
      pen.part(union(polygon([24, 11], [34, 17], [46, 26], [45, 30], [34, 32], [24, 41], [14, 32], [3, 30], [2, 26], [14, 17]), ellipse(24, 25, 13, 12)))
      pen.front(ellipse(24, 34, 8, 5))
      dots(pen, [[8, 27, 1.8], [40, 27, 1.8]], 'accent')
      if (pen.back) {
        whip([24, 36], [30, 46], [41, 39], 1.8)
        dots(pen, [[18, 22, 2.4], [30, 22, 2.4], [24, 29, 2]], 'belly')
      }
      return
    }
    if (pen.stage === 2) {
      // Banking on long pointed wings.
      if (!pen.back) whip([27, 36], [30, 49], [43, 41], 1.8)
      horns(19, 16, [18, 8])
      pen.pair(polygon([20, 17], [11, 16], [0, 5], [2, 17], [5, 25], [11, 29], [21, 35]))
      pen.part(union(ellipse(24, 25, 10, 12.5), polygon([15, 30], [33, 30], [24, 42])))
      pen.front(ellipse(24, 33, 6.5, 6))
      dots(pen, [[8, 17, 2.2], [40, 17, 2.2], [11, 24, 1.6], [37, 24, 1.6]], 'belly')
      if (pen.back) {
        whip([24, 36], [30, 48], [41, 41], 1.8)
        dots(pen, [[19, 21, 2], [29, 21, 2], [24, 28, 2.2]], 'belly')
      }
      return
    }
    // The queen: one vast cloak from edge to edge, scalloped at the hem and patterned.
    if (!pen.back) whip([27, 36], [27, 50], [43, 43], 2)
    const cloak = polygon([22, 12], [12, 9], [0, 0], [0, 16], [2, 31], [3, 43], [9, 33], [14, 39], [17, 32], [24, 38])
    pen.pair(cloak)
    pen.pair(curve([1, 2], [9, 15], [20, 15], 2), 'accent')
    pen.pair(ellipse(8.5, 23, 5, 5), 'belly')
    pen.pair(ellipse(8.5, 23, 3, 3), 'accent', true)
    pen.pair(ellipse(8.5, 23, 1.2, 1.2), 'glow', true)
    dots(pen, [[5, 33, 1.6], [43, 33, 1.6], [13, 33, 1.6], [35, 33, 1.6]], 'belly')
    horns(19, 14, [17, 4])
    pen.part(union(ellipse(24, 24, 10, 12.5), polygon([16, 30], [32, 30], [24, 43])))
    pen.front(ellipse(24, 33, 6, 6.5))
    if (pen.back) {
      whip([24, 35], [26, 48], [39, 43], 2)
      dots(pen, [[24, 18, 2.6], [24, 26, 2.2], [20, 31, 1.6], [28, 31, 1.6]], 'belly')
    }
  },
  face(pen, a) {
    const y = a.head[1]
    pen.eyes(y - 1, byStage(pen.stage, 6, 5, 4.8))
    pen.mouth(y + 6)
    pen.blush(y + 4, byStage(pen.stage, 9.5, 8, 7.5))
  },
}

export const seahorse: Template = {
  anchors: [
    anchors([27, 20], 12, 11, [31, 38], [27, 33]),
    anchors([26, 15], 9.5, 9, [32, 38], [27, 29]),
    anchors([25, 16], 9, 8.5, [33, 36], [26, 29]),
  ],
  floats: true,
  body(pen) {
    const draw = () => {
      const chest = (ys: readonly number[], x: number, w: number) => {
        if (!pen.back) for (const y of ys) pen.mark(curve([x - w, y], [x, y + 1.5], [x + w, y], 0.6), 'belly', 'dark')
      }
      // The trumpet snout all three share, flared at the end.
      const snout = (from: Point, to: Point, r: number) => {
        pen.part(curve(from, [(from[0] + to[0]) / 2, to[1] - 1], to, r, r * 0.75))
        pen.part(ellipse(to[0], to[1], r * 0.8, r * 1.15), 'accent')
      }
      if (pen.stage === 1) {
        pen.part(polygon([32, 27], [44, 24], [41, 30], [45, 35], [33, 37]), 'accent')
        pen.part(curve([28, 36], [33, 49], [20, 44], 4.6, 2.4))
        pen.part(curve([20, 44], [13, 39], [20, 37], 2.4, 1.4))
        pen.part(ellipse(27, 33, 8.5, 9))
        pen.front(ellipse(25, 34, 5, 6.5))
        chest([31, 35], 25, 4.5)
        for (const x of [23, 29, 35]) pen.part(ellipse(x, 9 + Math.abs(x - 29) / 3, 2.6, 2.6), 'accent')
        pen.part(ellipse(27, 20, 12.5, 11))
        snout([19, 24], [8, 27], 4.2)
        return
      }
      if (pen.stage === 2) {
        const fin = polygon([31, 17], [46, 12], [42, 19], [47, 23], [41, 27], [45, 33], [31, 34])
        if (!pen.back) pen.part(fin, 'accent')
        pen.part(curve([28, 33], [21, 45], [33, 43], 5.2, 2.6))
        pen.part(curve([33, 43], [44, 39], [37, 33], 2.6, 1.6))
        pen.part(curve([37, 33], [31, 32], [34, 38], 1.6, 1))
        pen.part(union(curve([27, 17], [38, 26], [27, 35], 5.5, 6.5), ellipse(25, 29, 7, 8)))
        pen.front(curve([25, 23], [20, 30], [26, 37], 3.6, 3))
        chest([26, 30, 34], 24, 4)
        pen.part(polygon([20, 9], [19, 1], [24, 6], [28, 0], [30, 6], [37, 3], [33, 12]), 'accent')
        pen.part(ellipse(26, 15, 10.5, 9.5))
        snout([19, 18], [6, 23], 3.6)
        if (pen.back) pen.part(fin, 'accent')
        return
      }
      // The coral dragon-steed: antlers of coral, a great sail of a fin and a deep coil.
      const sail = polygon([28, 22], [39, 8], [47, 7], [44, 14], [48, 19], [43, 23], [47, 31], [39, 31], [42, 39], [29, 34])
      const rays = () => {
        for (const to of [[44, 10], [45, 20], [43, 30]] as const) pen.mark(curve([31, 27], [37, 22], to, 0.6), 'accent', 'dark')
      }
      if (!pen.back) {
        pen.part(sail, 'accent')
        rays()
      }
      pen.part(curve([29, 33], [15, 45], [30, 43], 6.5, 3.4))
      pen.part(curve([30, 43], [47, 41], [41, 32], 3.4, 1.8))
      pen.part(curve([41, 32], [34, 29], [36, 37], 1.8, 1.1))
      pen.part(union(curve([26, 18], [36, 26], [27, 35], 6, 8), ellipse(23, 29, 8, 9)))
      pen.front(curve([23, 23], [15, 31], [24, 39], 4.4, 3.4))
      chest([27, 31, 35], 20, 4.5)
      pen.part(curve([20, 30], [9, 31], [8, 39], 2.8, 2), 'main')
      pen.part(polygon([4, 37], [12, 37], [13, 44], [9, 41], [7, 45], [5, 41], [2, 43]), 'accent')
      const coral = (a: Point, b: Point, c: Point, r = 1.6) => pen.part(curve(a, b, c, r, r * 0.8), 'hard')
      coral([20, 10], [13, 8], [11, 1], 2)
      coral([15, 7], [10, 8], [6, 5])
      coral([30, 10], [34, 7], [35, 0], 2)
      coral([33, 6], [37, 6], [41, 2])
      pen.part(polygon([20, 11], [24, 2], [28, 11]), 'accent')
      pen.part(ellipse(25, 16, 10, 9.5))
      snout([19, 19], [6, 22], 3.4)
      pen.part(curve([9, 25], [6, 30], [10, 33], 0.9, 0.6), 'glow', true)
      if (pen.back) {
        pen.part(sail, 'accent')
        rays()
      }
    }
    // From behind the snout points the other way.
    if (pen.back) pen.mirrored(draw)
    else draw()
  },
  face(pen, a) {
    const [x, y] = a.head
    pen.faceAt(x + 0.5, () => pen.eyes(y - 1, byStage(pen.stage, 5.5, 4.8, 4.6)))
    pen.faceAt(byStage(pen.stage, 20, 20, 20), () => {
      pen.mouth(y + byStage(pen.stage, 6, 6, 5), 4)
    })
  },
}

export const penguin: Template = {
  anchors: [
    anchors([24, 24], 14, 13, [34, 40], [24, 36], 8),
    anchors([24, 19], 11, 11, [33, 38], [24, 32], 8),
    anchors([24, 17], 9.5, 9.5, [34, 38], [24, 31], 9),
  ],
  body(pen) {
    const shard = (x: number, y: number, tx: number, ty: number, w: number, material: 'glow' | 'accent' = 'glow') => {
      const length = Math.hypot(tx - x, ty - y)
      const nx = (-(ty - y) / length) * w
      const ny = ((tx - x) / length) * w
      pen.part(polygon([x + nx, y + ny], [x + (tx - x) * 0.55 + nx, y + (ty - y) * 0.55 + ny], [tx, ty], [x + (tx - x) * 0.55 - nx, y + (ty - y) * 0.55 - ny], [x - nx, y - ny]), material)
    }
    const feet = (x: number, w: number) => pen.pair(union(ellipse(x, 44, w, 2.4), ellipse(x - w * 0.6, 44.8, 2, 1.8)), 'hard')
    /** The white heart of a face. */
    const mask = (y: number, dx: number, r: number) => {
      pen.front(union(ellipse(24 - dx, y, r, r + 0.5), ellipse(24 + dx, y, r, r + 0.5), ellipse(24, y + r * 0.6, r + 1, r * 0.8)))
    }
    if (pen.stage === 1) {
      feet(17, 5)
      pen.pair(ellipse(8.5, 33, 3.4, 7, 0.55))
      shard(24, 13, 24, 2, 3)
      pen.part(union(ellipse(24, 25, 14, 14), ellipse(24, 34, 15.5, 10.5)))
      mask(24, 5, 6.5)
      pen.front(ellipse(24, 37, 10.5, 7))
      return
    }
    if (pen.stage === 2) {
      feet(17, 5.5)
      pen.pair(polygon([16, 24], [2, 29], [1, 36], [8, 33], [17, 33]))
      shard(22, 11, 15, 1, 2.4)
      shard(24, 11, 25, -1, 3)
      pen.part(union(ellipse(24, 19, 11.5, 11.5), ellipse(24, 33, 12.5, 11.5)))
      mask(18.5, 4.5, 5.5)
      pen.front(ellipse(24, 35, 8.5, 9))
      pen.pair(polygon([14, 25], [24, 30], [24, 33], [13, 29]), 'accent')
      pen.part(polygon([28, 29], [34, 28], [39, 39], [33, 41]), 'accent')
      return
    }
    // The emperor: shards of ice fanned from the shoulders, a tall crown and a fur cape.
    for (const [tx, ty, w] of [[2, 6, 3.4], [0, 19, 3.2], [3, 31, 2.8]] as const) {
      shard(17, 27, tx, ty, w)
      pen.mirrored(() => shard(17, 27, tx, ty, w))
    }
    shard(20, 10, 15, 0.5, 2.4)
    pen.mirrored(() => shard(20, 10, 15, 0.5, 2.4))
    shard(24, 10, 24, -0.5, 3.2)
    feet(16.5, 6)
    pen.part(union(ellipse(24, 17, 10, 10), ellipse(24, 32, 12.5, 13)))
    mask(16.5, 4.2, 5)
    pen.front(ellipse(24, 34, 8, 10))
    pen.pair(polygon([14, 24], [5, 32], [6, 41], [11, 36], [16, 35]))
    const cape = polygon([10, 23], [17, 25], [24, 29], [31, 25], [38, 23], [40, 30], [35, 29], [33, 34], [28, 31], [24, 36], [20, 31], [15, 34], [13, 29], [8, 30])
    pen.part(pen.back ? union(cape, polygon([10, 24], [38, 24], [40, 41], [33, 38], [24, 43], [15, 38], [8, 41])) : cape, pen.back ? 'accent' : 'belly')
    pen.part(polygon([20.5, 30], [24, 27], [27.5, 30], [24, 34]), 'glow')
  },
  face(pen, a) {
    const y = a.head[1]
    pen.eyes(y - 1, byStage(pen.stage, 6, 5, 4.6))
    if (pen.back) return
    const top = y + 3
    pen.part(polygon([20, top], [24, top - 1], [28, top], [24, top + byStage(pen.stage, 5, 5, 6)]), 'hard')
    pen.mark(curve([21, top + 1.2], [24, top + 1.8], [27, top + 1.2], 0.5), 'hard', 'line')
    pen.blush(y + 3, byStage(pen.stage, 10, 8.5, 7.5))
  },
}

export const whale: Template = {
  anchors: [
    anchors([22, 30], 15, 12, [36, 36], [22, 37], 10),
    anchors([21, 30], 15, 11, [38, 36], [22, 37], 12),
    anchors([22, 33], 16, 10, [40, 36], [24, 39], 14),
  ],
  body(pen) {
    const spout = (x: number, y: number, h: number, w: number) => {
      const jet = (dx: number) => {
        pen.part(curve([x, y], [x + dx * 0.2, y - h], [x + dx, y - h * 0.65], 1.4, 1), 'glow', true)
        pen.part(ellipse(x + dx, y - h * 0.5, 2, 2.4), 'glow', true)
      }
      jet(-w)
      jet(w)
    }
    const fluke = (from: Point, via: Point, [x, y]: Point, s: number) => {
      pen.part(curve(from, via, [x, y], s * 0.5, s * 0.28))
      pen.part(polygon([x, y + 2], [x - s, y - s * 0.2], [x - s * 0.9, y - s * 0.8], [x - s * 0.3, y - s * 0.5], [x, y - s * 0.15], [x + s * 0.3, y - s * 0.6], [x + s * 0.9, y - s], [x + s, y - s * 0.35]))
    }
    /** The pale grooved chin. */
    const chin = (cx: number, top: number, rx: number, body: ReturnType<typeof ellipse>) => {
      if (pen.back) return
      pen.front(both(body, both(ellipse(cx, 45, rx, 45 - top), below(top))))
      for (const k of [-0.6, -0.2, 0.2, 0.6]) pen.mark(curve([cx + k * rx, top + 3], [cx + k * rx * 1.05, top + 6], [cx + k * rx * 0.9, 44], 0.5), 'belly', 'dark')
    }
    if (pen.stage === 1) {
      spout(22, 19, 14, 10)
      if (!pen.back) fluke([33, 38], [45, 37], [40, 23], 7.5)
      const body = ellipse(22, 31, 16.5, 13.5)
      pen.part(body)
      chin(22, 36, 13, body)
      pen.pair(ellipse(8, 40, 6, 3, -0.6))
      if (pen.back) fluke([24, 38], [28, 30], [24, 24], 11)
      return
    }
    if (pen.stage === 2) {
      spout(19, 20, 18, 11)
      if (!pen.back) fluke([33, 37], [48, 36], [38, 17], 9.5)
      const body = union(ellipse(21, 31, 19, 12), ellipse(30, 35, 13, 9))
      pen.part(body)
      chin(20, 36, 15, body)
      pen.pair(polygon([9, 36], [1, 43], [4, 45], [14, 41]))
      // The first rocks and a sprout on its back.
      pen.part(polygon([24, 22], [28, 15], [31, 19], [34, 17], [37, 25]), 'hard')
      pen.part(union(ellipse(26.5, 13, 3.4, 1.6, -0.5), ellipse(31, 12.5, 3.4, 1.6, 0.5)), 'accent')
      if (pen.back) fluke([24, 38], [29, 28], [24, 22], 13)
      return
    }
    // An island with a face: a palm, crags and surf on the back of a giant.
    spout(10, 21, 14, 7)
    if (!pen.back) fluke([38, 40], [49, 36], [40, 19], 8)
    const body = union(ellipse(23, 34, 22, 12.5), ellipse(34, 38, 12, 8))
    pen.part(body)
    pen.part(polygon([13, 25], [17, 16], [22, 19], [28, 11], [33, 18], [36, 16], [40, 26], [27, 23]), 'hard')
    pen.part(curve([21, 21], [19, 13], [23, 6], 1.8, 1.4), 'hard')
    for (const [tx, ty, vy] of [[11, 9, 1], [15, 1, 1], [34, 8, 0], [31, 0.5, 0]] as const) {
      pen.part(curve([23, 6], [(23 + tx) / 2, vy], [tx, ty], 2.6, 0.8), 'accent')
    }
    pen.part(ellipse(23, 7, 2.2, 2.2), 'hard')
    pen.part(union(ellipse(33, 21, 3.4, 3), ellipse(37, 23, 3, 2.6)), 'accent')
    chin(22, 39, 18, body)
    pen.pair(polygon([8, 37], [0, 44], [3, 46], [15, 42]))
    if (pen.back) fluke([24, 40], [30, 33], [24, 31], 12)
  },
  face(pen, a) {
    const [x, y] = a.head
    pen.faceAt(x, () => {
      pen.eyes(y - 1, byStage(pen.stage, 8.5, 9, 10))
      pen.mouth(y + byStage(pen.stage, 5, 5, 4), 1)
      pen.blush(y + 3, byStage(pen.stage, 12, 13, 14))
    })
  },
}

export const shark: Template = {
  anchors: [
    anchors([24, 26], 14, 13, [35, 40], [24, 36], 9),
    anchors([24, 22], 11, 11, [32, 38], [24, 32], 9),
    anchors([24, 19], 10, 10, [32, 38], [24, 31], 11),
  ],
  body(pen) {
    const tailFin = (from: Point, via: Point, [x, y]: Point, s: number) => {
      pen.part(curve(from, via, [x, y], s * 0.45, s * 0.25))
      pen.part(polygon([x - 1, y + 2], [x + s * 0.9, y - s * 1.1], [x + s * 0.3, y - s * 0.1], [x + s * 0.7, y + s * 0.6]))
    }
    const gills = (y: number, x: number) => {
      for (const dy of [0, 3]) pen.pair(curve([x, y + dy], [x + 2, y + dy + 1.5], [x + 4, y + dy + 1], 0.6), 'main', true)
    }
    if (pen.stage === 1) {
      if (!pen.back) tailFin([32, 40], [42, 44], [39, 32], 8)
      pen.pair(polygon([13, 30], [1, 39], [4, 42], [15, 39]))
      pen.part(polygon([17, 18], [23, 8], [33, 2], [31, 11], [34, 20]))
      pen.part(union(ellipse(24, 29, 14, 14), ellipse(24, 37, 12, 8.5)))
      pen.front(union(ellipse(24, 38, 11.5, 8), ellipse(24, 34, 12, 5)))
      pen.pair(ellipse(18, 44, 4, 2.2))
      if (pen.back) {
        pen.part(polygon([20, 30], [22, 17], [31, 11], [28, 22], [29, 31]), 'accent')
        tailFin([24, 38], [25, 46], [30, 40], 7)
      }
      return
    }
    if (pen.stage === 2) {
      // Surging upright on a swept tail.
      pen.part(curve([26, 36], [30, 48], [39, 41], 6, 2.6))
      pen.part(polygon([37, 42], [47, 27], [42, 41], [45, 46]))
      pen.pair(polygon([15, 25], [1, 30], [0, 39], [7, 34], [16, 36]))
      pen.part(polygon([17, 13], [23, 4], [36, -1], [32, 7], [34, 17]))
      pen.part(union(polygon([24, 7], [33, 14], [36, 25], [32, 38], [27, 43], [21, 43], [16, 38], [12, 25], [15, 14]), ellipse(24, 24, 11, 12)))
      pen.front(union(ellipse(24, 33, 8.5, 10), ellipse(24, 28, 10.5, 4)))
      gills(30, 13)
      if (pen.back) pen.part(polygon([19, 30], [22, 13], [34, 6], [29, 19], [30, 31]), 'accent')
      return
    }
    // The general: two pectoral fins swung wide like sabres, a collar of rank and a tail planted wide.
    pen.part(curve([28, 37], [37, 48], [42, 38], 6, 2.8))
    pen.part(polygon([40, 40], [47, 23], [44, 37], [48, 44], [42, 43]))
    pen.part(polygon([16, 11], [23, 2], [39, -1], [33, 6], [35, 16]))
    const sabre = polygon([17, 26], [8, 30], [1, 26], [0, 6], [6, 18], [12, 23], [18, 24])
    pen.pair(sabre)
    pen.pair(polygon([0, 6], [1, 26], [8, 30], [3, 23]), 'belly')
    pen.pair(ellipse(19, 43, 4.6, 3))
    pen.part(union(polygon([24, 5], [33, 12], [35, 22], [40, 26], [31, 40], [24, 43], [17, 40], [8, 26], [13, 22], [15, 12]), ellipse(24, 19, 10.5, 11)))
    pen.front(union(ellipse(24, 33, 8, 9), ellipse(24, 26, 10.5, 4.5)))
    pen.part(polygon([14, 30], [24, 34], [34, 30], [33, 37], [24, 40], [15, 37]), 'hard')
    pen.part(ellipse(24, 37, 3, 3), 'glow')
    if (pen.back) {
      pen.part(polygon([18, 31], [21, 14], [34, 5], [29, 19], [31, 32]), 'accent')
      pen.pair(curve([14, 31], [17, 33], [19, 33], 0.6), 'main', true)
    }
  },
  face(pen, a) {
    const y = a.head[1]
    pen.eyes(y - byStage(pen.stage, 2, 2, 2), byStage(pen.stage, 6.5, 5.5, 5))
    grin(pen, y + byStage(pen.stage, 7, 6, 6), byStage(pen.stage, 8, 7, 7))
  },
}

export const heron: Template = {
  anchors: [
    anchors([23, 21], 11, 10.5, [34, 34], [26, 33], 6),
    anchors([22, 13], 8.5, 8, [32, 30], [26, 29], 6),
    anchors([22, 14], 8, 7.5, [30, 32], [25, 29], 6),
  ],
  body(pen) {
    const draw = () => {
      const leg = (x: number, top: number, knee: Point) => {
        pen.part(curve([x, top], knee, [x, 44], 1.1), 'hard', true)
        pen.part(polygon([x - 4, 45.8], [x, 42.5], [x + 4, 45.8]), 'hard', true)
      }
      /** Two ribbon plumes trailing from the back of the head: the family's mark. */
      const plumes = (from: Point, a: Point, b: Point, c: Point, d: Point, r: number) => {
        pen.part(curve(from, a, b, r, 0.8), 'accent')
        pen.part(curve([from[0] - 1, from[1] + 3], c, d, r, 0.8), 'accent')
      }
      const beak = (y: number, tip: Point) => {
        pen.part(polygon([20, y - 1], [tip[0], tip[1]], [21, y + 4]), 'hard')
        pen.mark(curve([21, y + 1.5], [15, (y + tip[1]) / 2 + 0.5], [tip[0] + 2, tip[1] - 0.3], 0.45), 'hard', 'line')
      }
      if (pen.stage === 1) {
        leg(21, 40, [20, 42])
        leg(31, 40, [30, 42])
        plumes([30, 15], [42, 6], [44, 17], [42, 16], [43, 26], 2)
        pen.part(polygon([33, 30], [45, 29], [40, 34], [44, 39], [32, 39]), 'main')
        pen.part(ellipse(26, 34, 12, 9), 'belly')
        pen.part(ellipse(30, 34, 6.5, 4.5, 0.3), 'main')
        pen.part(ellipse(23, 21, 11.5, 11), 'belly')
        if (!pen.back) beak(25, [4, 33])
        return
      }
      if (pen.stage === 2) {
        // Wading on long legs, one of them folded up.
        leg(30, 34, [31, 39])
        pen.part(curve([23, 34], [15, 38], [20, 40], 1.1), 'hard', true)
        pen.part(curve([20, 40], [23, 41], [21, 43], 0.9), 'hard', true)
        plumes([28, 8], [42, 0], [45, 13], [40, 11], [42, 23], 2)
        pen.part(polygon([34, 25], [47, 29], [41, 31], [46, 37], [31, 35]), 'main')
        pen.part(ellipse(28, 30, 11, 7.5, 0.25), 'belly')
        pen.part(curve([25, 29], [37, 21], [24, 16], 4.2, 3.2), 'belly')
        pen.part(polygon([23, 27], [36, 25], [42, 34], [30, 34]), 'main')
        pen.part(ellipse(22, 13, 9, 8.5), 'belly')
        if (!pen.back) beak(16, [2, 25])
        return
      }
      // The mirror-lake immortal: wings opened flat, plumes hanging like a stole.
      const wing = polygon([21, 25], [13, 12], [0, 0], [2, 9], [0, 13], [3, 17], [0, 22], [5, 24], [3, 30], [9, 30], [9, 36], [15, 33], [22, 32])
      const wings = () => {
        pen.pair(wing, 'belly')
        pen.pair(polygon([0, 0], [11, 10], [6, 12]), 'main')
        for (const [a, b] of [[[20, 25], [4, 12]], [[20, 28], [4, 21]], [[20, 30], [6, 29]]] as const) {
          pen.mark(curve(a, [(a[0] + b[0]) / 2, b[1]], b, 0.6), 'main')
          pen.mark(curve([48 - a[0], a[1]], [48 - (a[0] + b[0]) / 2, b[1]], [48 - b[0], b[1]], 0.6), 'main')
        }
      }
      if (!pen.back) wings()
      leg(19, 36, [17, 40])
      leg(30, 36, [32, 40])
      for (const [x, y] of [[17, 43], [24, 45], [31, 43]] as const) pen.part(curve([24, 34], [(24 + x) / 2, 36], [x, y], 3, 1.2), 'main')
      pen.part(ellipse(25, 30, 8.5, 9), 'belly')
      pen.part(curve([24, 29], [35, 21], [23, 16], 4, 3), 'belly')
      if (pen.back) wings()
      plumes([27, 9], [44, -4], [41, 17], [38, 10], [36, 20], 2.2)
      pen.pair(curve([19, 26], [3, 33], [5, 45], 1.8, 0.8), 'accent')
      pen.part(polygon([17, 9], [15, 0.5], [20, 5], [23, 0], [25, 6], [28, 8]), 'accent')
      pen.part(ellipse(22, 14, 8.5, 8), 'belly')
      if (!pen.back) beak(17, [4, 27])
      pen.part(ellipse(25, 28, 2.6, 2.6), 'glow')
    }
    // From behind the profile is reversed.
    if (pen.back) pen.mirrored(draw)
    else draw()
  },
  face(pen, a) {
    const [x, y] = a.head
    pen.faceAt(x + 0.5, () => {
      pen.eyes(y - 1, byStage(pen.stage, 5.5, 4.6, 4.4))
      pen.blush(y + 4, byStage(pen.stage, 7.5, 6.5, 6))
    })
  },
}

export const boba: Template = {
  anchors: [
    anchors([24, 27], 13, 11, [34, 40], [24, 37], 8),
    anchors([24, 22], 11, 11, [32, 38], [24, 32], 8),
    anchors([24, 21], 13, 11, [36, 38], [24, 31], 12),
  ],
  body(pen) {
    const cup = (top: number, bottom: number, wide: number, narrow: number) => {
      const shell = union(polygon([24 - wide, top], [24 + wide, top], [24 + narrow, bottom - 2], [24 - narrow, bottom - 2]), ellipse(24, bottom - 2.5, narrow, 2.8))
      pen.part(shell, 'belly')
      // The milk tea inside, with a wavy surface.
      const tea = both(shell, minus(below(top + 3.5), union(...[-2, 0, 2].map((k) => ellipse(24 + k * wide * 0.45, top + 3, wide * 0.3, 1.8)))))
      pen.mark(tea, 'main')
      pen.mark(both(tea, ellipse(24 - wide, (top + bottom) / 2, 3.4, (bottom - top) * 0.6)), 'main', 'light')
    }
    const pearls = (list: ReadonlyArray<Point>, r: number) => {
      for (const [x, y] of list) {
        pen.mark(ellipse(x, y, r, r), 'hard', 'line')
        pen.mark(ellipse(x - r * 0.35, y - r * 0.35, 0.8, 0.8), 'hard', 'light')
      }
    }
    const lid = (y: number, w: number, h: number) => {
      pen.part(both(ellipse(24, y, w - 2, h), above(y)), 'glow')
      pen.part(union(polygon([24 - w, y - 1], [24 + w, y - 1], [24 + w, y + 2.5], [24 - w, y + 2.5])), 'hard')
    }
    const straw = (from: Point, to: Point, r: number) => {
      pen.part(curve(from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], to, r), 'accent')
      for (const t of [0.45, 0.75]) {
        const x = from[0] + (to[0] - from[0]) * t
        const y = from[1] + (to[1] - from[1]) * t
        pen.mark(curve([x - r, y - 0.6], [x, y], [x + r, y + 0.6], 0.6), 'accent', 'dark')
      }
    }
    if (pen.stage === 1) {
      pen.pair(ellipse(17.5, 44, 4, 2.2), 'hard')
      straw([27, 16], [33, 1], 3)
      cup(19, 44, 15, 11.5)
      lid(17, 17, 9)
      pearls([[16, 40], [21, 41.5], [27, 41.5], [32, 40], [24, 39], [18.5, 37], [29.5, 37]], 2.1)
      return
    }
    if (pen.stage === 2) {
      // Shaking itself: both arms up, mid-hop, straw bent.
      pen.pair(curve([19, 39], [14, 41], [14, 44], 2, 1.8), 'hard')
      pen.pair(ellipse(12.5, 44.5, 4, 2), 'hard')
      pen.pair(curve([14, 27], [2, 28], [5, 15], 2.2, 2), 'hard')
      pen.pair(ellipse(5, 14, 3.2, 3.2), 'hard')
      straw([22, 12], [29, 4], 2.8)
      straw([29, 4], [40, 2], 2.8)
      cup(14, 42, 13, 8.5)
      lid(12, 15.5, 7)
      pearls([[19, 37], [24, 38.5], [29, 37], [21.5, 34], [26.5, 34]], 2.1)
      pen.pair(curve([3, 34], [1, 37], [3, 40], 0.9), 'glow', true)
      return
    }
    // The boba overlord: a king-size cup, straw held as a sceptre and pearls in orbit.
    const orb = (x: number, y: number, r: number) => {
      pen.part(ellipse(x, y, r, r), 'hard')
      pen.mark(ellipse(x - 1, y - 1, 1, 1), 'glow')
    }
    pen.part(polygon([15, 30], [33, 30], [39, 45], [31, 42], [24, 46], [17, 42], [9, 45]), 'accent')
    pen.pair(ellipse(18, 44, 5, 2.6), 'hard')
    straw([29, 9], [39, -0.5], 3)
    cup(13, 43, 12, 7.5)
    lid(11, 14.5, 6)
    pen.part(polygon([14, 7], [12, -0.5], [18, 3], [23, -0.5], [27, 3], [33, 0], [31, 7]), 'hard')
    dots(pen, [[18, 5, 1.2], [23, 4, 1.4], [28, 5, 1.2]], 'glow')
    pearls([[19.5, 39], [24.5, 40.5], [29, 39], [21.5, 35.5], [27, 35.5]], 2.3)
    // Sceptre: a straw taller than the cup, topped with one great pearl.
    straw([5, 44], [5, 11], 2.2)
    orb(5.5, 7, 5.2)
    pen.part(curve([15, 29], [10, 33], [6, 31], 1.8), 'hard')
    pen.part(curve([33, 29], [38, 33], [42, 31], 1.8), 'hard')
    pen.part(ellipse(5.5, 31, 3.4, 3.4), 'hard')
    pen.part(ellipse(42.5, 31, 3.2, 3.2), 'hard')
    // Pearls in orbit.
    orb(44, 9, 3.4)
    orb(44.5, 20, 2.6)
    orb(43.5, 41, 3.8)
  },
  face(pen, a) {
    const y = a.head[1]
    pen.eyes(y + byStage(pen.stage, 0, 0, -1), byStage(pen.stage, 6.5, 5.5, 6.5))
    pen.mouth(y + byStage(pen.stage, 6, 7, 7))
    pen.blush(y + 4, byStage(pen.stage, 10, 8.5, 10))
  },
}
