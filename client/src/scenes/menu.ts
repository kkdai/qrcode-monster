import { app } from '../app.ts'
import { monsterImage, shadowTexture } from '../art/monsters.ts'
import { t } from '../i18n.ts'
import { BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { backdrop, fadeIn, goTo, header } from '../ui/screen.ts'
import { COLORS, button, label, panel } from '../ui/widgets.ts'

/** Trainer overview and account utilities, leaving vertical room for future menu entries. */
export class MenuScene extends BaseScene {
  constructor() {
    super('menu')
  }

  create() {
    fadeIn(this)
    backdrop(this)
    header(this, t('menuTitle'), () => goTo(this, 'town'))

    const player = app.player
    if (!player) {
      goTo(this, 'title', { signedIn: false })
      return
    }

    const count = Object.keys(player.monsters).length
    const top = SAFE.top + 68
    panel(this, 12, top, WIDTH - 24, 176)

    const lead = player.monsters[player.party[0]!]
    if (lead) {
      shadowTexture(this)
      this.add.image(66, top + 114, 'shadow').setScale(2.1)
      monsterImage(this, 66, top + 114, lead.genome, lead.level, 2)
    }

    const infoX = 122
    label(this, infoX, top + 16, player.name, { size: 16 })
    label(this, infoX, top + 44, t('coins', { n: player.coins }), { size: 14, color: 0x8a6400 })
    label(this, infoX, top + 70, t('monsterCount', { n: count }), { size: 14 })
    label(this, infoX, top + 96, t('record', { w: player.pvp.wins, l: player.pvp.losses }), { size: 14 })

    const divider = this.add.graphics()
    divider.fillStyle(COLORS.panelShade).fillRect(24, top + 126, WIDTH - 48, 2)

    const status = t(player.hasBackup ? 'backupDone' : 'backupNone')
    label(this, WIDTH / 2, top + 138, t('backupStatus', { status }), {
      size: 14,
      color: player.hasBackup ? COLORS.green : COLORS.accent,
      align: 'center',
    })

    // Item list starts below the summary card, leaving room underneath for future entries.
    const backupButton = button(this, {
      id: 'backup',
      x: 24,
      y: top + 194,
      w: WIDTH - 48,
      h: 56,
      size: 16,
      text: t('backupCard'),
      onPress: () => goTo(this, 'backup'),
    })
    if (!player.hasBackup && count >= 3) {
      const dot = this.add.graphics()
      dot.fillStyle(COLORS.ink).fillCircle(WIDTH - 68, 16, 6)
      dot.fillStyle(COLORS.accent).fillCircle(WIDTH - 68, 16, 4)
      backupButton.container.add(dot)
    }
  }
}
