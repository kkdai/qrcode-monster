import { flame } from '../parts.ts'
import type { Material, Pen } from '../pen.ts'
import { above, below, both, curve, ellipse, minus, polygon, union, type Point, type Shape } from '../raster.ts'
import { anchors, byStage, type Template } from './kit.ts'

/** Steam rising in two loose puffs. */
const steam = (pen: Pen, x: number, y: number, r: number) => {
  pen.part(ellipse(x, y, r, r * 0.85), 'belly', true)
  pen.part(ellipse(x + r * 0.7, y - r * 2, r * 0.65, r * 0.6), 'belly', true)
}

/** A chili-pepper pincer: a fat curled pod, a smaller thumb and a stem cap at the wrist. */
function chiliClaw(pen: Pen, wrist: Point, via: Point, tip: Point, r: number) {
  const [x, y] = wrist
  pen.pair(curve([x + 1, y - 1], [x + r * 1.3, y - r], [x + r * 1.1, y - r * 2.2], r * 0.55, 0.7), 'accent')
  pen.pair(curve(wrist, via, tip, r, 0.7), 'accent')
  pen.pair(ellipse(x, y + 1, r * 0.8, r * 0.5), 'hard')
}

export const crab: Template = {
  anchors: [
    anchors([24, 28], 13, 9, [34, 40], [24, 39]),
    anchors([24, 26], 13, 10, [34, 40], [24, 39]),
    anchors([24, 30], 13, 9, [34, 40], [24, 40]),
  ],
  body(pen) {
    const stage = pen.stage
    const eyeY = byStage(stage, 24, 21, 27)
    const gap = byStage(stage, 6, 6.5, 6)
    // Legs first, so that the shell sits on them.
    for (const [x0, x1, y] of byStage(stage, [[15, 9, 43], [19, 17, 45]], [[14, 4, 43], [17, 11, 45], [20, 18, 45]], [[14, 2, 42], [16, 8, 45], [20, 16, 45]]) as number[][]) {
      pen.pair(curve([x0!, 37], [x1!, 37], [x1!, y!], 2, 1.2))
    }
    if (stage === 1) chiliClaw(pen, [10, 37], [0, 33], [8, 22], 4.6)
    if (stage === 2) {
      pen.pair(curve([14, 36], [8, 35], [9, 28], 3, 2.6))
      chiliClaw(pen, [9, 27], [-1, 17], [11, 6], 5.4)
    }
    if (stage === 3) {
      // A two-flavour hot pot rides on the back.
      for (const [x, y, r] of [[17, 10, 3.2], [24, 8, 4], [31, 10, 3.2]] as const) flame(pen, x, y, r)
      pen.pair(ellipse(11.5, 18, 3, 2.4), 'hard')
      pen.part(both(ellipse(24, 16, 13.5, 13), below(16)), 'hard')
      pen.part(ellipse(24, 16, 13.5, 5), 'hard')
      pen.part(ellipse(24, 16, 11, 3.4), 'accent', true)
      pen.mark(both(ellipse(24, 16, 11, 3.4), polygon([24, 12], [27, 15], [22, 17], [24, 20], [38, 20], [38, 12])), 'glow')
      pen.mark(curve([24, 12.5], [30, 15], [24, 16], 0.7), 'belly')
      pen.mark(curve([24, 16], [18, 17], [24, 19.5], 0.7), 'belly')
      pen.pair(curve([14, 37], [5, 36], [6, 28], 3.6, 3))
      chiliClaw(pen, [7, 27], [-1, 15], [9, 3], 5.6)
    }
    pen.pair(curve([24 - gap + 1, eyeY + 10], [24 - gap, eyeY + 5], [24 - gap, eyeY], 2, 2))
    const shell = byStage(stage, ellipse(24, 36, 13, 8), ellipse(24, 35, 13.5, 8.5), ellipse(24, 37, 14, 7.5))
    pen.part(shell)
    pen.front(ellipse(24, byStage(stage, 40, 39, 40.5), 9, 3.6))
    if (pen.back) {
      for (const [x, y] of [[18, 33], [30, 33], [24, 38]] as const) pen.mark(ellipse(x, y, 2.6, 2), 'accent')
    }
    pen.pair(ellipse(24 - gap, eyeY, 4.6, 4.8), pen.back ? 'main' : 'belly')
  },
  face(pen) {
    const stage = pen.stage
    pen.eyes(byStage(stage, 24, 21, 27), byStage(stage, 6, 6.5, 6))
    pen.mouth(byStage(stage, 35, 34, 37))
    pen.blush(byStage(stage, 34, 33, 36), 9)
  },
}

/** One firecracker of the dragon's body, lying from one joint to the next, with a gilt band at each end. */
function cracker(pen: Pen, [x0, y0]: Point, [x1, y1]: Point, r: number) {
  const length = Math.hypot(x1 - x0, y1 - y0)
  const [ux, uy] = [(x1 - x0) / length, (y1 - y0) / length]
  const block = (from: number, to: number, w: number) => {
    const corner = (t: number, s: number): Point => [x0 + ux * t - uy * s, y0 + uy * t + ux * s]
    return polygon(corner(from, -w), corner(to, -w), corner(to, w), corner(from, w))
  }
  pen.part(block(0, length, r))
  pen.mark(union(block(0.6, 2.4, r), block(length - 2.4, length - 0.6, r)), 'glow')
  if (pen.back) pen.mark(block(length / 2 - 1, length / 2 + 1, r), 'accent')
}

export const loong: Template = {
  anchors: [
    anchors([18, 24], 11, 10, [34, 38], [28, 40]),
    anchors([15, 16], 11, 9, [34, 38], [28, 42]),
    anchors([15, 15], 10, 9, [38, 38], [24, 43]),
  ],
  floats: true,
  body(pen) {
    const stage = pen.stage
    // Joints run from the lit tail to the neck.
    const path: Point[] = byStage(
      stage,
      [[40, 30], [38, 39], [29, 42], [20, 38], [21, 30]],
      [[42, 29], [39, 40], [28, 43], [17, 38], [19, 29], [31, 27], [32, 18], [22, 17]],
      [[41, 38], [31, 43], [19, 43], [9, 39], [11, 31], [24, 30], [36, 28], [42, 20], [35, 12], [22, 13]],
    )
    const r = byStage(stage, 4, 4, 4.2)
    const [tx, ty] = path[0]!
    const fuse: Point = byStage(stage, [42, 22], [43, 19], [45, 30])
    pen.part(curve([tx, ty], [tx + 4, ty - 4], fuse, 1.1), 'hard')
    for (let i = 0; i + 1 < path.length; i++) cracker(pen, path[i]!, path[i + 1]!, r)
    flame(pen, fuse[0], fuse[1], byStage(stage, 2.8, 3.2, 3.6))
    if (stage === 3) {
      for (const x of [13, 32]) pen.part(polygon([x - 4, 46], [x - 2, 42], [x + 2, 42], [x + 4, 46], [x + 1, 44], [x, 46], [x - 1, 44]), 'hard')
    }
    const [x, y] = byStage(stage, [18, 24] as const, [15, 16] as const, [15, 15] as const)
    const s = byStage(stage, 0.9, 1, 1.05)
    const at = (dx: number, dy: number): Point => [x + dx * s, y + dy * s]
    // Deer antlers.
    for (const side of [-1, 1]) {
      const tall = byStage(stage, 0.6, 0.9, 1)
      pen.part(curve(at(side * 5, -6), at(side * 8, -10), at(side * 8, -7 - 8 * tall), 1.5, 1), 'hard')
      pen.part(curve(at(side * 7, -10), at(side * 11, -10), at(side * 12, -9 - 4 * tall), 1.2, 0.9), 'hard')
    }
    if (stage === 3) {
      const ruff = [[-6, -9], [-12, -6], [-9, -2], [-13, 3], [-8, 4], [-9, 9], [0, 8], [9, 9], [8, 4], [13, 3], [9, -2], [12, -6], [6, -9]]
      pen.part(polygon(...ruff.map(([dx, dy]) => at(dx!, dy!))), 'accent')
    }
    pen.part(ellipse(x, y, 10 * s, 8.5 * s))
    pen.front(union(ellipse(x, y + 4.5 * s, 7.5 * s, 4 * s), ellipse(x, y + 2 * s, 3 * s, 3 * s)))
    // Long whiskers that trail out and curl up.
    for (const side of [-1, 1]) {
      const reach = byStage(stage, 13, 14, 14)
      pen.part(curve(at(side * 6, 3), at(side * 12, 8), [x + side * reach, y - (stage === 1 ? 0 : 2)], 1, 0.8), 'belly', true)
    }
    if (pen.back) pen.part(polygon(at(-2.5, -8), at(0, -12), at(2.5, -8), at(2, 6), at(0, 9), at(-2, 6)), 'accent')
  },
  face(pen, a) {
    const [x, y] = a.head
    const at = byStage(pen.stage, y, y, y - 2)
    pen.faceAt(x, () => {
      pen.eyes(at - 2, 4.8)
      pen.mouth(at + 5)
      pen.blush(at + 2, 8)
    })
    if (!pen.back) for (const dx of [-1.8, 1.8]) pen.mark(ellipse(x + dx, at + 2, 0.8, 0.8), 'main', 'line')
  },
}

export const bat: Template = {
  anchors: [
    anchors([24, 28], 11, 11, [32, 36], [24, 36]),
    anchors([24, 21], 10, 9, [30, 34], [24, 33]),
    anchors([24, 21], 10, 9, [30, 34], [24, 34]),
  ],
  floats: true,
  body(pen) {
    const stage = pen.stage
    const wing = byStage(
      stage,
      polygon([16, 27], [8, 22], [2, 24], [4, 29], [3, 35], [8, 33], [11, 37], [17, 34]),
      polygon([19, 26], [12, 16], [4, 13], [5, 21], [3, 30], [8, 28], [10, 35], [14, 31], [20, 37]),
      polygon([21, 26], [14, 17], [1, 1], [5, 16], [0.5, 30], [7, 26], [6, 40], [12, 31], [15, 43], [17, 33], [21, 38]),
    )
    const drawWings = () => {
      if (stage === 3) {
        // Fire licks along the leading edge and drips from the scallops.
        for (const [x, y, r] of [[2.6, 6, 2.4], [7.5, 9.5, 2.4], [12, 15, 2.2]] as const) {
          flame(pen, x, y, r)
          pen.mirrored(() => flame(pen, x, y, r))
        }
      }
      pen.pair(wing, 'hard')
      const root: Point = [20, byStage(stage, 28, 27, 28)]
      const tips: Point[] = byStage(stage, [[3, 25], [4, 34]], [[5, 14], [4, 28], [10, 33]], [[2, 4], [2, 28], [7, 38]])
      for (const tip of tips) {
        const bone = curve(root, [(root[0] + tip[0]) / 2, (root[1] + tip[1]) / 2 - 3], tip, 0.7)
        pen.mark(bone, 'hard', 'line')
        pen.mirrored(() => pen.mark(bone, 'hard', 'line'))
      }
    }
    if (!pen.back) drawWings()
    if (stage === 3) {
      for (const [x, y, r] of [[2.6, 30, 1.7], [6.5, 40, 1.7]] as const) {
        flame(pen, x, y, r)
        pen.mirrored(() => flame(pen, x, y, r))
      }
    }
    const [hx, hy, rx, ry] = byStage(stage, [24, 29, 11, 10.5], [24, 21, 9.5, 9], [24, 21, 10, 9])
    if (stage > 1) pen.part(ellipse(24, 33, 7, 8))
    pen.front(ellipse(24, 35, 4.4, 5))
    pen.pair(curve([21, hy + byStage(stage, 9, 17, 18)], [20, hy + byStage(stage, 11, 20, 21)], [20, hy + byStage(stage, 13, 22, 23)], 1.2), 'hard')
    // Huge ears.
    const tip: Point = byStage(stage, [13, 10], [11, 3], [13, 2])
    pen.pair(polygon([hx - rx, hy - 1], [tip[0], tip[1]], [hx - 2, hy - ry + 1]))
    if (!pen.back) pen.pair(polygon([hx - rx + 2.5, hy - 4], [tip[0] + 1.5, tip[1] + 4], [hx - 5, hy - ry + 1]), 'accent', true)
    pen.part(ellipse(hx, hy, rx, ry))
    pen.front(ellipse(hx, hy + 3, rx * 0.72, ry * 0.55))
    // A soot cowlick.
    pen.part(polygon([21, hy - ry + 2], [22, hy - ry - 3], [24, hy - ry], [27, hy - ry - 4], [27, hy - ry + 2]), 'hard')
    if (pen.back) drawWings()
  },
  face(pen, a) {
    const [, y] = a.head
    pen.eyes(y, a.rx * 0.48)
    pen.mouth(y + 6)
    pen.blush(y + 4, a.rx * 0.75)
    if (!pen.back) {
      const [px, py] = pen.place([24, y + 6])
      for (const dx of [-2, 1]) pen.dot(px + dx, py + 2, 0xffffff)
    }
  },
}

export const teapot: Template = {
  anchors: [
    anchors([24, 32], 12, 11, [33, 40], [24, 39]),
    anchors([25, 28], 12, 12, [33, 40], [25, 37]),
    anchors([24, 28], 13, 13, [33, 40], [24, 38]),
  ],
  body(pen) {
    const stage = pen.stage
    const handle = (cx: number, cy: number, rx: number, ry: number) => minus(ellipse(cx, cy, rx, ry), ellipse(cx - 0.5, cy, rx - 2.8, ry - 2.8))
    if (stage === 1) {
      pen.pair(ellipse(18, 44, 3.6, 2.2), 'hard')
      pen.part(handle(36, 33, 7.5, 7), 'hard')
      pen.part(curve([17, 38], [7, 37], [7, 26], 3.6, 2), 'main')
      pen.part(ellipse(24, 34, 12.5, 10.5))
      pen.part(both(ellipse(24, 25, 9, 6), above(25)), 'accent')
      pen.part(ellipse(24, 25, 9.5, 1.8), 'hard')
      pen.part(ellipse(24, 18, 3, 2.6), 'hard')
      pen.mark(curve([13, 39], [24, 44], [35, 39], 1.2), 'belly')
      steam(pen, 7, 21, 2.4)
      return
    }
    if (stage === 2) {
      pen.pair(curve([20, 37], [18, 40], [17, 43], 2.6, 2.2), 'hard')
      pen.pair(ellipse(16, 44, 4.2, 2.2), 'hard')
      pen.part(handle(38, 28, 8.5, 9.5), 'hard')
      pen.part(curve([17, 34], [5, 33], [7, 16], 4.4, 2.2), 'main')
      pen.part(ellipse(7, 15.5, 3.2, 1.6), 'hard')
      steam(pen, 7, 11, 3)
      pen.part(ellipse(25, 29, 12.5, 12.5))
      // The lid rattles up on the boil.
      steam(pen, 33, 16, 2.6)
      pen.part(ellipse(25, 18, 8.5, 2.2), 'hard')
      pen.part(both(ellipse(24, 13, 10.5, 7), above(13)), 'accent')
      pen.part(ellipse(24, 13, 11, 1.8), 'hard')
      pen.part(ellipse(23, 5.5, 3, 2.6), 'hard')
      pen.mark(curve([13, 36], [25, 41], [37, 36], 1.4), 'belly')
      return
    }
    // Three legs, handle arms with fists, and a lid blown off by fire.
    pen.part(polygon([21, 38], [27, 38], [28, 46], [20, 46]), 'hard')
    pen.pair(curve([17, 36], [9, 39], [9, 45], 3.6, 2.6), 'hard')
    pen.pair(handle(8.5, 30, 7.5, 9), 'hard')
    pen.pair(ellipse(4, 39, 3.8, 3.8), 'accent')
    for (const [x, y, r] of [[15, 13, 3.4], [33, 13, 3.4], [24, 12, 5.4]] as const) flame(pen, x, y, r)
    pen.part(curve([17, 27], [2, 26], [4, 10], 3.8, 2), 'main')
    pen.part(ellipse(4, 10, 3, 1.6), 'hard')
    pen.part(ellipse(24, 30, 13.5, 12.5))
    pen.part(ellipse(24, 18.5, 10, 2.8), 'hard')
    pen.part(ellipse(36, 8, 8, 3, 0.55), 'accent')
    pen.part(ellipse(38, 4.5, 2.4, 2.2), 'hard')
    pen.mark(curve([12, 37], [24, 43], [36, 37], 1.6), 'belly')
    pen.mark(curve([12, 23], [24, 20], [36, 23], 1), 'belly')
  },
  face(pen, a) {
    const [x, y] = a.head
    pen.faceAt(x, () => {
      pen.eyes(y, 5.5)
      pen.mouth(y + 7)
      pen.blush(y + 5, 9)
    })
    if (pen.back) pen.mark(minus(ellipse(x, y + 2, 6, 6), ellipse(x, y + 2, 3.5, 3.5)), 'belly')
  },
}

export const beetle: Template = {
  anchors: [
    anchors([24, 33], 12, 10, [33, 40], [24, 40]),
    anchors([24, 22], 10, 9, [31, 38], [24, 35]),
    anchors([24, 30], 9, 8, [33, 38], [24, 40]),
  ],
  body(pen) {
    const stage = pen.stage
    const leg = (from: Point, knee: Point, foot: Point, r: number) => {
      pen.pair(curve(from, knee, foot, r, r * 0.7), 'hard')
      pen.pair(ellipse(foot[0], foot[1], r * 1.2, r * 0.9), 'hard')
    }
    /** The forked horn: a stem that splits into two tines, each with a hooked barb. */
    const horn = (base: number, fork: number, spread: number, top: number, r: number) => {
      pen.part(curve([24, base], [24, fork + 2], [24, fork], r, r * 0.8), 'hard')
      for (const side of [-1, 1]) {
        pen.part(curve([24, fork + 1], [24 + side * spread, fork], [24 + side * spread * 0.75, top], r * 0.85, 0.8), 'hard')
        if (stage === 3) pen.part(curve([24 + side * spread * 0.8, fork - 4], [24 + side * spread * 0.35, fork - 5], [24 + side * 2.5, fork - 8], 1.6, 0.8), 'hard')
      }
    }
    const seam = (top: number, bottom: number) => {
      if (pen.back) pen.mark(curve([24, top], [24, (top + bottom) / 2], [24, bottom], 0.8), 'main', 'line')
    }
    if (stage === 1) {
      leg([15, 33], [6, 31], [7, 36], 1.7)
      leg([15, 38], [7, 37], [8, 42], 1.7)
      leg([19, 40], [16, 42], [17, 44], 1.8)
      pen.part(ellipse(24, 31, 13.5, 12))
      horn(21, 16, 6.5, 8, 2.3)
      pen.mark(curve([24, 19], [24, 23], [24, 26], 0.6), 'main', 'line')
      pen.front(ellipse(24, 34, 9.5, 7.5))
      if (pen.back) {
        seam(20, 43)
        for (const [x, y] of [[17, 29], [31, 29], [18, 37], [30, 37]] as const) pen.mark(ellipse(x, y, 2.2, 2), 'glow')
      }
      return
    }
    if (stage === 2) {
      leg([17, 27], [7, 22], [6, 29], 2)
      leg([17, 33], [6, 32], [7, 40], 2)
      leg([20, 37], [15, 39], [16, 44], 2.6)
      pen.part(ellipse(24, 31, 11.5, 11.5))
      pen.front(ellipse(24, 33, 6.5, 8.5))
      if (!pen.back) for (const y of [31, 35, 39]) pen.mark(curve([18, y], [24, y + 1.5], [30, y], 0.5), 'belly', 'dark')
      seam(21, 42)
      horn(15, 10, 9, 3, 2.6)
      pen.part(ellipse(24, 21, 10, 8.5))
      pen.front(ellipse(24, 23, 8, 6))
      return
    }
    leg([16, 37], [6, 36], [4, 43], 2.4)
    leg([20, 40], [13, 40], [13, 44], 3)
    const wings = () => {
      // Elytra swung low and wide, with fire showing underneath.
      pen.pair(polygon([21, 30], [6, 31], [2, 41], [8, 38], [10, 43], [15, 38], [21, 39]), 'glow')
      pen.pair(ellipse(11, 29, 5, 11.5, 1.2))
    }
    if (!pen.back) wings()
    pen.part(ellipse(24, 37, 9.5, 8))
    pen.front(ellipse(24, 40, 6.5, 5))
    if (!pen.back) pen.mark(curve([17, 40], [24, 41.5], [31, 40], 0.5), 'belly', 'dark')
    if (pen.back) {
      wings()
      pen.part(ellipse(24, 36, 6, 8), 'glow')
      pen.pair(ellipse(18.5, 36, 5.5, 9.5, 0.25))
    }
    horn(23, 15, 15, 2, 4.2)
    pen.part(ellipse(24, 29, 9.5, 8.5))
    pen.front(ellipse(24, 31, 7.8, 6.2))
  },
  face(pen, a) {
    const [, y] = a.head
    const lift = byStage(pen.stage, -1, 0, 0.5)
    pen.eyes(y + lift, 4.5)
    pen.mouth(y + lift + byStage(pen.stage, 6, 6, 5))
    pen.blush(y + lift + 4, 7)
  },
}

/** The lion dancer's mask: pompom, horn, fluffy lids over huge eyes and a wide toothy jaw. */
function lionHead(pen: Pen, y: number, s: number) {
  const at = (dx: number, dy: number): Point => [24 + dx * s, y + dy * s]
  const oval = (dx: number, dy: number, rx: number, ry: number, angle = 0) => ellipse(24 + dx * s, y + dy * s, rx * s, ry * s, angle)
  pen.pair(oval(-12, -6, 3.6, 5.5, -0.7), 'accent')
  pen.part(oval(0, 0, 13, 11))
  // The pompom bobs on a short spring.
  pen.part(curve(at(0, -9), at(-2, -11), at(0, -13), 1), 'hard')
  pen.part(oval(0, -14.5, 3.8, 3.6), 'accent')
  if (pen.back) {
    pen.mark(union(curve(at(-9, -3), at(0, 2), at(9, -3), 1.2), curve(at(-8, 3), at(0, 8), at(8, 3), 1.2)), 'belly')
    return
  }
  pen.pair(oval(-6.2, -1, 4.7, 4.7), 'glow')
  // Bushy brows that sweep up and out.
  pen.pair(curve(at(-2.5, -6), at(-7, -10), at(-11.5, -4), 1.5 * s, 2.2 * s), 'belly', true)
  pen.part(oval(0, -7, 1.8, 1.8), 'hard')
  pen.part(oval(0, 2.5, 3.4, 2.4), 'accent')
}

function lionJaw(pen: Pen, y: number, s: number) {
  const at = (dx: number, dy: number): Point => [24 + dx * s, y + dy * s]
  if (pen.back) return
  const beard = [[-12, 4], [-8, 7], [8, 7], [12, 4], [12, 10], [8, 10], [7, 14], [3, 12], [0, 16], [-3, 12], [-7, 14], [-8, 10], [-12, 10]]
  pen.part(polygon(...beard.map(([dx, dy]) => at(dx!, dy!))), 'belly')
  const grin = both(ellipse(24, y + 5 * s, 9 * s, 6 * s), below(y + 5 * s))
  pen.part(grin, 'hard', true)
  pen.mark(both(grin, above(y + 6.6 * s)), 'belly', 'light')
  pen.mark(both(grin, ellipse(24, y + 11 * s, 5 * s, 3 * s)), 'accent')
}

export const lion: Template = {
  anchors: [
    anchors([24, 28], 13, 11, [33, 40], [24, 41]),
    anchors([24, 20], 13, 11, [33, 38], [24, 37]),
    anchors([24, 20], 13, 11, [33, 38], [24, 39]),
  ],
  body(pen) {
    const stage = pen.stage
    const fringe = (top: number, bottom: number, half: number, teeth: number, material: Material) => {
      const points: Point[] = [[24 - half + 4, top], [24 + half - 4, top]]
      for (let i = teeth * 2; i >= 0; i--) points.push([24 - half + (i * half) / teeth, i % 2 ? bottom : bottom - 4])
      pen.part(polygon(...points), material)
    }
    if (stage === 1) {
      pen.pair(ellipse(17, 43.5, 4.6, 2.6), 'accent')
      lionHead(pen, 29, 1)
      lionJaw(pen, 29, 1)
      return
    }
    if (stage === 2) {
      pen.pair(curve([19, 34], [15, 38], [15, 43], 3.6, 3))
      pen.pair(ellipse(14, 43.5, 4.8, 2.6), 'belly')
      fringe(22, 39, 16, 4, 'accent')
      // One paw lifted mid-dance.
      pen.part(curve([33, 30], [43, 31], [42, 23], 3, 2.8))
      pen.part(ellipse(42, 22, 3.8, 3.4), 'belly')
      pen.part(curve([15, 30], [8, 33], [8, 38], 3, 2.8))
      pen.part(ellipse(8, 39, 3.8, 3.2), 'belly')
      lionHead(pen, 20, 1)
      lionJaw(pen, 20, 1)
      return
    }
    // Three tiers of rounded tassels hang one over another, like a dancing lion's fur.
    const tier = (top: number, drop: number, half: number, count: number, material: Material) => {
      for (let n = 0; n < count; n++) {
        const side = (n / (count - 1)) * 2 - 1
        const x = 24 + side * half
        const y = top + side * side * 5
        pen.part(curve([24 + side * half * 0.55, y - 3], [x, y - 1], [x + side * 1.5, y + drop - Math.abs(side) * 2], 2, 3.2), material)
      }
    }
    tier(29, 11, 18, 7, 'accent')
    tier(20, 10, 19, 7, 'belly')
    tier(11, 9, 16, 6, 'accent')
    pen.pair(curve([20, 30], [18, 36], [18, 43], 3.8, 3.4))
    pen.pair(ellipse(17.5, 43.3, 4.8, 2.6), 'belly')
    fringe(28, 37, 9, 3, 'belly')
    lionHead(pen, 21, 1.1)
    lionJaw(pen, 21, 1.1)
  },
  face(pen) {
    const y = byStage(pen.stage, 28, 19, 20)
    pen.eyes(y, byStage(pen.stage, 6.2, 6.2, 6.8))
  },
}

/** A folded bath towel resting on the head, one end flopped over. */
function towel(pen: Pen, x: number, y: number, w: number) {
  pen.part(polygon([x - w, y + 1], [x - w + 2, y - 4], [x + w - 1, y - 4], [x + w + 3, y + 5], [x + w - 2, y + 6], [x + w - 4, y + 1]), 'belly')
  pen.mark(polygon([x - w + 3, y - 5], [x - w + 5, y - 5], [x - w + 4, y + 2], [x - w + 2, y + 2]), 'hard')
  pen.mark(polygon([x + w - 4, y + 2], [x + w + 3, y + 1], [x + w + 4, y + 3], [x + w - 3, y + 4]), 'hard')
}

function monkeyHead(pen: Pen, y: number, rx: number, ry: number) {
  pen.pair(ellipse(24 - rx - 0.5, y + 1, 4, 4.4))
  pen.pair(ellipse(24 - rx - 0.5, y + 1, 2, 2.2), 'belly', true)
  pen.part(ellipse(24, y, rx, ry))
  pen.front(union(ellipse(24 - rx * 0.36, y, rx * 0.46, ry * 0.45), ellipse(24 + rx * 0.36, y, rx * 0.46, ry * 0.45), ellipse(24, y + ry * 0.5, rx * 0.72, ry * 0.46)))
}

export const monkey: Template = {
  anchors: [
    anchors([24, 28], 12, 11, [32, 40], [24, 40]),
    anchors([24, 19], 10, 9, [30, 36], [24, 33]),
    anchors([24, 18], 9.5, 9, [32, 36], [24, 32]),
  ],
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      pen.part(curve([31, 41], [44, 44], [39, 33], 2.2, 1.6))
      pen.part(ellipse(24, 39, 9, 6))
      pen.pair(ellipse(18, 43.5, 4.6, 2.6), 'belly')
      steam(pen, 7, 20, 3)
      steam(pen, 40, 17, 2.6)
      monkeyHead(pen, 28, 11.5, 10.5)
      towel(pen, 24, 18, 8)
      return
    }
    if (stage === 2) {
      steam(pen, 41, 14, 3)
      pen.part(curve([29, 36], [47, 44], [44, 27], 2.4, 1.8))
      pen.part(ellipse(44, 27, 2.6, 2.6))
      pen.pair(curve([21, 36], [14, 37], [16, 43], 3.4, 2.6))
      pen.pair(ellipse(15, 43.5, 4.6, 2.4), 'belly')
      pen.part(ellipse(24, 32, 8, 9))
      pen.front(ellipse(24, 33, 5, 6.5))
      // One arm up with a hot palm, one hanging long.
      pen.part(curve([18, 29], [6, 31], [7, 19], 3, 2.6))
      flame(pen, 7, 13, 3)
      pen.part(ellipse(7, 18, 3.8, 3.4), 'belly')
      pen.part(curve([30, 29], [39, 31], [37, 40], 3, 2.6))
      pen.part(ellipse(37, 41, 3.8, 3.6), 'belly')
      monkeyHead(pen, 19, 9.5, 9)
      towel(pen, 24, 10, 7.5)
      return
    }
    steam(pen, 39, 7, 2.8)
    pen.pair(curve([20, 36], [13, 37], [15, 43], 4.6, 3.6))
    pen.pair(ellipse(15, 43.3, 5.6, 2.6), 'belly')
    // Volcanic rock piled on the shoulders.
    const rock = polygon([17, 20], [12, 9], [9, 14], [6, 8], [2, 19], [3, 27], [16, 29])
    pen.pair(rock, 'hard')
    for (const [x, y] of [[6, 7], [12, 8]] as const) {
      flame(pen, x, y, 2.4)
      pen.mirrored(() => flame(pen, x, y, 2.4))
    }
    pen.part(union(polygon([11, 22], [37, 22], [31, 34], [29, 40], [19, 40], [17, 34]), ellipse(24, 26, 13, 7)))
    pen.front(union(ellipse(20, 29, 5, 4), ellipse(28, 29, 5, 4), ellipse(24, 35, 4.5, 4)))
    pen.pair(curve([12, 24], [3, 29], [6, 40], 4.2, 3.6))
    pen.pair(ellipse(7, 41, 5.6, 4.4), 'belly')
    for (const x of [5, 7.5]) pen.pair(curve([x, 42], [x, 43], [x, 45], 0.5), 'hard', true)
    pen.mark(union(curve([5, 17], [9, 20], [7, 25], 0.8), curve([43, 17], [39, 20], [41, 25], 0.8)), 'glow')
    if (pen.back) pen.mark(union(curve([24, 24], [20, 30], [24, 38], 0.9), curve([21, 30], [17, 31], [16, 34], 0.8)), 'glow')
    pen.part(polygon([13, 22], [16, 15], [20, 25]), 'belly')
    pen.part(polygon([35, 22], [32, 15], [28, 25]), 'belly')
    monkeyHead(pen, 18, 9.5, 9)
    towel(pen, 24, 9, 8)
  },
  face(pen, a) {
    const [, y] = a.head
    pen.eyes(y, a.rx * 0.44)
    pen.mouth(y + byStage(pen.stage, 7, 6, 6))
    pen.blush(y + 4, a.rx * 0.68)
  },
}

/** Big round tiles shingled over a smooth dome: the upper rows overlap the lower ones. */
function tiles(pen: Pen, dome: Shape, rows: ReadonlyArray<readonly [y: number, xs: readonly number[]]>, r: number) {
  pen.part(dome, 'hard')
  for (const [y, xs] of [...rows].reverse()) {
    for (const x of xs) {
      pen.part(both(ellipse(x, y, r, r), dome), 'hard')
      pen.mark(both(curve([x - r * 0.55, y + r * 0.3], [x, y + r * 0.85], [x + r * 0.55, y + r * 0.3], 0.6), dome), 'hard', 'light')
    }
  }
}

/** A thick tail built of overlapping round rings, narrowing to the tip. */
function ringTail(pen: Pen, from: Point, via: Point, to: Point, r0: number, r1: number) {
  pen.part(curve(from, via, to, r0, r1), 'hard')
  for (let i = 5; i >= 1; i--) {
    const t = i / 5.4
    const at = (k: 0 | 1) => (1 - t) ** 2 * from[k] + 2 * (1 - t) * t * via[k] + t ** 2 * to[k]
    pen.part(ellipse(at(0), at(1), r0 + (r1 - r0) * t, r0 + (r1 - r0) * t), 'hard')
  }
}

/** A small head with leaf ears and a pointed snout. */
function pangolinHead(pen: Pen, [x, y]: Point, rx: number, ry: number) {
  pen.pair(ellipse(48 - x - rx, y - ry * 0.6, 2.8, 4, -0.6), 'hard')
  const ear = (side: number) => pen.part(ellipse(x + side * rx * 0.85, y - ry * 0.65, 2.8, 4, side * 0.6))
  ear(-1)
  ear(1)
  pen.part(ellipse(x, y, rx, ry))
  pen.part(both(ellipse(x, y - ry * 0.6, rx * 0.85, ry * 0.55), above(y - ry * 0.55)), 'hard')
  pen.front(ellipse(x + 0.5, y + ry * 0.2, rx * 0.8, ry * 0.68))
  if (!pen.back) {
    // A short cone, broad at the root, that stays inside the width of the face.
    const [tx, ty]: Point = [x - 4.5, y + ry + 3]
    pen.part(curve([x - 1, y + 5], [x - 2.5, y + ry], [tx, ty], 3.2, 0.7), 'belly')
    const [px, py] = pen.place([tx, ty])
    for (const dx of [-1, 0]) pen.dot(px + dx, py - 1, pen.palette.hard.line)
  }
}

export const pangolin: Template = {
  anchors: [
    anchors([18, 29], 10, 9.5, [34, 40], [30, 38]),
    anchors([17, 18], 9.5, 9, [31, 38], [28, 33]),
    anchors([18, 21], 9.5, 9, [33, 38], [28, 36]),
  ],
  body(pen) {
    const stage = pen.stage
    if (stage === 1) {
      ringTail(pen, [33, 41], [52, 47], [44, 22], 5.5, 2)
      const head = () => pangolinHead(pen, [18, 29], 10, 9.5)
      if (pen.back) head()
      tiles(pen, ellipse(26, 32, 12, 12), [[22, [26]], [29, [19, 33]], [36, [15, 26, 37]], [41, [21, 32]]], 7.2)
      pen.pair(ellipse(17, 43.8, 4.4, 2.4), 'belly')
      if (!pen.back) head()
      return
    }
    if (stage === 2) {
      ringTail(pen, [32, 38], [50, 49], [43, 13], 7, 2.6)
      const head = () => pangolinHead(pen, [17, 18], 9.5, 9)
      if (pen.back) head()
      tiles(pen, ellipse(27, 28, 12.5, 14.5), [[16, [27]], [23, [20, 34]], [30, [15, 27, 39]], [37, [21, 33]]], 7.5)
      pen.pair(curve([20, 36], [15, 39], [16, 43], 4, 3))
      pen.pair(ellipse(15, 43.6, 4.8, 2.4), 'belly')
      if (!pen.back) {
        pen.front(ellipse(22, 35, 6, 7.5))
        pen.part(curve([17, 31], [11, 34], [14, 39], 2.8, 2.2))
        head()
      }
      return
    }
    ringTail(pen, [31, 40], [53, 49], [44, 13], 6.5, 2.4)
    // Armour plates lift off the back and the fire inside shows between them.
    pen.part(ellipse(22, 25, 14, 15), 'glow')
    const plate = (x: number, y: number, angle: number) => pen.part(ellipse(x, y, 6.6, 5.4, angle), 'hard')
    for (const [x, y, angle] of [[8, 25, 1.75], [11, 13, 2.35], [22, 8, 3.14], [33, 13, -2.3], [36, 25, -1.7]] as const) plate(x, y, angle)
    // Light spills from every seam between the plates.
    for (const [x, y] of [[8, 19], [16, 9], [28, 9], [36, 19]] as const) pen.mark(curve([(x + 22) / 2, (y + 25) / 2], [x, y], [x + (x - 22) * 0.4, y + (y - 25) * 0.4], 1.1), 'glow')
    const head = () => pangolinHead(pen, [18, 21], 9.5, 9)
    if (pen.back) {
      head()
      tiles(pen, ellipse(25, 29, 11.5, 13), [[19, [25]], [26, [18, 32]], [33, [14, 25, 36]], [39, [20, 30]]], 7)
    }
    pen.pair(curve([19, 36], [11, 37], [13, 43], 5, 3.8))
    pen.pair(ellipse(12, 43.3, 5.8, 2.6), 'belly')
    if (pen.back) return
    pen.part(ellipse(24, 33, 10, 9.5))
    pen.front(ellipse(24, 35, 7, 8))
    for (const y of [36, 40]) pen.mark(curve([18, y], [24, y + 1.5], [30, y], 0.5), 'belly', 'dark')
    pen.part(curve([31, 30], [41, 32], [38, 39], 3.6, 3))
    pen.part(curve([17, 31], [9, 36], [13, 40], 3.4, 2.8))
    head()
  },
  face(pen, a) {
    const [x, y] = a.head
    pen.faceAt(x, () => {
      pen.eyes(y, a.rx * 0.5)
      pen.blush(y + 4, a.rx * 0.72)
    })
    pen.faceAt(x + 3, () => pen.mouth(y + 6))
  },
}
