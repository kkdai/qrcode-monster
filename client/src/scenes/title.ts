import { LANGUAGES, createRng, randomGenome, type Language } from '@qrm/shared'
import { app } from '../app.ts'
import { monsterImage, shadowTexture } from '../art/monsters.ts'
import { sound } from '../audio.ts'
import { getLanguage, t } from '../i18n.ts'
import { BOTTOM, BaseScene, EXTRA, SAFE, WIDTH } from '../ui/base.ts'
import { choose, say } from '../ui/dialog.ts'
import { finishRestoredUi, runRestoreFlow } from '../ui/restore.ts'
import { backdrop, fadeIn, goTo, loading, muteButton } from '../ui/screen.ts'
import { errorText } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { COLORS, button, label, squeeze } from '../ui/widgets.ts'

const NAMES: Record<Language, string> = { 'zh-TW': '中文', en: 'English', ja: '日本語' }

export class TitleScene extends BaseScene {
  private signedIn = false

  constructor() {
    super('title')
  }

  create(data: { signedIn?: boolean }) {
    this.signedIn = data.signedIn ?? this.signedIn
    fadeIn(this)
    backdrop(this, 0x4a3a86, 0x1c1538)
    sound.music('town')
    // The logo and the creatures share the slack; the buttons stay by the bottom edge.
    const logoY = SAFE.top + Math.round(EXTRA * 0.3)
    const floor = SAFE.top + 392 + Math.round(EXTRA * 0.6)
    this.finder(WIDTH / 2, logoY + 168)
    label(this, WIDTH / 2, logoY + 104, 'QR CODE', { size: 36, color: 0xffffff, align: 'center', stroke: COLORS.ink })
    const logo = label(this, WIDTH / 2, logoY + 158, 'MONSTER', { size: 48, color: COLORS.gold, align: 'center', stroke: COLORS.ink })
    this.tweens.add({ targets: logo, y: logoY + 164, yoyo: true, repeat: -1, duration: 1200, ease: 'Sine.inOut' })
    if (this.signedIn) {
      label(this, WIDTH / 2, logoY + 248, t('subtitle'), { size: 14, color: 0xcfc6ff, align: 'center' })
    } else {
      const sub1 = label(this, WIDTH / 2, logoY + 234, t('subtitleLine1'), { size: 14, color: 0xffffff, align: 'center' })
      if (sub1.width > 224) squeeze(sub1, 224)
      const sub2 = label(this, WIDTH / 2, logoY + 260, t('subtitleLine2'), { size: 12, color: 0xcfc6ff, align: 'center' })
      if (sub2.width > 328) squeeze(sub2, 328)
    }

    const rng = createRng(Date.now())
    shadowTexture(this)
    ;[70, 180, 290].forEach((x, index) => {
      const y = index === 1 ? floor : floor - 14
      this.add.image(x, y, 'shadow').setScale(2)
      const monster = monsterImage(this, x, y, randomGenome(rng), index === 1 ? 25 : 10, 2)
      this.tweens.add({ targets: monster, scaleY: 1.94, scaleX: 2.05, yoyo: true, repeat: -1, duration: 700 + index * 130 })
    })

    if (this.signedIn) {
      button(this, {
        id: 'start',
        x: 80,
        y: BOTTOM - 210,
        w: 200,
        h: 60,
        size: 20,
        fill: COLORS.accent,
        color: 0xffffff,
        text: t('continue'),
        onPress: () => goTo(this, 'town'),
      })
    } else {
      button(this, {
        id: 'start',
        x: 60,
        y: BOTTOM - 224,
        w: 240,
        h: 56,
        size: 20,
        fill: COLORS.accent,
        color: 0xffffff,
        text: t('start'),
        onPress: () => goTo(this, 'intro'),
      })
      button(this, {
        id: 'restore',
        x: 60,
        y: BOTTOM - 156,
        w: 240,
        h: 48,
        size: 14,
        fill: COLORS.panel,
        text: t('restoreProgress'),
        onPress: () => goTo(this, 'scan', { mode: 'restore' }),
      })
    }
    const langY = this.signedIn ? BOTTOM - 118 : BOTTOM - 96
    LANGUAGES.forEach((language, index) => {
      button(this, {
        id: `lang-${language}`,
        x: 27 + index * 106,
        y: langY,
        w: 94,
        h: 48,
        size: 14,
        fill: language === getLanguage() ? COLORS.gold : COLORS.panel,
        text: NAMES[language],
        onPress: () => {
          app.chooseLanguage(language)
          this.scene.restart({})
        },
      })
    })
    muteButton(this, WIDTH - 56, SAFE.top + 8)
    void this.handleStartupBackup()
  }

  private async handleStartupBackup() {
    if (app.pendingRestoreFailed) {
      app.pendingRestoreFailed = false
      await say(this, t('e_backup_invalid'))
      if (!this.scene.isActive()) return
    }
    if (this.signedIn && app.hasPendingRestore()) {
      const resume = await choose(this, t('pendingRestoreAsk'), [
        { id: 'yes', text: t('pendingRestoreContinue'), value: true, fill: COLORS.gold },
        { id: 'cancel', text: t('no'), value: false },
      ])
      if (!this.scene.isActive()) return
      if (!resume) {
        app.discardPendingRestore()
      } else {
        const close = this.openModal()
        const stop = loading(this, t('restoring'))
        try {
          const pending = await app.finishPendingRestore()
          stop()
          close()
          if (pending === 'restored') {
            sound.play('heal')
            await finishRestoredUi(this)
            return
          }
          if (pending === 'invalid') await say(this, t('e_backup_invalid'))
        } catch (error) {
          stop()
          close()
          await say(this, errorText(error instanceof ApiError ? error.code : 'network'))
        }
        if (!this.scene.isActive()) return
      }
    }
    const incoming = app.takeIncomingBackup()
    if (!incoming) return
    if (incoming.kind === 'broken') await say(this, t('backupBroken'))
    else await runRestoreFlow(this, incoming.card)
  }

  /** The three corner squares of a QR code, framing the logo. */
  private finder(x: number, y: number) {
    const g = this.add.graphics()
    for (const [dx, dy] of [[-150, -104], [118, -104], [-150, 60]] as const) {
      g.fillStyle(0xffffff, 0.9).fillRect(x + dx, y + dy, 32, 32)
      g.fillStyle(COLORS.ink).fillRect(x + dx + 5, y + dy + 5, 22, 22)
      g.fillStyle(0xffffff, 0.9).fillRect(x + dx + 10, y + dy + 10, 12, 12)
    }
  }
}
