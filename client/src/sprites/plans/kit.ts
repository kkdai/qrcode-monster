import type { Form, Stage } from '@qrm/shared'
import type { Anchors } from '../parts.ts'
import type { Pen } from '../pen.ts'
import { ellipse, polygon, type Point } from '../raster.ts'

/**
 * One body plan. Each stage has its own geometry, not a scaled copy: stage one is a round
 * baby, stage two is stretched out, stage three changes proportions and reads as a ruler.
 */
export interface Template {
  /** Attachment points, per stage. */
  anchors: readonly [Anchors, Anchors, Anchors]
  body(pen: Pen, form: Form): void
  face(pen: Pen, at: Anchors): void
  /** The design shows its element itself, so the shared element motif would only cover it. */
  ownsElement?: boolean
  /** Floating creatures get no feet and a detached shadow. */
  floats?: boolean
}

export const anchors = (head: Point, rx: number, ry: number, tail: Point, body: Point, feet = 8): Anchors => ({ head, rx, ry, tail, body, feet })

export const byStage = <T>(stage: Stage, one: T, two: T, three: T): T => [one, two, three][stage - 1]!

/** Eyes, mouth and cheeks placed from the head's size. */
export function plainFace(pen: Pen, { head: [, y], rx }: Anchors, eyeDrop = 0) {
  pen.eyes(y + eyeDrop, rx * 0.5)
  pen.mouth(y + eyeDrop + 7)
  pen.blush(y + eyeDrop + 5, rx * 0.75)
}

/** A face with a pale snout and a small nose. */
export function snoutFace(pen: Pen, a: Anchors, front: (x0: number, y0: number, rx: number, ry: number) => void) {
  const { head: [x, y], rx, ry } = a
  front(x, y + ry * 0.55, rx * 0.55, ry * 0.42)
  pen.eyes(y, rx * 0.5)
  pen.mouth(y + ry * 0.68)
  pen.blush(y + ry * 0.45, rx * 0.77)
}

export const box = (x0: number, y0: number, x1: number, y1: number) => polygon([x0, y0], [x1, y0], [x1, y1], [x0, y1])

/** A rectangle with its corners taken off, for boxes and tins. */
export const tin = (x0: number, y0: number, x1: number, y1: number, r = 2.5) =>
  polygon([x0 + r, y0], [x1 - r, y0], [x1, y0 + r], [x1, y1 - r], [x1 - r, y1], [x0 + r, y1], [x0, y1 - r], [x0, y0 + r])

/** Eyes, mouth and cheeks at a chosen height, spacing and centre for each stage. */
export const stagedFace = (y: number[], gap: number[], x: number[] = [24, 24, 24]) => (pen: Pen) => {
  const i = pen.stage - 1
  pen.faceAt(x[i]!, () => {
    pen.eyes(y[i]!, gap[i]!)
    pen.mouth(y[i]! + 7)
    pen.blush(y[i]! + 5, gap[i]! + 3.5)
  })
}

export const wheel = (pen: Pen, x: number, y: number, r: number) => {
  pen.part(ellipse(x, y, r, r), 'hard')
  pen.mark(ellipse(x, y, r * 0.55, r * 0.55), 'belly')
  pen.mark(ellipse(x, y, r * 0.2, r * 0.2), 'hard', 'line')
}
