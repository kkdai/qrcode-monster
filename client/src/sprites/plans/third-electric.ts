import type { Pen } from '../pen.ts'
import { above, below, both, curve, ellipse, minus, polygon, union, type Point } from '../raster.ts'
import { anchors, box, byStage, stagedFace, tin, wheel, type Template } from './kit.ts'

const bolt = (pen: Pen, x: number, y: number, s: number) =>
  pen.part(polygon([x, y - s], [x + s * 0.8, y - s], [x + s * 0.2, y - s * 0.15], [x + s * 0.9, y - s * 0.15], [x - s * 0.5, y + s * 1.2], [x - s * 0.1, y + s * 0.15], [x - s * 0.8, y + s * 0.15]), 'glow')

/** A bent tube of light. */
const tube = (pen: Pen, from: Point, via: Point, to: Point, r = 1.5) => pen.part(curve(from, via, to, r), 'glow', true)

const lamps = (pen: Pen, list: ReadonlyArray<Point>, r = 1.6) => {
  for (const [x, y] of list) pen.part(ellipse(x, y, r, r), 'glow', true)
}

export const neonsign: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 28], 13, 11, [37, 38], [24, 36]),
    anchors([24, 22], 11, 11, [34, 36], [24, 32]),
    anchors([24, 22], 12, 11, [36, 36], [24, 32]),
  ],
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      pen.pair(box(14, 41, 18, 46), 'hard')
      tube(pen, [16, 16], [12, 5], [21, 8])
      tube(pen, [21, 8], [30, 11], [30, 4])
      pen.part(tin(8, 16, 40, 42, 5), 'accent')
      pen.part(tin(11, 19, 37, 39, 4), 'belly')
      lamps(pen, [[11, 19], [37, 19], [11, 39], [37, 39]])
    } else if (stage === 2) {
      // A tall street sign hung off a bracket, arrows of light pointing in.
      pen.pair(box(16, 43, 21, 46), 'hard')
      for (const y of [13, 24, 35]) {
        tube(pen, [3, y - 5], [12, y], [3, y + 5], 1.4)
        pen.mirrored(() => tube(pen, [3, y - 5], [12, y], [3, y + 5], 1.4))
      }
      pen.part(tin(11, 4, 37, 44, 4), 'accent')
      pen.part(tin(14, 13, 34, 33, 4), 'belly')
      pen.part(tin(16, 7, 32, 11, 1.5), 'main')
      pen.part(tin(16, 35, 32, 41, 1.5), 'main')
      lamps(pen, [[20, 9], [24, 9], [28, 9], [20, 38], [28, 38]], 1.2)
      pen.part(ellipse(24, 1, 3, 3), 'glow')
    } else {
      // The whole night street: a marquee under a starburst, with a hanging sign at each side.
      const rays: Point[] = []
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * Math.PI * 2
        const r = i % 2 ? 7 : 14
        rays.push([24 + Math.cos(angle) * r, 10 + Math.sin(angle) * r])
      }
      pen.part(polygon(...rays), 'glow')
      pen.pair(box(0, 6, 9, 40), 'accent')
      for (const y of [11, 19, 27, 35]) pen.pair(ellipse(4.5, y, 2.6, 2.6), y % 16 === 3 ? 'glow' : 'main')
      pen.pair(box(14, 40, 19, 46), 'hard')
      pen.part(tin(8, 11, 40, 42, 5), 'accent')
      pen.part(tin(11, 14, 37, 37, 4), 'belly')
      pen.part(union(tin(5, 37, 43, 43, 2), ellipse(24, 11, 12, 4)), 'main')
      lamps(pen, [[10, 40], [17, 40], [24, 40], [31, 40], [38, 40], [18, 10], [24, 9], [30, 10]], 1.4)
    }
    if (pen.back) {
      const y = byStage(stage, 29, 23, 25)
      tube(pen, [16, y - 4], [24, y + 8], [32, y - 4], 1.2)
    }
  },
  face: stagedFace([27, 21, 23], [6, 5.5, 6]),
}

/** Louvred vents low on a cabinet door. */
const vents = (pen: Pen, x0: number, x1: number, y: number) => {
  for (const dy of [0, 2.6]) pen.mark(box(x0, y + dy, x1, y + dy + 1.2), 'main', 'dark')
}

/** A stacked ceramic insulator. */
const insulator = (pen: Pen, x: number, base: number, h: number) => {
  pen.part(box(x - 1.2, base - h, x + 1.2, base), 'hard', true)
  for (let y = base - 2; y > base - h; y -= 3.4) pen.part(ellipse(x, y, 3.6, 1.6), 'belly')
  pen.part(ellipse(x, base - h - 1, 2, 2), 'glow')
}

export const transbox: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 28], 14, 11, [37, 38], [24, 36]),
    anchors([24, 22], 13, 12, [36, 38], [24, 32]),
    anchors([24, 24], 13, 12, [38, 38], [24, 32]),
  ],
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      pen.part(box(8, 41, 40, 46), 'hard')
      pen.part(polygon([10, 20], [24, 14], [38, 20]), 'accent')
      pen.part(box(10, 19, 38, 42))
      vents(pen, 15, 33, 37)
      bolt(pen, 24, 11, 5)
    } else if (stage === 2) {
      // Thick cables for arms.
      pen.part(box(9, 41, 39, 46), 'hard')
      pen.pair(curve([12, 24], [0, 20], [3, 36], 2.6), 'accent')
      pen.pair(box(0.5, 34, 6.5, 40), 'glow')
      insulator(pen, 16, 10, 8)
      insulator(pen, 32, 10, 8)
      pen.part(box(9, 11, 39, 42))
      pen.part(box(7, 8, 41, 13), 'accent')
      vents(pen, 14, 34, 36)
    } else {
      // The iron guard: two smaller cabinets for shoulders and arcs jumping between insulators.
      pen.part(box(4, 42, 44, 46), 'hard')
      for (const x of [13, 24, 35]) insulator(pen, x, 9, x === 24 ? 9 : 6)
      pen.part(union(curve([13, 1], [18, -4], [24, -2], 0.8), curve([24, -2], [30, -4], [35, 1], 0.8)), 'glow', true)
      pen.pair(box(0, 17, 10, 36), 'main')
      pen.pair(polygon([0, 17], [5, 11], [11, 17]), 'accent')
      pen.pair(box(2, 36, 8, 43), 'hard')
      pen.part(box(8, 11, 40, 43))
      pen.part(polygon([6, 13], [11, 7], [37, 7], [42, 13]), 'accent')
      vents(pen, 14, 34, 37)
      pen.pair(curve([10, 24], [0, 30], [6, 33], 1.8), 'accent')
    }
    const y = byStage(stage, 22, 15, 15)
    pen.front(polygon([24, y - 1], [28.5, y + 5], [19.5, y + 5]), 'glow')
    if (pen.back) {
      pen.mark(box(23.5, y, 24.8, 41), 'accent')
      for (const x of [20, 28]) pen.mark(ellipse(x, y + 14, 1.4, 1.4), 'hard')
    }
  },
  face: stagedFace([28, 24, 25], [6.5, 6.5, 6.5]),
}

/** The nose of a train seen head on: a rounded cab with a destination board and two headlamps. */
function cab(pen: Pen, x0: number, y0: number, x1: number, y1: number) {
  const cx = (x0 + x1) / 2
  pen.part(union(tin(x0, y0 + 5, x1, y1, 4), ellipse(cx, y0 + 7, (x1 - x0) / 2, 7)))
  pen.part(tin(cx - 6, y0 + 2, cx + 6, y0 + 6, 1), 'accent')
  pen.front(tin(x0 + 3, y0 + 8, x1 - 3, y1 - 7, 4))
  pen.mark(box(x0, y1 - 6, x1, y1 - 4), 'accent')
  lamps(pen, [[x0 + 5, y1 - 2.5], [x1 - 5, y1 - 2.5]], 1.8)
}

export const metro: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 28], 14, 11, [37, 38], [24, 36]),
    anchors([17, 24], 11, 11, [40, 34], [30, 33]),
    anchors([18, 25], 12, 11, [40, 30], [30, 33]),
  ],
  body(pen) {
    const stage = pen.stage
    const rail = (y: number) => {
      pen.part(box(2, y, 46, y + 2), 'hard', true)
      for (let x = 4; x < 46; x += 8) pen.part(box(x, y + 1, x + 3, y + 3), 'accent', true)
    }
    if (stage === 1) {
      rail(44)
      pen.pair(ellipse(17, 42, 3.4, 3.4), 'hard')
      pen.part(curve([24, 16], [20, 10], [27, 8], 1), 'hard', true)
      lamps(pen, [[28, 8]], 2.4)
      cab(pen, 10, 14, 38, 42)
    } else if (stage === 2) {
      // Two cars: the cab in front and a carriage trailing to the right.
      rail(44)
      for (const x of [33, 43]) wheel(pen, x, 41, 3.6)
      pen.part(tin(26, 16, 47, 39, 4))
      for (const x of [30, 39]) pen.part(tin(x, 21, x + 6, 29, 1), 'belly')
      pen.mark(box(26, 33, 47, 36), 'accent')
      pen.part(curve([37, 16], [31, 8], [38, 6], 0.9), 'hard', true)
      pen.part(box(31, 4, 44, 6), 'hard', true)
      lamps(pen, [[45, 5]], 2)
      for (const x of [9, 25]) wheel(pen, x, 41.5, 3.6)
      cab(pen, 3, 10, 31, 40)
    } else {
      // The loop line: the carriages rear up and arch over the leader like a dragon's back.
      rail(44)
      const car = (x: number, y: number, angle: number) => {
        const at = (dx: number, dy: number): Point => [x + dx * Math.cos(angle) - dy * Math.sin(angle), y + dx * Math.sin(angle) + dy * Math.cos(angle)]
        pen.part(polygon(at(-6.5, -5), at(6.5, -5), at(6.5, 5), at(-6.5, 5)))
        pen.part(polygon(at(-4, -2.5), at(4, -2.5), at(4, 1.5), at(-4, 1.5)), 'belly', true)
        pen.mark(polygon(at(-6.5, 2.5), at(6.5, 2.5), at(6.5, 4), at(-6.5, 4)), 'accent')
      }
      car(39, 37, -0.25)
      car(42, 24, 1.45)
      car(36, 10, 0.7)
      car(23, 5, 0.05)
      car(10, 7, -0.55)
      lamps(pen, [[3, 11]], 3)
      for (const x of [9, 29]) wheel(pen, x, 41.5, 4)
      cab(pen, 3, 11, 35, 40)
    }
    if (pen.back) {
      const [x, y] = byStage<Point>(stage, [24, 26], [17, 23], [19, 24])
      pen.mark(tin(x - 6, y - 4, x + 6, y + 6, 2), 'accent')
      pen.mark(box(x - 0.6, y - 4, x + 0.6, y + 6), 'belly')
    }
  },
  face: stagedFace([26, 23, 24], [6.5, 6, 6.5], [24, 17, 19]),
}

/** A round stop sign: a coloured ring round a pale face. */
function disc(pen: Pen, x: number, y: number, r: number) {
  pen.part(ellipse(x, y, r, r), 'accent')
  pen.part(ellipse(x, y, r - 2.6, r - 2.6), 'belly')
}

export const busstop: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 20], 12, 12, [30, 38], [24, 36]),
    anchors([24, 15], 11, 11, [32, 36], [24, 32]),
    anchors([19, 19], 11, 11, [36, 36], [24, 32]),
  ],
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      pen.part(box(22, 30, 26, 43), 'hard')
      pen.part(union(ellipse(24, 43, 10, 3), box(14, 43, 34, 45)), 'main')
      disc(pen, 24, 19, 14)
      lamps(pen, [[24, 3]], 2.6)
    } else if (stage === 2) {
      // A route board for a body and arms that wave the bus down.
      pen.pair(box(16, 40, 20, 46), 'hard')
      pen.pair(curve([15, 29], [5, 29], [5, 19], 2, 1.8), 'hard')
      pen.pair(ellipse(5, 17, 3.2, 3.2), 'main')
      pen.part(tin(13, 24, 35, 42, 2))
      pen.part(box(16, 29, 32, 39), 'belly')
      for (const y of [31, 34, 37]) pen.mark(box(18, y, 30, y + 1), 'accent')
      disc(pen, 24, 14, 13)
      lamps(pen, [[24, 0]], 2.4)
    } else {
      // The terminus: a shelter roof on two pillars, a bench, and the old sign standing watch.
      pen.pair(box(2, 8, 5.5, 45), 'hard')
      pen.part(polygon([0, 9], [5, 2], [43, 2], [48, 9]), 'main')
      pen.part(box(0, 8, 48, 11), 'accent')
      lamps(pen, [[9, 13], [39, 13]], 2.2)
      pen.part(box(36, 14, 39, 44), 'hard')
      disc(pen, 39, 20, 7)
      bolt(pen, 39, 20, 3)
      pen.part(tin(8, 26, 34, 40, 2))
      for (const y of [32, 36]) pen.mark(box(11, y, 31, y + 1.2), 'accent')
      pen.part(box(3, 38, 45, 42), 'accent')
      pen.pair(box(8, 42, 12, 46), 'hard')
      disc(pen, 19, 20, 12.5)
    }
    if (pen.back) {
      const [x, y] = byStage<Point>(stage, [24, 19], [24, 14], [19, 20])
      pen.mark(minus(ellipse(x, y, 6, 6), ellipse(x, y, 3.6, 3.6)), 'main')
    }
  },
  face: stagedFace([18, 13, 19], [6, 6, 6], [24, 24, 19]),
}

/** A rolled-down shutter: ribbed slats between two jambs. */
function slats(pen: Pen, x0: number, y0: number, x1: number, y1: number) {
  pen.part(box(x0, y0, x1, y1), 'belly')
  for (let y = y0 + 3; y < y1 - 1; y += 3.4) pen.mark(box(x0, y, x1, y + 1), 'main', 'dark')
  pen.part(box(x0, y1 - 2.4, x1, y1), 'accent')
}

export const shutter: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 28], 13, 11, [37, 38], [24, 36]),
    anchors([24, 26], 14, 12, [39, 36], [24, 32]),
    anchors([24, 26], 14, 12, [40, 36], [24, 32]),
  ],
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      pen.pair(box(13, 42, 19, 46), 'hard')
      pen.part(box(9, 15, 39, 43))
      slats(pen, 13, 20, 35, 40)
      pen.part(tin(7, 13, 41, 21, 3), 'accent')
      bolt(pen, 24, 9, 4)
    } else if (stage === 2) {
      // The drum it rolls onto sits on top, and the jambs have grown fists.
      pen.pair(curve([7, 24], [0, 26], [2, 33], 2.4), 'hard')
      pen.pair(ellipse(3, 35, 3.6, 3.6), 'main')
      pen.part(box(6, 11, 42, 44))
      slats(pen, 11, 16, 37, 42)
      pen.part(tin(4, 4, 44, 16, 6), 'accent')
      pen.pair(ellipse(8, 10, 3, 4), 'hard')
      for (const x of [17, 24, 31]) pen.mark(box(x, 4, x + 1.5, 16), 'hard')
      pen.pair(box(8, 43, 16, 46), 'hard')
    } else {
      // The thunder gate: two towers, a tiled lintel and lightning crowning it.
      for (const x of [13, 24, 35]) bolt(pen, x, x === 24 ? 4 : 6, x === 24 ? 6 : 4)
      pen.pair(box(0, 9, 10, 45), 'main')
      pen.pair(polygon([-1, 10], [5, 1], [11, 10]), 'accent')
      lamps(pen, [[5, 17], [43, 17]], 3)
      pen.part(box(9, 14, 39, 45), 'hard')
      slats(pen, 11, 17, 37, 44)
      pen.part(polygon([5, 18], [9, 8], [39, 8], [43, 18]), 'accent')
      for (const x of [13, 20, 27, 34]) pen.mark(box(x, 9, x + 2, 17), 'hard')
      pen.pair(box(0, 30, 10, 33), 'accent')
    }
    if (pen.back) {
      const y = byStage(stage, 27, 26, 27)
      pen.mark(union(box(20, y, 28, y + 8), ellipse(24, y, 4, 4)), 'accent')
    }
  },
  face: stagedFace([27, 25, 26], [6.5, 7, 7]),
}

/** A lamp head: a hood over a glowing globe. */
function lantern(pen: Pen, x: number, y: number, r: number) {
  pen.part(ellipse(x, y, r, r), 'glow')
  pen.part(both(ellipse(x, y - r * 0.55, r * 1.3, r * 0.9), above(y - r * 0.35)), 'accent')
  pen.part(box(x - r * 0.45, y + r - 0.5, x + r * 0.45, y + r + 1.8), 'hard')
}

export const streetlamp: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 22], 13, 11, [30, 38], [24, 37]),
    anchors([24, 26], 10, 10, [30, 38], [24, 34]),
    anchors([24, 20], 11, 11, [30, 38], [24, 34]),
  ],
  body(pen) {
    const stage = pen.stage
    const post = (top: number) => {
      pen.part(box(21.5, top, 26.5, 43), 'hard')
      pen.part(polygon([15, 46], [19, 40], [29, 40], [33, 46]), 'main')
    }
    if (stage === 1) {
      post(30)
      pen.part(ellipse(24, 23, 12.5, 11.5), 'belly')
      pen.part(both(ellipse(24, 17, 18, 12), above(17)), 'accent')
      lamps(pen, [[24, 4]], 2.6)
    } else if (stage === 2) {
      // Two arms hang a light on each side of the head.
      post(30)
      for (const side of [-1, 1]) {
        pen.part(curve([24, 16], [24 + side * 12, -4], [24 + side * 19, 10], 1.6), 'hard', true)
        lantern(pen, 24 + side * 18, 17, 5)
      }
      pen.part(tin(13, 15, 35, 37, 6), 'main')
      pen.front(tin(16, 18, 32, 34, 5))
      pen.part(box(12, 13, 36, 17), 'accent')
      pen.part(ellipse(24, 10, 3, 3), 'glow')
    } else {
      // The night watch: a great globe under a finial, with four lanterns on curled iron.
      post(28)
      for (const side of [-1, 1]) {
        pen.part(curve([24, 34], [24 + side * 15, 44], [24 + side * 19, 30], 1.8), 'hard', true)
        lantern(pen, 24 + side * 19, 30, 4.6)
        pen.part(curve([24, 12], [24 + side * 16, -6], [24 + side * 20, 9], 1.8), 'hard', true)
        lantern(pen, 24 + side * 19, 14, 4.6)
      }
      pen.part(ellipse(24, 22, 13, 13), 'glow')
      pen.front(ellipse(24, 22, 11, 11))
      pen.part(both(ellipse(24, 14, 15, 11), above(13)), 'accent')
      pen.part(polygon([21, 5], [24, -3], [27, 5]), 'main')
      pen.part(box(17, 33, 31, 37), 'accent')
    }
    if (pen.back) {
      const y = byStage(stage, 23, 26, 23)
      bolt(pen, 24, y, 5)
    }
  },
  face: stagedFace([21, 23, 20], [6, 5.5, 6]),
}

/** A pillar box: a domed cap with a brim over a round body with a posting slot. */
function pillar(pen: Pen, x: number, top: number, half: number, floor: number) {
  pen.part(union(box(x - half, top + 4, x + half, floor - 2), ellipse(x, floor - 2.5, half, 2.8)))
  pen.part(both(ellipse(x, top + 5, half + 1, 7), above(top + 5)), 'accent')
  pen.part(box(x - half - 2, top + 4, x + half + 2, top + 7), 'accent')
  pen.part(tin(x - half * 0.65, top + 8.5, x + half * 0.65, top + 11, 1), 'hard')
}

const letter = (pen: Pen, x: number, y: number, w: number, angle: number) => {
  const at = (dx: number, dy: number): Point => [x + dx * Math.cos(angle) - dy * Math.sin(angle), y + dx * Math.sin(angle) + dy * Math.cos(angle)]
  pen.part(polygon(at(-w, -w * 0.65), at(w, -w * 0.65), at(w, w * 0.65), at(-w, w * 0.65)), 'belly')
  pen.mark(polygon(at(-w, -w * 0.65), at(0, w * 0.15), at(w, -w * 0.65), at(0, -w * 0.25)), 'accent')
}

export const mailbox: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 30], 12, 11, [35, 38], [24, 37]),
    anchors([24, 28], 13, 11, [38, 38], [24, 35]),
    anchors([24, 28], 12, 11, [36, 38], [24, 35]),
  ],
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      pen.pair(ellipse(17, 44, 4, 2.4), 'hard')
      letter(pen, 30, 9, 6, 0.35)
      pillar(pen, 24, 12, 12, 44)
    } else if (stage === 2) {
      // Two mouths: a pair of boxes grown together.
      pen.pair(box(10, 41, 16, 46), 'hard')
      pillar(pen, 14, 7, 8, 42)
      pillar(pen, 34, 7, 8, 42)
      pen.part(tin(11, 20, 37, 42, 4))
      pen.front(tin(13, 22, 35, 38, 4))
      lamps(pen, [[13, 3], [35, 3]], 2.6)
    } else {
      // The postmaster: letters fan out like wings around one tall box.
      for (const [x, y, a] of [[9, 8, -0.5], [8, 20, -0.15], [9, 33, 0.2]] as const) {
        letter(pen, x, y, 8.5, a)
        pen.mirrored(() => letter(pen, x, y, 8.5, a))
      }
      pen.pair(box(13, 42, 20, 46), 'hard')
      pillar(pen, 24, 5, 13, 43)
      pen.front(tin(15, 21, 33, 39, 4))
      pen.part(polygon([17, 7], [15, 0], [21, 3], [24, -1], [27, 3], [33, 0], [31, 7]), 'glow')
      pen.part(ellipse(24, 40, 3, 2.6), 'glow')
    }
    if (pen.back) {
      const y = byStage(stage, 30, 28, 28)
      pen.mark(box(17, y - 4, 31, y + 5), 'belly')
      pen.mark(polygon([17, y - 4], [24, y + 1], [31, y - 4], [24, y - 2]), 'accent')
    }
  },
  face: stagedFace([29, 27, 27], [6, 6.5, 6]),
}

/** The three-pronged grabber on its cable. */
const claw = (pen: Pen, x: number, top: number, y: number, s: number) => {
  pen.part(box(x - 0.8, top, x + 0.8, y), 'hard', true)
  pen.part(curve([x, y], [x - s * 1.4, y], [x - s * 0.7, y + s * 1.1], 1.2, 0.8), 'hard', true)
  pen.part(curve([x, y], [x + s * 1.4, y], [x + s * 0.7, y + s * 1.1], 1.2, 0.8), 'hard', true)
  pen.part(ellipse(x, y, 2, 1.8), 'accent')
}

export const clawbooth: Template = {
  ownsElement: true,
  anchors: [
    anchors([24, 28], 13, 11, [37, 38], [24, 37]),
    anchors([24, 22], 13, 12, [36, 38], [24, 34]),
    anchors([24, 23], 12, 11, [38, 38], [24, 34]),
  ],
  body(pen) {
    const stage = pen.stage
    const prizes = (y: number, xs: readonly number[]) => {
      for (const x of xs) pen.part(ellipse(x, y, 3, 2.8), x % 2 ? 'main' : 'glow')
    }
    if (stage === 1) {
      // A little domed catcher on a wide base, its knob on top.
      pen.part(box(22.5, 4, 25.5, 12), 'hard')
      pen.part(ellipse(24, 4, 3.4, 3), 'accent')
      pen.part(union(both(ellipse(24, 25, 14, 15), above(25)), box(10, 25, 38, 38)), 'main')
      pen.part(union(both(ellipse(24, 25, 11, 12), above(25)), box(13, 25, 35, 36)), 'belly')
      claw(pen, 24, 13, 16, 4)
      pen.part(tin(6, 37, 42, 46, 3), 'accent')
      prizes(41.5, [13, 35])
    } else if (stage === 2) {
      // The full cabinet: lit header, glass, and a panel with a stick.
      pen.pair(box(10, 42, 16, 46), 'hard')
      pen.part(tin(9, 7, 39, 44, 2))
      pen.part(box(11, 11, 37, 35), 'belly')
      pen.part(tin(7, 1, 41, 10, 3), 'accent')
      lamps(pen, [[12, 5], [18, 5], [24, 5], [30, 5], [36, 5]], 1.5)
      claw(pen, 24, 10, 12, 4)
      prizes(33, [15, 21, 27, 33])
      pen.part(box(7, 35, 41, 39), 'hard')
      pen.part(curve([13, 36], [11, 33], [10, 31], 1), 'hard', true)
      lamps(pen, [[10, 31], [34, 37]], 2.2)
    } else {
      // The sovereign of grabbers: two giant claws outside the glass and a hoard around its feet.
      for (const side of [-1, 1]) {
        const x = 24 + side * 19
        pen.part(curve([24 + side * 10, 8], [x, 2], [x, 14], 2.2), 'hard')
        claw(pen, x, 12, 20, 6)
      }
      pen.part(tin(10, 8, 38, 42, 2))
      pen.part(box(12, 12, 36, 36), 'belly')
      pen.part(polygon([10, 10], [12, -2], [18, 4], [24, -4], [30, 4], [36, -2], [38, 10]), 'accent')
      lamps(pen, [[12, 0], [24, -2], [36, 0], [16, 7], [24, 7], [32, 7]], 1.7)
      pen.part(box(8, 36, 40, 45), 'main')
      pen.part(tin(19, 39, 29, 43, 1), 'hard')
      prizes(42, [5, 12, 37, 43])
      prizes(36, [2, 45])
    }
    if (pen.back) {
      const y = byStage(stage, 22, 17, 18)
      pen.mark(union(box(14, y, 34, y + 13), both(ellipse(24, y, 10, 4), below(y - 4))), 'main')
      pen.mark(box(18, y + 4, 30, y + 6), 'accent')
    }
  },
  face: stagedFace([28, 21, 22], [6, 6.5, 6]),
}
