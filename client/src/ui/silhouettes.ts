import { familyGenome, type Element, type FamilyKey } from '@qrm/shared'
import { app } from '../app.ts'
import { monsterImage } from '../art/monsters.ts'
import { WIDTH, type BaseScene } from './base.ts'
import { COLORS, panel } from './widgets.ts'

const PER_ROW = 4
const CELL = 80

/** The families that can show up: in colour once caught, a dark shape until then. Returns the height used. */
export function familyRow(scene: BaseScene, y: number, families: ReadonlyArray<{ element: Element; family: number }>): number {
  const shown = families.slice(0, PER_ROW * 2)
  const rows = Math.ceil(shown.length / PER_ROW)
  const height = rows * CELL + 12
  panel(scene, 10, y, WIDTH - 20, height, COLORS.panel)
  shown.forEach(({ element, family }, index) => {
    const row = Math.floor(index / PER_ROW)
    const inRow = Math.min(PER_ROW, shown.length - row * PER_ROW)
    const x = WIDTH / 2 + ((index % PER_ROW) - (inRow - 1) / 2) * CELL
    const sprite = monsterImage(scene, x, y + 8 + (row + 1) * CELL - 6, familyGenome(element, family), 1, 2.2).setDepth(1)
    if (!app.player?.families[`${element}-${family}` as FamilyKey]) sprite.setTintFill(0x2a2440)
  })
  return height
}
