import { moveOf, speciesOf, type Element, type Genome, type MoveId, type Stats } from '@qrm/shared'
import { getLanguage, t } from '../i18n.ts'
import type { BaseScene } from './base.ts'
import { COLORS, label } from './widgets.ts'

export const ELEMENT_COLORS: Record<Element | 'none', number> = {
  fire: 0xe8553a,
  water: 0x3f8fe0,
  electric: 0xe0a800,
  wood: 0x4aa050,
  none: 0x857c98,
}

export function chip(scene: BaseScene, x: number, y: number, text: string, color: number) {
  const body = label(scene, x + 6, y + 1, text, { size: 12, color: 0xffffff })
  const back = scene.add.graphics()
  back.fillStyle(color).fillRoundedRect(x, y, body.width + 12, body.height + 2, 4)
  scene.children.moveBelow(back as Phaser.GameObjects.GameObject, body)
  return [back, body] as const
}

export function elementChip(scene: BaseScene, x: number, y: number, genome: Genome) {
  const { element } = speciesOf(genome)
  return chip(scene, x, y, t(`element_${element}`), ELEMENT_COLORS[element])
}

export const moveName = (id: MoveId) => moveOf(id).name[getLanguage()]

export const statLine = (stats: Stats) =>
  (['hp', 'atk', 'def', 'spd'] as const).map((key) => `${t(`stat_${key}`)} ${stats[key]}`)

export const rarityColor = (genome: Genome) =>
  ({ common: COLORS.grey, rare: COLORS.blue, epic: 0x8a52c8, legendary: 0xd09a10 })[speciesOf(genome).rarity]
