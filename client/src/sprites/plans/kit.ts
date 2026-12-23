import type { Form, Stage } from '@qrm/shared'
import type { Anchors } from '../parts.ts'
import type { Pen } from '../pen.ts'
import type { Point } from '../raster.ts'

/**
 * One body plan. Each stage has its own geometry, not a scaled copy: stage one is a round
 * baby, stage two is stretched out, stage three changes proportions and reads as a ruler.
 */
export interface Template {
  /** Attachment points, per stage. */
  anchors: readonly [Anchors, Anchors, Anchors]
  body(pen: Pen, form: Form): void
  face(pen: Pen, at: Anchors): void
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
