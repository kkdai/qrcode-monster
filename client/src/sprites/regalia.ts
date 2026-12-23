import type { Form, Part } from '@qrm/shared'
import { flame, leaf, tail } from './parts.ts'
import type { Pen } from './pen.ts'
import { curve, ellipse, polygon, type Point } from './raster.ts'

/**
 * What only a family's final stage wears. Body plans are shared between families, so this is
 * what keeps one family's ruler from looking like another's.
 */
export type Kin =
  | 'firecat' | 'plugcat' | 'fox' | 'ram' | 'deer' | 'sprout' | 'golem' | 'squirrel' | 'weasel' | 'otter' | 'rabbit'
  | 'bear' | 'beast' | 'magnet' | 'droplet' | 'other'

export function kinOf({ parts, tail: kind, plans }: Form): Kin {
  const has = (part: Part) => parts.includes(part)
  if (has('rockPlates')) return 'golem'
  if (has('antlers')) return 'deer'
  if (has('wool')) return 'ram'
  if (has('mane')) return 'fox'
  if (has('magnet')) return 'magnet'
  if (has('droplet')) return 'droplet'
  if (has('acorn')) return 'bear'
  if (kind === 'curl') return 'squirrel'
  if (kind === 'paddle' && plans[2] === 'biped') return 'otter'
  if (has('boltMarks') && has('claws')) return 'beast'
  if (has('boltMarks') && has('whiskers')) return 'weasel'
  if (has('buckTeeth')) return 'rabbit'
  if (has('leafSprout') && plans[2] === 'quad') return 'sprout'
  if (plans[2] === 'quad') return kind === 'plug' ? 'plugcat' : 'firecat'
  return 'other'
}

/** Bipeds that rule by bulk; the others grow tall and wear a mantle. */
export const isBrute = (form: Form) => (['golem', 'bear', 'beast', 'magnet'] as Kin[]).includes(kinOf(form))

/** A jagged halo: alternating outer tips and inner notches round the head. */
const burst = (cx: number, cy: number, inner: number, outer: number, tips: number) => {
  const points: Point[] = []
  for (let i = 0; i < tips * 2; i++) {
    const angle = (i / (tips * 2)) * Math.PI * 2 - Math.PI / 2
    const r = i % 2 ? inner : outer
    points.push([cx + Math.cos(angle) * r, cy + Math.sin(angle) * r * 0.82])
  }
  return polygon(...points)
}

const trident = (pen: Pen, x: number, tip: 'accent' | 'glow') => {
  pen.part(curve([x, 46], [x, 28], [x, 9], 1.1), 'hard')
  pen.part(polygon([x - 4, 2], [x - 2, 8], [x, 0], [x + 2, 8], [x + 4, 2], [x + 3, 12], [x - 3, 12]), tip)
}

/** Drawn under the body. */
export function regaliaBehind(pen: Pen, form: Form) {
  const kin = kinOf(form)
  const both = (draw: () => void) => {
    draw()
    pen.mirrored(draw)
  }
  const twinTails = () => {
    if (!pen.back) pen.mirrored(() => tail(pen, form.tail, { head: [24, 17], rx: 10, ry: 9, tail: [32, 30], body: [24, 31], feet: 13 }))
  }
  if (kin === 'firecat') {
    twinTails()
    both(() => {
      flame(pen, 9, 17, 4.6)
      flame(pen, 6, 27, 3.6)
    })
  } else if (kin === 'fox') {
    // A fan of separate tails, white tipped, with daylight between them.
    both(() => {
      for (const [x, y, vx, vy] of [[3, 33, 8, 41], [3, 17, -2, 34], [13, 3, -1, 8]] as const) {
        pen.part(curve([19, 31], [vx, vy], [x, y], 1.3, 3.4))
        pen.part(ellipse(x, y, 2.6, 3), 'belly')
      }
    })
  } else if (kin === 'plugcat') {
    twinTails()
    pen.part(burst(24, 18, 13, 22, 9), 'accent')
    pen.part(burst(24, 18, 11, 17, 9), 'glow')
  } else if (kin === 'ram') {
    both(() => pen.part(curve([17, 10], [-4, 4], [5, 27], 5, 1.6), 'hard'))
  } else if (kin === 'deer') {
    both(() => {
      pen.part(curve([19, 12], [2, 13], [3, 2], 2.2, 1.1), 'hard')
      pen.part(curve([10, 11], [11, 7], [10, 2], 1.6, 0.9), 'hard')
      pen.part(curve([16, 12], [18, 7], [16, 3], 1.5, 0.9), 'hard')
      pen.part(curve([5, 8], [1, 11], [1, 15], 1.3, 0.8), 'hard')
      pen.part(ellipse(3, 2.5, 1.6, 1.6), 'glow')
      pen.part(ellipse(10, 2.5, 1.6, 1.6), 'glow')
    })
  } else if (kin === 'sprout') {
    both(() => {
      leaf(pen, [18, 28], [1, 8], 5.5)
      leaf(pen, [17, 31], [1, 25], 4.5)
    })
    pen.part(burst(24, 14, 9, 15, 7), 'accent')
  } else if (kin === 'golem') {
    both(() => {
      pen.part(polygon([1, 24], [6, 5], [11, 13], [14, 7], [19, 24]), 'hard')
      flame(pen, 6.5, 5, 2.6)
    })
  } else if (kin === 'squirrel') {
    // Two giant plumes, each ending in a lit fuse.
    both(() => {
      pen.part(curve([22, 36], [1, 38], [8, 16], 3.5, 7.5))
      pen.mark(curve([10, 31], [4, 25], [8, 15], 1.6), 'belly')
      pen.part(curve([8, 15], [9, 9], [6, 6], 2, 1), 'hard')
      flame(pen, 6, 6, 3)
    })
  } else if (kin === 'weasel') {
    // Bolts crackle out like wings, over two long tails.
    both(() => {
      pen.part(polygon([20, 22], [9, 15], [12, 13], [1, 3], [15, 9], [13, 12], [22, 17]), 'glow')
      pen.part(polygon([19, 27], [6, 26], [9, 23], [0, 19], [14, 20], [12, 23], [21, 23]), 'glow')
      pen.part(curve([22, 36], [2, 48], [3, 30], 3.2, 1.4))
    })
  } else if (kin === 'otter') {
    pen.part(polygon([14, 20], [34, 20], [47, 46], [1, 46]), 'accent')
    if (!pen.back) trident(pen, 43, 'glow')
  } else if (kin === 'rabbit') {
    both(() => {
      pen.part(polygon([19, 26], [1, 18], [9, 26], [0, 31], [10, 32], [3, 43], [19, 33]), 'glow')
    })
  } else if (kin === 'droplet') {
    both(() => pen.part(polygon([20, 24], [2, 9], [7, 20], [0, 26], [8, 29], [4, 38], [20, 33]), 'accent'))
    if (!pen.back) trident(pen, 5, 'glow')
  } else if (kin === 'beast') {
    both(() => pen.part(polygon([18, 13], [3, 9], [9, 7], [5, 0], [17, 5], [15, 8], [22, 9]), 'glow'))
  } else if (kin === 'bear') {
    both(() => {
      pen.part(curve([19, 10], [10, 9], [8, 1], 2.2, 1.2), 'hard')
      pen.part(curve([14, 8], [6, 9], [3, 5], 1.4, 0.8), 'hard', true)
      pen.part(ellipse(8, 3, 4, 3), 'main')
    })
  }
}

/** Drawn over the body and head. */
export function regaliaOver(pen: Pen, form: Form) {
  const kin = kinOf(form)
  const pair = (draw: () => void) => {
    draw()
    pen.mirrored(draw)
  }
  if (kin === 'golem') {
    pair(() => {
      pen.part(polygon([2, 27], [3, 18], [10, 14], [17, 19], [15, 27], [8, 29]), 'hard')
      pen.mark(curve([6, 18], [11, 22], [8, 28], 0.6), 'accent')
    })
  } else if (kin === 'bear') {
    pair(() => {
      pen.part(ellipse(11, 22, 7, 5), 'hard')
      pen.part(ellipse(10, 18.5, 6, 3), 'main')
    })
  } else if (kin === 'beast') {
    pair(() => {
      pen.part(ellipse(11, 22, 6, 4.6), 'hard')
      pen.part(polygon([6, 21], [2, 10], [13, 17]), 'accent')
    })
  } else if (kin === 'magnet') {
    pair(() => {
      // Horseshoe fists held out, poles outward.
      pen.part(curve([9, 27], [-1, 28], [2, 38], 2.8), 'accent')
      pen.part(curve([9, 27], [13, 33], [8, 40], 2.8), 'accent')
      pen.part(ellipse(2, 40, 2.6, 2.4), 'belly')
      pen.part(ellipse(8, 42, 2.6, 2.4), 'belly')
    })
  } else if (kin === 'squirrel') {
    pair(() => pen.part(ellipse(14, 21, 5.5, 3.6), 'hard'))
  } else if (kin === 'otter') {
    pair(() => pen.part(ellipse(14, 21, 5.5, 4), 'hard'))
  }
}
