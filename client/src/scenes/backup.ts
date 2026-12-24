import { dayOf } from '@qrm/shared'
import { app } from '../app.ts'
import { sound } from '../audio.ts'
import { renderBackupCard } from '../backup.ts'
import { errorText, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BOTTOM, BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { choose, say } from '../ui/dialog.ts'
import { canvasToBlob, saveImage, showImageOverlay } from '../ui/save-image.ts'
import { backdrop, fadeIn, goTo, header, loading } from '../ui/screen.ts'
import { COLORS, button, label, panel } from '../ui/widgets.ts'

export class BackupScene extends BaseScene {
  private from: 'menu' | 'town' = 'menu'
  private busy = false
  private previewing = false
  private saved = false
  private previewImg: HTMLImageElement | null = null
  private parts: Array<{ destroy(): void }> = []

  constructor() {
    super('backup')
  }

  create(data?: { from?: 'menu' | 'town' }) {
    fadeIn(this)
    this.from = data?.from === 'town' ? 'town' : 'menu'
    this.busy = false
    this.previewing = false
    this.saved = false
    this.previewImg = null
    this.parts = []
    backdrop(this)
    header(this, t('backupCard'), () => void this.leave())
    if (!app.player) {
      goTo(this, 'title', { signedIn: false })
      return
    }
    this.drawExplain()
  }

  private async leave() {
    if (this.busy) return
    if (!this.previewing || this.saved) {
      goTo(this, this.from)
      return
    }
    // Hide the DOM <img> overlay while the canvas confirmation dialog is visible.
    if (this.previewImg) this.previewImg.style.visibility = 'hidden'
    const leaveNow = await choose(this, t('backupLeaveAsk'), [
      { id: 'leave', text: t('backupLeaveDone'), value: true },
      { id: 'cancel', text: t('backupLeaveStay'), value: false, fill: COLORS.gold },
    ])
    if (leaveNow) {
      goTo(this, this.from)
      return
    }
    if (this.previewImg) this.previewImg.style.visibility = ''
  }

  private clearParts() {
    for (const part of this.parts.splice(0)) part.destroy()
  }

  private drawExplain() {
    this.clearParts()
    const player = app.player!
    let y = SAFE.top + 74

    const explainText = label(this, 28, y + 14, t('backupExplain'), { size: 14, wrap: WIDTH - 56 })
    const explainH = Math.max(76, explainText.height + 28)
    const explainBox = panel(this, 14, y, WIDTH - 28, explainH)
    explainText.setDepth(1)
    this.parts.push(explainBox, explainText)
    y += explainH + 14

    const warnText = label(this, 28, y + 14, t('backupSecretWarn'), { size: 14, color: 0xffffff, wrap: WIDTH - 56 })
    const warnH = Math.max(68, warnText.height + 28)
    const warnBox = panel(this, 14, y, WIDTH - 28, warnH, COLORS.red)
    warnText.setDepth(1)
    this.parts.push(warnBox, warnText)
    y += warnH + 14

    if (player.hasBackup) {
      const replaceText = label(this, 28, y + 14, t('backupReplaceWarn'), { size: 14, wrap: WIDTH - 56 })
      const replaceH = Math.max(68, replaceText.height + 28)
      const replaceBox = panel(this, 14, y, WIDTH - 28, replaceH, 0xfff0b8)
      replaceText.setDepth(1)
      this.parts.push(replaceBox, replaceText)
    }

    this.parts.push(
      button(this, {
        id: 'create-backup',
        x: 24,
        y: BOTTOM - 78,
        w: WIDTH - 48,
        h: 58,
        size: 16,
        fill: COLORS.gold,
        text: t(player.hasBackup ? 'remakeBackup' : 'makeBackup'),
        onPress: () => void this.generate(),
      }),
    )
  }

  private async generate() {
    if (this.busy || !app.player) return
    this.busy = true
    const close = this.openModal()
    const stop = loading(this, t('makingBackup'))
    try {
      const card = await app.createBackup()
      const now = Date.now()
      const canvas = renderBackupCard(app.player, card, now)
      const blob = await canvasToBlob(canvas)
      stop()
      close()
      sound.play('heal')
      this.drawPreview(blob, `qrm-backup-${dayOf(now)}.png`)
    } catch (error) {
      stop()
      close()
      await say(this, errorText(error instanceof ApiError ? error.code : 'network'))
    } finally {
      this.busy = false
    }
  }

  private drawPreview(blob: Blob, filename: string) {
    this.clearParts()
    this.previewing = true
    this.saved = false
    const top = SAFE.top + 68
    const footerTop = BOTTOM - 118
    const availH = Math.max(240, footerTop - top - 8)
    const cardH = Math.min(414, availH)
    const cardW = Math.round((cardH * 2) / 3)
    const cardX = Math.round((WIDTH - cardW) / 2)
    const cardY = top + Math.round((availH - cardH) / 2)

    const preview = showImageOverlay(this, blob, { x: cardX, y: cardY, w: cardW, h: cardH }, t('backupCard'))
    this.previewImg = preview.img
    const hint = label(this, WIDTH / 2, footerTop, t('backupSaveHint'), {
      size: 14,
      color: 0xcfc6ff,
      align: 'center',
      wrap: WIDTH - 32,
    })
    const saveButton = button(this, {
      id: 'save-backup',
      x: 24,
      y: BOTTOM - 68,
      w: WIDTH - 48,
      h: 54,
      size: 16,
      fill: COLORS.gold,
      text: t('saveBackup'),
      onPress: async () => {
        const result = await saveImage(blob, filename, { title: 'QR Code Monster' })
        if (result !== 'cancelled') {
          this.saved = true
          hint.setText(t('backupSaved')).setColor('#8fffb0')
        }
      },
    })
    this.parts.push(preview, hint, saveButton)
  }
}
