import { genomeByte, speciesOf, type Genome, type Stage } from '@qrm/shared'
import { paletteFor } from './palette.ts'
import { backStripes, behind, details, ears, flame, leaf, onHead, tail, zigzag, type Anchors } from './parts.ts'
import { Pen } from './pen.ts'
import { TEMPLATES } from './plans.ts'
import { regaliaBehind, regaliaOver } from './regalia.ts'
import { CENTER, GROUND, SIZE, createPixels, curve, ellipse, polygon, type Pixels } from './raster.ts'

export interface Sprite {
  pixels: Pixels
  floats: boolean
}

export interface SpriteHeadBox {
  pixels: Pixels
  /** Head center X in 48×48 sprite pixels. */
  cx: number
  /** Design-space head top Y projected into 48×48 sprite pixels. */
  topY: number
  /** Design-space head half-width projected into sprite pixels. */
  rxPx: number
}

/** Individual traits from genome bytes that do not decide the family's silhouette. */
function individual(pen: Pen, genome: Genome, anchors: Anchors) {
  const [hx, hy] = anchors.head
  const [bx, by] = anchors.body
  const pattern = genomeByte(genome, 11) % 5
  if (pattern === 1) {
    for (const [dx, dy] of [[-8, -3], [8, 1], [-6, 5]] as const) pen.mark(ellipse(bx + dx, by + dy, 2.2, 1.9), 'main', 'dark')
  } else if (pattern === 2) {
    for (const dx of [-3, 0, 3]) pen.mark(curve([hx + dx, hy - anchors.ry + 1], [hx + dx, hy - anchors.ry + 3], [hx + dx, hy - anchors.ry + 5], 0.7), 'main', 'dark')
  } else if (pattern === 3 && !pen.back) {
    const y = hy - anchors.ry * 0.62
    pen.mark(polygon([hx, y - 2.6], [hx + 2.6, y], [hx, y + 2.6], [hx - 2.6, y]), 'glow')
  } else if (pattern === 4) {
    for (const dy of [2, 6]) pen.mark(curve([bx - 9, by + dy - 2], [bx, by + dy + 2], [bx + 9, by + dy - 2], 0.6), 'main', 'dark')
  }
}

/** Element motif that grows with evolution, so the four elements differ even in grey. */
function element(pen: Pen, genome: Genome, anchors: Anchors) {
  if (pen.stage === 1) return
  const { element } = speciesOf(genome)
  const [hx, hy] = anchors.head
  const x = hx + (genomeByte(genome, 14) % 2 ? 1 : -1) * (anchors.rx - 2)
  const y = hy - anchors.ry * 0.55
  const side = x > hx ? 1 : -1
  if (element === 'fire') {
    flame(pen, x + side * 2, y - 2, 2.2 + pen.stage * 0.5)
  } else if (element === 'water') {
    pen.part(ellipse(x + side * 3, y - 4, 2.6, 2.6), 'glow', true)
    if (pen.stage === 3) pen.part(ellipse(x + side * 6, y + 2, 1.7, 1.7), 'glow', true)
  } else if (element === 'electric') {
    zigzag(pen, x, y, 3)
    pen.part(polygon([x, y], [x + side * 5, y - 6], [x + side * 3, y - 2], [x + side * 8, y - 3], [x + side * 1, y + 4]), 'glow', true)
  } else {
    leaf(pen, [x, y], [x + side * 8, y - 5], 2.4)
  }
}

export function drawMonster(genome: Genome, stage: Stage, back = false): Sprite {
  // Lay out once without painting to learn how much room the parts need, then paint.
  return compose(genome, stage, back, compose(genome, stage, back, 1, true).fit)
}

/** Draws the sprite and projects its template head anchor into final 48×48 pixel coordinates. */
export function spriteHeadBox(genome: Genome, stage: Stage, back = false): SpriteHeadBox {
  const fit = compose(genome, stage, back, 1, true).fit
  const { pixels } = compose(genome, stage, back, fit)
  const { form } = speciesOf(genome)
  const template = TEMPLATES[form.plans[stage - 1]!]
  const anchors = template.anchors[stage - 1]!
  const scale = [0.74, 0.9, 0.94][stage - 1]! * fit
  return {
    pixels,
    cx: Math.round(CENTER + (anchors.head[0] - CENTER) * scale),
    topY: Math.round(GROUND + (anchors.head[1] - anchors.ry - GROUND) * scale),
    rxPx: Math.max(4, Math.round(anchors.rx * scale)),
  }
}

function compose(genome: Genome, stage: Stage, back: boolean, fit: number, measuring = false): Sprite & { fit: number } {
  const { form, rarity, element: kind } = speciesOf(genome)
  const template = TEMPLATES[form.plans[stage - 1]!]
  const pixels = createPixels()
  const eyes = genomeByte(genome, 12)
  const pen = new Pen(pixels, paletteFor(genome, kind, rarity), { stage, back, eyes, mouth: genomeByte(genome, 13) }, fit, measuring)
  const anchors = template.anchors[stage - 1]!

  if (!back) tail(pen, form.tail, anchors)
  if (stage === 3) regaliaBehind(pen, form)
  behind(pen, form, anchors)
  ears(pen, form.ears, anchors)
  template.body(pen, form)
  if (stage === 3) regaliaOver(pen, form)
  individual(pen, genome, anchors)
  onHead(pen, form, anchors)
  if (!template.ownsElement) element(pen, genome, anchors)
  template.face(pen, anchors)
  details(pen, form, anchors)
  if (back) {
    backStripes(pen, anchors)
    tail(pen, form.tail, anchors)
  }
  if (rarity === 'legendary') {
    for (const [x, y] of [[5, 8], [42, 13], [7, 33]] as const) pen.sparkle(x, y)
  }
  return { pixels, floats: template.floats ?? false, fit: pen.roomFit }
}

export function toImageData(pixels: Pixels): ImageData {
  const image = new ImageData(SIZE, SIZE)
  pixels.forEach((color, at) => {
    if (color < 0) return
    image.data.set([(color >> 16) & 255, (color >> 8) & 255, color & 255, 255], at * 4)
  })
  return image
}
