import type { CardFrameId } from '@qrm/shared'
import { CARD_FRAME_STYLES } from '../card-frames.ts'
import type { BaseScene } from './base.ts'
import { drawPanel } from './widgets.ts'

export { CARD_FRAME_STYLES, type CardFrameStyle } from '../card-frames.ts'

/** Draws a framed card panel whose border & pixel corner badges reflect the trainer's earned season frame. */
export function drawFramedPanel(
  scene: BaseScene,
  x: number,
  y: number,
  w: number,
  h: number,
  frame: CardFrameId = 'default',
) {
  const style = CARD_FRAME_STYLES[frame] ?? CARD_FRAME_STYLES.default
  const g = scene.add.graphics()
  drawPanel(g, x, y, w, h, style.bg, style.outer)
  if (frame !== 'default') {
    g.lineStyle(2, style.inner).strokeRoundedRect(x + 3, y + 3, w - 6, h - 6, 4)
    const corners = [
      [x + 4, y + 4],
      [x + w - 12, y + 4],
      [x + 4, y + h - 12],
      [x + w - 12, y + h - 12],
    ] as const
    g.fillStyle(style.outer)
    for (const [cx, cy] of corners) g.fillRect(cx, cy, 8, 8)
    g.fillStyle(style.accent)
    for (const [cx, cy] of corners) g.fillRect(cx + 2, cy + 2, 4, 4)
  }
  return g
}
