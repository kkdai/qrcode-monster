import { TOTAL_FAMILIES, dayOf, dexTitleOf, formatCardName, seasonTierDef, type PublicCard } from '@qrm/shared'
import { app } from '../app.ts'
import { monsterImage } from '../art/monsters.ts'
import { sound } from '../audio.ts'
import { cardUrl, renderTrainerCard } from '../card.ts'
import { errorText, getLanguage, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BOTTOM, BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { drawFramedPanel } from '../ui/card-frame.ts'
import { confirm, say, toast } from '../ui/dialog.ts'
import { canvasToBlob, saveImage, showImageOverlay } from '../ui/save-image.ts'
import { backdrop, fadeIn, goTo, header, loading } from '../ui/screen.ts'
import { COLORS, button, label, panel } from '../ui/widgets.ts'

/** Trainer's own public card management: preview, disclosure, PNG export, pause toggle, and code rotation. */
export class MyCardScene extends BaseScene {
  private card: PublicCard | null = null
  private busy = false
  private previewing = false
  private parts: Array<{ destroy(): void }> = []

  constructor() {
    super('my-card')
  }

  create(data?: { toastMsg?: string }) {
    fadeIn(this)
    this.card = null
    this.busy = false
    this.previewing = false
    this.parts = []
    backdrop(this, 0x2a3c74, 0x121530)
    header(this, t('trainerCard'), () => this.leave())
    if (!app.player) {
      goTo(this, 'title', { signedIn: false })
      return
    }
    void this.fetchCard(data?.toastMsg)
  }

  private leave() {
    if (this.busy) return
    if (this.previewing) {
      this.previewing = false
      this.drawOverview()
      return
    }
    goTo(this, 'menu')
  }

  private clearParts() {
    for (const part of this.parts.splice(0)) part.destroy()
  }

  private async fetchCard(toastMsg?: string) {
    this.busy = true
    const stop = loading(this)
    try {
      this.card = await app.ensureMyCard()
      stop()
      this.busy = false
      if (!this.scene.isActive()) return
      this.drawOverview()
      if (toastMsg) toast(this, toastMsg)
    } catch (error) {
      stop()
      this.busy = false
      if (!this.scene.isActive()) return
      await say(this, errorText(error instanceof ApiError ? error.code : 'network'))
      goTo(this, 'menu')
    }
  }

  private drawOverview() {
    this.clearParts()
    const player = app.player!
    const card = this.card!
    const lang = getLanguage()
    const displayName = formatCardName(card.name, card.fallbackCode, lang)

    const top = SAFE.top + 60
    let curY = top + 10
    const nameLbl = label(this, 22, curY, displayName, { size: 16, wrap: WIDTH - 44 }).setDepth(1)
    curY += nameLbl.height + 4

    const extraLabels: Phaser.GameObjects.Text[] = []
    const titles: string[] = []
    if (card.seasonTitle) titles.push(seasonTierDef(card.seasonTitle).title[lang])
    if (card.heroTitle) titles.push(t('heroTitle'))
    const dexTitle = dexTitleOf(card.dexCount)?.[lang]
    if (dexTitle) titles.push(dexTitle)
    if (titles.length > 0) {
      const titleLbl = label(this, 22, curY, titles.join(' ・ '), { size: 14, color: 0x8a6400, wrap: WIDTH - 44 }).setDepth(1)
      extraLabels.push(titleLbl)
      curY += titleLbl.height + 4
    } else if (!card.name) {
      const maskLbl = label(this, 22, curY, t('cardMaskedNote', { name: displayName }), {
        size: 14,
        color: COLORS.red,
        wrap: WIDTH - 44,
      }).setDepth(1)
      extraLabels.push(maskLbl)
      curY += maskLbl.height + 4
    }

    const dexLbl = label(this, 22, curY, t('cardDexLine', { n: card.dexCount, total: TOTAL_FAMILIES }), {
      size: 14,
      color: 0x3f5f8a,
    }).setDepth(1)
    curY += dexLbl.height + 4

    // Party showcase (up to 3 sprites).
    const spriteBottom = curY + 68
    const sprites: Phaser.GameObjects.Image[] = []
    const count = Math.max(1, card.party.length)
    const span = Math.floor((WIDTH - 48) / count)
    card.party.forEach((member, i) => {
      const cx = 24 + span * i + Math.floor(span / 2)
      sprites.push(monsterImage(this, cx, spriteBottom, member.genome, member.level, 1.35).setDepth(1))
    })

    const today = dayOf(Date.now())
    const def = player.card.defense.day === today ? player.card.defense : { challenges: 0, holds: 0, coins: 0 }
    const defLbl = label(
      this,
      WIDTH / 2,
      spriteBottom + 6,
      t('cardDefenseLine', { c: def.challenges, h: def.holds, coins: def.coins }),
      { size: 14, color: 0x4a4262, align: 'center', wrap: WIDTH - 40 },
    ).setDepth(1)

    const previewH = spriteBottom + 6 + defLbl.height + 10 - top
    const previewBox = drawFramedPanel(this, 10, top, WIDTH - 20, previewH, card.frame ?? 'default')
    this.parts.push(previewBox, nameLbl, ...extraLabels, dexLbl, ...sprites, defLbl)

    // Public disclosure note shown before generating a card PNG.
    const noticeY = top + previewH + 8
    const noticeText = label(this, 22, noticeY + 8, t('cardPublicNotice'), { size: 14, wrap: WIDTH - 44 }).setDepth(1)
    const noticeH = Math.max(54, noticeText.height + 16)
    const noticeBox = panel(this, 10, noticeY, WIDTH - 20, noticeH, 0xfff3d0)
    this.parts.push(noticeBox, noticeText)

    const btnTop = noticeY + noticeH + 8
    const paused = player.card.paused
    const blockedCount = player.card.blockedCount

    this.parts.push(
      button(this, {
        id: 'make-card-img',
        x: 16,
        y: btnTop,
        w: WIDTH - 32,
        h: 50,
        size: 16,
        fill: COLORS.gold,
        text: t('cardMakeImage'),
        onPress: () => void this.generateImage(),
      }),
      button(this, {
        id: 'copy-card-link',
        x: 16,
        y: btnTop + 56,
        w: 160,
        h: 48,
        size: 14,
        text: t('cardCopyLink'),
        onPress: () => void this.copyLink(),
      }),
      button(this, {
        id: 'toggle-pause',
        x: 184,
        y: btnTop + 56,
        w: 160,
        h: 48,
        size: 14,
        fill: paused ? COLORS.gold : COLORS.panel,
        text: t(paused ? 'cardPauseOn' : 'cardPauseOff'),
        onPress: () => void this.togglePause(),
      }),
      button(this, {
        id: 'rotate-card',
        x: 16,
        y: btnTop + 110,
        w: 160,
        h: 48,
        size: 14,
        fill: 0xffe0d0,
        text: t('cardRotateBtn'),
        onPress: () => void this.rotate(),
      }),
      button(this, {
        id: 'unblock-all',
        x: 184,
        y: btnTop + 110,
        w: 160,
        h: 48,
        size: 14,
        fill: blockedCount > 0 ? 0xffd8d8 : COLORS.panel,
        enabled: blockedCount > 0,
        text: t('cardUnblockAllBtn'),
        onPress: () => void this.unblockAll(),
      }),
    )
  }

  private async generateImage() {
    if (this.busy || !this.card) return
    this.busy = true
    const close = this.openModal()
    const stop = loading(this)
    try {
      const canvas = renderTrainerCard(this.card, location.origin)
      const blob = await canvasToBlob(canvas)
      stop()
      close()
      this.busy = false
      sound.play('heal')
      this.drawImagePreview(blob, `qrm-card-${dayOf(Date.now())}.png`)
    } catch {
      stop()
      close()
      this.busy = false
      toast(this, t('e_generic'))
    }
  }

  private drawImagePreview(blob: Blob, filename: string) {
    this.clearParts()
    this.previewing = true
    const top = SAFE.top + 66
    const footerTop = BOTTOM - 118
    const availH = Math.max(240, footerTop - top - 8)
    const cardH = Math.min(410, availH)
    const cardW = Math.round((cardH * 4) / 5)
    const cardX = Math.round((WIDTH - cardW) / 2)
    const cardY = top + Math.round((availH - cardH) / 2)

    const preview = showImageOverlay(this, blob, { x: cardX, y: cardY, w: cardW, h: cardH }, t('trainerCard'))
    const hint = label(this, WIDTH / 2, footerTop, t('shareSaveHint'), {
      size: 14,
      color: 0xcfc6ff,
      align: 'center',
      wrap: WIDTH - 32,
    })
    const saveButton = button(this, {
      id: 'save-card',
      x: 24,
      y: BOTTOM - 68,
      w: WIDTH - 48,
      h: 54,
      size: 16,
      fill: COLORS.gold,
      text: t('cardSaveImage'),
      onPress: async () => {
        const result = await saveImage(blob, filename, { title: 'QR Code Monster' })
        if (result !== 'cancelled') hint.setText(t('cardSaved')).setColor('#8fffb0')
      },
    })
    this.parts.push(preview, hint, saveButton)
  }

  private async copyLink() {
    if (!this.card) return
    const url = cardUrl(this.card.cardId, location.origin)
    try {
      await navigator.clipboard.writeText(url)
      toast(this, t('copied'))
    } catch {
      toast(this, url)
    }
  }

  private async togglePause() {
    if (this.busy || !app.player) return
    const next = !app.player.card.paused
    this.busy = true
    try {
      await app.setCardPaused(next)
      this.busy = false
      this.drawOverview()
      toast(this, t(next ? 'cardPausedToast' : 'cardResumedToast'))
    } catch (error) {
      this.busy = false
      toast(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }

  private async rotate() {
    if (this.busy) return
    if (!(await confirm(this, t('cardRotateAsk')))) return
    this.busy = true
    try {
      this.card = await app.rotateMyCard()
      this.busy = false
      this.drawOverview()
      toast(this, t('cardRotatedToast'))
    } catch (error) {
      this.busy = false
      toast(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }

  private async unblockAll() {
    if (this.busy || !app.player || app.player.card.blockedCount <= 0) return
    if (!(await confirm(this, t('cardUnblockAllAsk', { n: app.player.card.blockedCount })))) return
    this.busy = true
    try {
      await app.unblockAllCards()
      this.busy = false
      this.drawOverview()
      toast(this, t('cardUnblockedAllToast'))
    } catch (error) {
      this.busy = false
      toast(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }
}
