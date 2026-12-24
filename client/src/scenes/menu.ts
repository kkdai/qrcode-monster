import { dexCounts, dexTitleOf } from '@qrm/shared'
import { app } from '../app.ts'
import { monsterImage, shadowTexture } from '../art/monsters.ts'
import { heroTitle } from '../hero.ts'
import { getLanguage, t } from '../i18n.ts'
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
    // Both kinds of title get their own labelled line under the summary, so neither hides the other.
    const hero = heroTitle(player)
    const dex = dexTitleOf(dexCounts(player.families).base)?.[getLanguage()]
    const titles = [hero ? t('heroTitleLine', { title: hero }) : null, dex ? t('dexTitleLine', { title: dex }) : null].filter((line): line is string => line !== null)
    const extra = titles.length * 24
    panel(this, 12, top, WIDTH - 24, 176 + extra)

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

    titles.forEach((line, index) => label(this, WIDTH / 2, top + 134 + index * 24, line, { size: 14, color: 0x8a6400, align: 'center' }))

    const status = t(player.hasBackup ? 'backupDone' : 'backupNone')
    label(this, WIDTH / 2, top + 138 + extra, t('backupStatus', { status }), {
      size: 14,
      color: player.hasBackup ? COLORS.green : COLORS.accent,
      align: 'center',
    })

    // Item list starts below the summary card, leaving room underneath for future entries.
    button(this, {
      id: 'raid',
      x: 24,
      y: top + 184 + extra,
      w: WIDTH - 48,
      h: 48,
      size: 16,
      fill: 0xe6d4ff,
      text: t('raidTitle'),
      onPress: () => goTo(this, 'raid'),
    })

    button(this, {
      id: 'trainer-card',
      x: 24,
      y: top + 238 + extra,
      w: WIDTH - 48,
      h: 48,
      size: 16,
      fill: COLORS.gold,
      text: t('trainerCard'),
      onPress: () => goTo(this, 'my-card'),
    })

    button(this, {
      id: 'friends',
      x: 24,
      y: top + 292 + extra,
      w: WIDTH - 48,
      h: 48,
      size: 16,
      fill: 0xdcf0ff,
      text: t('friendsMenuBtn', { n: player.friends.count }),
      onPress: () => goTo(this, 'friends'),
    })

    button(this, {
      id: 'routes',
      x: 24,
      y: top + 400 + extra,
      w: (WIDTH - 54) / 2,
      h: 48,
      size: 14,
      fill: 0xd8f0e0,
      text: t('routesTitle'),
      onPress: () => goTo(this, 'routes'),
    })

    button(this, {
      id: 'festival',
      x: WIDTH / 2 + 3,
      y: top + 400 + extra,
      w: (WIDTH - 54) / 2,
      h: 48,
      size: 14,
      fill: 0xffe0d0,
      text: t('festivalTitle'),
      onPress: () => goTo(this, 'festival'),
    })

    const backupButton = button(this, {
      id: 'backup',
      x: 24,
      y: top + 346 + extra,
      w: WIDTH - 48,
      h: 48,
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
