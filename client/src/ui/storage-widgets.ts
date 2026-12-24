import type Phaser from 'phaser'
import { ELEMENTS, monsterName, type MonsterSave, type PartyPreset, type Shards } from '@qrm/shared'
import { getLanguage, t } from '../i18n.ts'
import { ELEMENT_COLORS } from './monster-info.ts'
import { COLORS, label, panel } from './widgets.ts'

export const displayNameOf = (monster: MonsterSave) =>
  monster.nickname ?? monsterName(monster.genome, monster.level, getLanguage())

export const presetTitle = (preset: PartyPreset, index: number) =>
  preset.name || t('presetDefault', { n: index + 1 })

/** Formats non-zero shard gains in element order. */
export function formatShards(shards: Shards): string {
  const parts: string[] = []
  for (const element of ELEMENTS) {
    const count = shards[element]
    if (count > 0) parts.push(t('shardItem', { el: t(`element_${element}`), n: count }))
  }
  return parts.join(t('listComma'))
}

/** Draws a crisp 12x14 pixel padlock so badges never depend on emoji font metrics. */
export function drawLockIcon(g: Phaser.GameObjects.Graphics, x: number, y: number, locked = true) {
  const bodyColor = locked ? COLORS.gold : COLORS.grey
  g.fillStyle(COLORS.ink)
  g.fillRect(x + 2, y, 8, 6)
  g.fillRect(x, y + 5, 12, 9)
  g.fillStyle(COLORS.panel)
  g.fillRect(x + 4, y + 2, 4, 3)
  g.fillStyle(bodyColor)
  g.fillRect(x + 2, y + 7, 8, 5)
  g.fillStyle(COLORS.ink)
  g.fillRect(x + 5, y + 8, 2, 3)
}

/** Draws a 16x16 pixel checkbox for batch selection. */
export function drawCheckBox(g: Phaser.GameObjects.Graphics, x: number, y: number, checked: boolean) {
  g.fillStyle(COLORS.ink).fillRect(x, y, 16, 16)
  g.fillStyle(checked ? COLORS.gold : 0xffffff).fillRect(x + 2, y + 2, 12, 12)
  if (checked) {
    g.fillStyle(COLORS.ink)
    g.fillRect(x + 4, y + 8, 2, 2)
    g.fillRect(x + 6, y + 10, 2, 2)
    g.fillRect(x + 8, y + 8, 2, 2)
    g.fillRect(x + 10, y + 6, 2, 2)
    g.fillRect(x + 12, y + 4, 2, 2)
  }
}

/** Renders the 4-element pixel shard bar, with an optional line under it. */
export function drawShardStrip(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  shards: Shards,
  note?: string,
): Array<{ destroy(): void }> {
  const created: Array<{ destroy(): void }> = []
  const bg = panel(scene, x, y, w, note ? 54 : 32, 0x22203a, COLORS.ink)
  created.push(bg)

  const colW = Math.floor((w - 16) / ELEMENTS.length)
  const dots = scene.add.graphics()
  created.push(dots)
  ELEMENTS.forEach((element, i) => {
    const cx = x + 12 + i * colW
    dots.fillStyle(ELEMENT_COLORS[element]).fillRect(cx, y + 10, 10, 10)
    dots.lineStyle(1, 0xffffff, 0.4).strokeRect(cx, y + 10, 10, 10)
    created.push(label(scene, cx + 14, y + 7, `${t(`element_${element}`)} ${shards[element]}`, { size: 14, color: 0xffffff }))
  })
  if (note) created.push(label(scene, x + w / 2, y + 31, note, { size: 14, color: 0xffe08a, align: 'center' }))
  return created
}
