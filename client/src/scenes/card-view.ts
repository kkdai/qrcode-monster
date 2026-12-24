import {
  REPORT_REASONS,
  TOTAL_FAMILIES,
  dexTitleOf,
  formatCardName,
  monsterName,
  type PublicCard,
  type ReportReason,
} from '@qrm/shared'
import { app } from '../app.ts'
import { monsterImage } from '../art/monsters.ts'
import { sound } from '../audio.ts'
import { errorText, getLanguage, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { choose, confirm, say, toast } from '../ui/dialog.ts'
import { encounterTransition } from '../ui/fx.ts'
import { backdrop, fadeIn, goTo, header, loading } from '../ui/screen.ts'
import { COLORS, button, label, panel } from '../ui/widgets.ts'

interface CardViewData {
  cardId?: string
  from?: 'town' | 'scan'
}

/** Displays another trainer's public card and lets the player challenge their Lv.25 clone, report, or block. */
export class CardViewScene extends BaseScene {
  private from: 'town' | 'scan' = 'town'
  private busy = false

  constructor() {
    super('card-view')
  }

  create(data?: CardViewData) {
    fadeIn(this)
    this.from = data?.from === 'scan' ? 'scan' : 'town'
    this.busy = false
    backdrop(this, 0x2a3c74, 0x121530)
    header(this, t('trainerCard'), () => goTo(this, this.from))

    if (!app.player) {
      goTo(this, 'title', { signedIn: false })
      return
    }

    let cardId = data?.cardId
    if (!cardId) {
      const incoming = app.takeIncomingCard()
      if (!incoming) {
        goTo(this, 'town')
        return
      }
      if (incoming.kind === 'broken') {
        void this.failUnavailable()
        return
      }
      cardId = incoming.cardId
    }

    void this.loadCard(cardId)
  }

  private async failUnavailable() {
    await say(this, t('e_card_unavailable'))
    if (this.scene.isActive()) goTo(this, this.from)
  }

  private async loadCard(cardId: string) {
    this.busy = true
    const stop = loading(this)
    try {
      const card = await app.getCard(cardId)
      stop()
      this.busy = false
      if (!this.scene.isActive()) return
      this.renderCard(card)
    } catch (error) {
      stop()
      this.busy = false
      if (!this.scene.isActive()) return
      await say(this, errorText(error instanceof ApiError ? error.code : 'network'))
      if (this.scene.isActive()) goTo(this, this.from)
    }
  }

  private renderCard(card: PublicCard) {
    const lang = getLanguage()
    const displayName = formatCardName(card.name, card.fallbackCode, lang)

    const top = SAFE.top + 62
    let curY = top + 12

    const nameLbl = label(this, WIDTH / 2, curY, displayName, { size: 18, align: 'center', wrap: WIDTH - 44 }).setDepth(1)
    curY += nameLbl.height + 4

    const titles: string[] = []
    if (card.heroTitle) titles.push(t('heroTitle'))
    const dexTitle = dexTitleOf(card.dexCount)?.[lang]
    if (dexTitle) titles.push(dexTitle)
    if (titles.length > 0) {
      const titleLbl = label(this, WIDTH / 2, curY, titles.join(' ・ '), {
        size: 14,
        color: 0x8a6400,
        align: 'center',
        wrap: WIDTH - 44,
      }).setDepth(1)
      curY += titleLbl.height + 4
    }

    const dexLbl = label(this, WIDTH / 2, curY, t('cardDexLine', { n: card.dexCount, total: TOTAL_FAMILIES }), {
      size: 14,
      color: 0x3f5f8a,
      align: 'center',
    }).setDepth(1)
    curY += dexLbl.height + 8

    // Party monster cards (1 to 3).
    const count = Math.max(1, card.party.length)
    const slotW = Math.min(104, Math.floor((WIDTH - 44 - (count - 1) * 6) / count))
    const totalW = count * slotW + (count - 1) * 6
    const startX = Math.round((WIDTH - totalW) / 2)
    const slotY = curY
    const slotH = 148

    card.party.forEach((member, i) => {
      const x = startX + i * (slotW + 6)
      panel(this, x, slotY, slotW, slotH, 0xffffff, 0xc8bca0).setDepth(1)
      monsterImage(this, x + Math.floor(slotW / 2), slotY + 82, member.genome, member.level, 1.35).setDepth(2)
      label(this, x + Math.floor(slotW / 2), slotY + 86, monsterName(member.genome, member.level, lang), {
        size: 14,
        align: 'center',
        wrap: slotW - 6,
      }).setDepth(2)
      label(this, x + Math.floor(slotW / 2), slotY + 124, 'Lv.25', { size: 14, color: 0x5a5078, align: 'center' }).setDepth(2)
    })

    const rulesLbl = label(this, WIDTH / 2, slotY + slotH + 8, t('cardCloneRules'), {
      size: 14,
      color: 0x4a4262,
      align: 'center',
      wrap: WIDTH - 44,
    }).setDepth(1)

    const panelH = slotY + slotH + 8 + rulesLbl.height + 12 - top
    panel(this, 10, top, WIDTH - 20, panelH)

    const btnY = top + panelH + 10
    if (card.isSelf) {
      label(this, WIDTH / 2, btnY, t('cardSelfNote'), { size: 14, color: 0xffd89b, align: 'center', wrap: WIDTH - 36 })
      button(this, {
        id: 'open-my-card',
        x: 16,
        y: btnY + 46,
        w: WIDTH - 32,
        h: 52,
        size: 16,
        fill: COLORS.gold,
        text: t('myCardManage'),
        onPress: () => goTo(this, 'my-card'),
      })
      button(this, {
        id: 'back-town',
        x: 16,
        y: btnY + 106,
        w: WIDTH - 32,
        h: 48,
        size: 14,
        text: t('cardBackTown'),
        sfx: 'cancel',
        onPress: () => goTo(this, 'town'),
      })
      return
    }

    button(this, {
      id: 'challenge-card',
      x: 16,
      y: btnY,
      w: WIDTH - 32,
      h: 54,
      size: 18,
      fill: COLORS.accent,
      color: 0xffffff,
      text: t('cardChallengeBtn'),
      onPress: () => void this.challenge(card.cardId),
    })

    button(this, {
      id: 'report-card',
      x: 16,
      y: btnY + 62,
      w: 160,
      h: 48,
      size: 14,
      text: t('cardReportBtn'),
      onPress: () => void this.report(card.cardId),
    })

    button(this, {
      id: 'block-card',
      x: 184,
      y: btnY + 62,
      w: 160,
      h: 48,
      size: 14,
      fill: 0xffd0d0,
      text: t('cardBlockBtn'),
      onPress: () => void this.block(card.cardId),
    })

    button(this, {
      id: 'back-town',
      x: 16,
      y: btnY + 118,
      w: WIDTH - 32,
      h: 48,
      size: 14,
      text: t('cardBackTown'),
      sfx: 'cancel',
      onPress: () => goTo(this, 'town'),
    })
  }

  private async challenge(cardId: string) {
    if (this.busy) return
    this.busy = true
    const close = this.openModal()
    const stop = loading(this)
    try {
      await app.startBattle({ type: 'card', cardId })
      stop()
      sound.play('confirm')
      await encounterTransition(this)
      this.scene.start('battle')
    } catch (error) {
      stop()
      close()
      this.busy = false
      await say(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }

  private async report(cardId: string) {
    if (this.busy) return
    const reason = await choose<ReportReason | null>(this, t('cardReportAsk'), [
      ...REPORT_REASONS.map((code) => ({ id: `reason-${code}`, text: t(`cardReport_${code}`), value: code })),
      { id: 'cancel', text: t('cancel'), value: null },
    ])
    if (!reason) return
    this.busy = true
    try {
      await app.reportCard(cardId, reason)
      toast(this, t('cardReportedToast'))
    } catch (error) {
      toast(this, errorText(error instanceof ApiError ? error.code : 'network'))
    } finally {
      this.busy = false
    }
  }

  private async block(cardId: string) {
    if (this.busy) return
    if (!(await confirm(this, t('cardBlockAsk')))) return
    this.busy = true
    try {
      await app.blockCard(cardId)
      await say(this, t('cardBlockedToast'))
      if (this.scene.isActive()) goTo(this, 'town')
    } catch (error) {
      this.busy = false
      toast(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }
}
