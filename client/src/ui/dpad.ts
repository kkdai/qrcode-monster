import type { Facing } from '../art/people.ts'
import { sound } from '../audio.ts'
import type { BaseScene, Target } from './base.ts'
import { COLORS, drawPanel, label } from './widgets.ts'

const SIZE = 48
const PADS: Array<[Facing, number, number, string]> = [
  ['up', 1, 0, '▲'],
  ['left', 0, 1, '◀'],
  ['right', 2, 1, '▶'],
  ['down', 1, 2, '▼'],
]

/** A virtual direction pad that keeps walking while held. */
export function dpad(scene: BaseScene, x: number, y: number, handlers: { hold(direction: Facing, down: boolean): void; tap(direction: Facing): void }) {
  for (const [direction, column, row, glyph] of PADS) {
    const left = x + column * SIZE
    const top = y + row * SIZE
    const g = scene.add.graphics()
    const draw = (pressed: boolean) => {
      g.clear()
      drawPanel(g, left, top, SIZE, SIZE, pressed ? COLORS.gold : COLORS.panel, COLORS.ink)
    }
    draw(false)
    label(scene, left + SIZE / 2, top + SIZE / 2, glyph, { size: 14, align: 'center' }).setOrigin(0.5)
    const target: Target = { id: `pad-${direction}`, x: left, y: top, w: SIZE, h: SIZE, enabled: () => true, press: () => handlers.tap(direction) }
    scene.addTarget(target)
    const zone = scene.add.zone(left + SIZE / 2, top + SIZE / 2, SIZE, SIZE).setInteractive()
    const release = () => {
      draw(false)
      handlers.hold(direction, false)
    }
    zone.on('pointerdown', () => {
      if (scene.isBlocked(target)) return
      sound.unlock()
      draw(true)
      handlers.hold(direction, true)
    })
    zone.on('pointerup', release)
    zone.on('pointerout', release)
  }
}
