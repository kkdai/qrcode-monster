import { MAX_PARTY, PRESET_COUNT, type MonsterSave, type PartyPreset } from '@qrm/shared'
import { app } from '../app.ts'
import { monsterImage } from '../art/monsters.ts'
import { errorText, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { toast } from '../ui/dialog.ts'
import { prompt } from '../ui/input.ts'
import { backdrop, fadeIn, goTo, header } from '../ui/screen.ts'
import { displayNameOf, presetTitle } from '../ui/storage-widgets.ts'
import { COLORS, button, label, panel } from '../ui/widgets.ts'

const CURRENT_Y = SAFE.top + 64
const CARDS_TOP = SAFE.top + 114
const CARD_H = 166
const CARD_GAP = 8

function shortName(name: string, maxUnits = 8): string {
  let units = 0
  const out: string[] = []
  for (const ch of name) {
    const w = ch.charCodeAt(0) > 0x7f ? 2 : 1
    if (units + w > maxUnits) return `${out.slice(0, Math.max(1, out.length - 1)).join('')}…`
    units += w
    out.push(ch)
  }
  return name
}

/** Three named party presets: save current party, rename, clear, or one-tap apply. */
export class PresetsScene extends BaseScene {
  constructor() {
    super('presets')
  }

  create(data?: { toastMsg?: string }) {
    fadeIn(this)
    backdrop(this, 0x2f5a6b, 0x122030)
    header(this, t('presets'), () => goTo(this, 'party'))

    const player = app.player
    if (!player) {
      goTo(this, 'town')
      return
    }

    this.drawCurrentBar()
    for (let slot = 0; slot < PRESET_COUNT; slot++) {
      this.drawPresetCard(slot, player.presets[slot] ?? { name: '', ids: [] })
    }
    if (data?.toastMsg) toast(this, data.toastMsg)
  }

  private drawCurrentBar() {
    const player = app.player!
    panel(this, 8, CURRENT_Y, WIDTH - 16, 44, 0x223244, COLORS.ink)
    label(this, 16, CURRENT_Y + 13, t('currentParty'), { size: 14, color: 0xd8e8f8 })
    player.party.forEach((id, i) => {
      const monster = player.monsters[id]
      if (!monster) return
      const x = 96 + i * 82
      monsterImage(this, x + 16, CURRENT_Y + 38, monster.genome, monster.level, 0.72)
      label(this, x + 34, CURRENT_Y + 14, `Lv.${monster.level}`, { size: 14, color: 0xffffff })
    })
  }

  private drawPresetCard(slot: number, preset: PartyPreset) {
    const player = app.player!
    const y = CARDS_TOP + slot * (CARD_H + CARD_GAP)
    panel(this, 8, y, WIDTH - 16, CARD_H)

    const valid = preset.ids.filter((id) => Object.hasOwn(player.monsters, id))
    const missing = preset.ids.length - valid.length

    label(this, 18, y + 10, presetTitle(preset, slot), { size: 14 })
    const status =
      preset.ids.length === 0
        ? t('presetEmpty')
        : missing > 0
          ? t('presetMissing', { n: missing })
          : t('presetCount', { n: valid.length })
    label(this, 18, y + 32, status, {
      size: 14,
      color: missing > 0 ? COLORS.red : preset.ids.length === 0 ? 0x7a7488 : 0x5a5078,
    })

    button(this, {
      id: `preset-rename-${slot}`,
      x: 212,
      y: y + 6,
      w: 64,
      h: 48,
      size: 14,
      text: t('presetRename'),
      onPress: () => void this.renameSlot(slot, preset),
    })

    button(this, {
      id: `preset-clear-${slot}`,
      x: 280,
      y: y + 6,
      w: 64,
      h: 48,
      size: 14,
      text: t('presetClear'),
      fill: 0xffe0d0,
      enabled: preset.ids.length > 0,
      onPress: () => void this.clearSlot(slot),
    })

    // Preview up to 3 saved members; missing members are clearly marked instead of crashing.
    for (let i = 0; i < MAX_PARTY; i++) {
      const slotX = 16 + i * 111
      const slotY = y + 58
      const id = preset.ids[i]
      const monster: MonsterSave | undefined = id ? player.monsters[id] : undefined
      if (monster) {
        panel(this, slotX, slotY, 106, 48, 0xffffff, 0xc8bca0)
        monsterImage(this, slotX + 20, slotY + 42, monster.genome, monster.level, 0.72)
        label(this, slotX + 38, slotY + 6, `Lv.${monster.level}`, { size: 14 })
        label(this, slotX + 38, slotY + 25, shortName(displayNameOf(monster)), { size: 14, color: 0x5a5078 })
      } else if (id) {
        panel(this, slotX, slotY, 106, 48, 0xffdfdf, COLORS.red)
        label(this, slotX + 53, slotY + 15, t('presetSlotMissing'), { size: 14, color: COLORS.red, align: 'center' })
      } else {
        panel(this, slotX, slotY, 106, 48, COLORS.panelShade, 0xc8bca0)
        label(this, slotX + 53, slotY + 15, '—', { size: 14, color: 0x8a8298, align: 'center' })
      }
    }

    button(this, {
      id: `preset-save-${slot}`,
      x: 16,
      y: y + 112,
      w: 160,
      h: 48,
      size: 14,
      text: t('presetSave'),
      onPress: () => void this.saveSlot(slot),
    })

    button(this, {
      id: `preset-apply-${slot}`,
      x: 184,
      y: y + 112,
      w: 160,
      h: 48,
      size: 14,
      text: t('presetApply'),
      fill: COLORS.gold,
      enabled: valid.length > 0,
      onPress: () => void this.applySlot(slot),
    })
  }

  private async saveSlot(slot: number) {
    try {
      await app.post(`/api/presets/${slot}/save`)
      this.scene.restart({ toastMsg: t('presetSaved') })
    } catch (error) {
      toast(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }

  private async renameSlot(slot: number, preset: PartyPreset) {
    const name = await prompt(this, t('presetRenameTitle'), {
      placeholder: t('presetNamePlaceholder'),
      maxLength: 12,
      value: preset.name,
      allowEmpty: true,
    })
    if (name === null) return
    try {
      await app.post(`/api/presets/${slot}/rename`, { name })
      this.scene.restart()
    } catch (error) {
      toast(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }

  private async clearSlot(slot: number) {
    try {
      await app.post(`/api/presets/${slot}/clear`)
      this.scene.restart({ toastMsg: t('presetCleared') })
    } catch (error) {
      toast(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }

  private async applySlot(slot: number) {
    try {
      const res = await app.applyPreset(slot)
      const toastMsg = res.missing > 0 ? t('presetAppliedMissing', { n: res.missing }) : t('presetApplied')
      this.scene.restart({ toastMsg })
    } catch (error) {
      toast(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }
}
