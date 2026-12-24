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

    const top = SAFE.top + 66
    const panelH = 316
    panel(this, 10, top, WIDTH - 20, panelH)

    label(this, WIDTH / 2, top + 14, displayName, { size: 20, align: 'center', wrap: WIDTH - 44 })

    const titles: string[] = []
    if (card.heroTitle) titles.push(t('heroTitle'))
    const dexTitle = dexTitleOf(card.dexCount)?.[lang]
    if (dexTitle) titles.push(dexTitle)
    if (titles.length > 0) {
      label(this, WIDTH / 2, top + 46, titles.join(' ・ '), { size: 14, color: 0x8a6400, align: 'center', wrap: WIDTH - 44 })
    }

    label(this, WIDTH / 2, top + 72, t('cardDexLine', { n: card.dexCount, total: TOTAL_FAMILIES }), {
      size: 14,
      color: 0x3f5f8a,
      align: 'center',
    })

    // Party monster cards (1 to 3).
    const count = Math.max(1, card.party.length)
    const slotW = Math.min(104, Math.floor((WIDTH - 44 - (count - 1) * 6) / count))
    const totalW = count * slotW + (count - 1) * 6
    const startX = Math.round((WIDTH - totalW) / 2)
    const slotY = top + 102

    card.party.forEach((member, i) => {
      const x = startX + i * (slotW + 6)
      panel(this, x, slotY, slotW, 146, 0xffffff, 0xc8bca0)
      monsterImage(this, x + Math.floor(slotW / 2), slotY + 90, member.genome, member.level, 1.45)
      label(this, x + Math.floor(slotW / 2), slotY + 96, monsterName(member.genome, member.level, lang), {
        size: 14,
        align: 'center',
        wrap: slotW - 8,
      })
      label(this, x + Math.floor(slotW / 2), slotY + 124, 'Lv.25', { size: 14, color: 0x5a5078, align: 'center' })
    })

    label(this, WIDTH / 2, top + 262, t('cardCloneRules'), {
      size: 14,
      color: 0x4a4262,
      align: 'center',
      wrap: WIDTH - 44,
    })

    const btnY = top + panelH + 14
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
        y: btnY + 108,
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
      h: 56,
      size: 18,
      fill: COLORS.accent,
      color: 0xffffff,
      text: t('cardChallengeBtn'),
      onPress: () => void this.challenge(card.cardId),
    })

    button(this, {
      id: 'report-card',
      x: 16,
      y: btnY + 66,
      w: 160,
      h: 48,
      size: 14,
      text: t('cardReportBtn'),
      onPress: () => void this.report(card.cardId),
    })

    button(this, {
      id: 'block-card',
      x: 184,
      y: btnY + 66,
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
      y: btnY + 124,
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
