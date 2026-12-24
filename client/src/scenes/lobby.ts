import {
  SEASON_BASE_RATING,
  SEASON_RULES,
  SEASON_WAIT_HINT_MS,
  monsterName,
  seasonEndsAt,
  seasonIdOf,
  seasonNumberOf,
  seasonRuleOfTimestamp,
  seasonTierDef,
  seasonTierOf,
  softResetRating,
  speciesOf,
  type ClientMessage,
  type ErrorCode,
} from '@qrm/shared'
import { app } from '../app.ts'
import { monsterImage, shadowTexture } from '../art/monsters.ts'
import { sound } from '../audio.ts'
import { errorText, getLanguage, t } from '../i18n.ts'
import { BOTTOM, BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { say, toast } from '../ui/dialog.ts'
import { prompt } from '../ui/input.ts'
import { backdrop, fadeIn, goTo, header } from '../ui/screen.ts'
import { COLORS, button, label, panel } from '../ui/widgets.ts'

const shareUrl = (code: string) => `${location.origin}/?room=${code}`

/** The battle tower: casual rooms, quick match, and 4-week ranked Battle Season queue. */
export class LobbyScene extends BaseScene {
  private parts: Array<{ destroy(): void }> = []
  /** A room from a share link, sent as soon as the socket is up. */
  private joining: string | null = null
  private notice = ''
  private waitHintShown = false
  private cardBottom = 0

  constructor() {
    super('lobby')
  }

  create() {
    fadeIn(this)
    sound.music('town')
    backdrop(this)
    this.parts = []
    this.notice = ''
    this.waitHintShown = false
    this.joining = app.takeInvite()
    header(this, t('tower'), () => {
      if (app.lobby.waiting) app.send({ type: 'pvp.cancel' })
      app.lobby = { waiting: null, offered: false }
      goTo(this, 'town')
    })

    const lang = getLanguage()
    const now = Date.now()
    const seasonId = seasonIdOf(now)
    const seasonNum = seasonNumberOf(now)
    const rule = seasonRuleOfTimestamp(now)
    const daysLeft = Math.max(1, Math.ceil((seasonEndsAt(now) - now) / 86_400_000))
    const seasonSave = app.player?.season
    const rating = !seasonSave || !seasonSave.seasonId
      ? SEASON_BASE_RATING
      : seasonSave.seasonId === seasonId
        ? seasonSave.rating
        : softResetRating(seasonSave.rating)
    const tierName = seasonTierDef(seasonTierOf(rating)).name[lang]

    const record = app.player?.pvp
    const lines: Array<[string, number, number]> = [
      [t('record', { w: record?.wins ?? 0, l: record?.losses ?? 0 }), 16, COLORS.ink],
      [t('seasonHeaderLine', { n: seasonNum, tier: tierName, rating, d: daysLeft }), 13, 0x8a6400],
      [t('seasonRuleLine', { rule: rule.name[lang] }), 13, 0x3b2a6e],
      [t('pvpRuleNote'), 12, 0x5a5078],
      [t('lobbyHint'), 11, 0x5a5078],
    ]
    // Wrapped lines differ by language, so the card grows around them.
    let y = SAFE.top + 72
    for (const [text, size, color] of lines) {
      const line = label(this, WIDTH / 2, y, text, { size, color, align: 'center', wrap: WIDTH - 40 }).setDepth(1)
      y += line.height + 5
    }
    this.cardBottom = y + 3
    panel(this, 8, SAFE.top + 64, WIDTH - 16, this.cardBottom - SAFE.top - 64)

    app.onLobby = (problem, monsters) => this.changed(problem, monsters)
    this.onShutdown(() => (app.onLobby = () => {}))
    this.draw()
    if (app.notice) {
      const notice = app.notice
      app.notice = null
      void say(this, t(notice))
    }
  }

  update() {
    if (this.joining && app.linkState === 'online' && app.send({ type: 'pvp.join', code: this.joining })) this.joining = null
    const waiting = app.lobby.waiting
    if (waiting && !waiting.code && !this.waitHintShown && performance.now() - waiting.startedAt >= SEASON_WAIT_HINT_MS) {
      this.waitHintShown = true
      this.draw()
    }
  }

  private changed(problem?: ErrorCode | 'network', monsters?: string[]) {
    if (problem === undefined) {
      this.waitHintShown = false
      return this.fail('')
    }
    if (problem === 'season_party_invalid' && monsters && monsters.length > 0 && app.player) {
      const lang = getLanguage()
      const rule = SEASON_RULES[seasonRuleOfTimestamp(Date.now()).id].name[lang]
      const names = monsters.map((id) => {
        const m = app.player!.monsters[id]
        if (!m) return id
        const labelName = m.nickname ?? monsterName(m.genome, m.level, lang)
        const rarity = t(`rarity_${speciesOf(m.genome).rarity}`)
        return `${labelName}（${rarity}）`
      })
      return this.fail(t('seasonPartyInvalid', { rule, list: names.join('、') }))
    }
    this.fail(problem === 'network' ? t('waitLost') : errorText(problem))
  }

  private request(message: ClientMessage) {
    this.notice = ''
    this.waitHintShown = false
    this.draw()
    if (!app.send(message)) toast(this, t('networkError'))
  }

  private draw() {
    for (const part of this.parts.splice(0)) part.destroy()
    const waiting = app.lobby.waiting
    if (waiting) this.drawWaiting(waiting.code, waiting.mode)
    else this.drawMenu()
  }

  private drawMenu() {
    const top = BOTTOM - 294
    const player = app.player
    const lead = player?.monsters[player.party[0]!]
    // A notice takes the monster's place: drawn over it, only a sliver would peek out.
    if (lead && !this.notice) {
      shadowTexture(this)
      const floor = Math.round((this.cardBottom + top) / 2) + 56
      this.parts.push(this.add.image(WIDTH / 2, floor, 'shadow').setScale(3.1))
      this.parts.push(monsterImage(this, WIDTH / 2, floor, lead.genome, lead.level, 2.75))
    }

    this.parts.push(
      button(this, {
        id: 'season',
        x: 24,
        y: top,
        w: WIDTH - 48,
        h: 58,
        size: 19,
        fill: COLORS.accent,
        color: 0xffffff,
        text: t('seasonMatchBtn'),
        onPress: () => this.request({ type: 'pvp.season' }),
      }),
      button(this, {
        id: 'quick',
        x: 24,
        y: top + 68,
        w: WIDTH - 48,
        h: 54,
        size: 18,
        fill: COLORS.gold,
        text: t('quickMatch'),
        onPress: () => this.request({ type: 'pvp.quick' }),
      }),
      button(this, {
        id: 'create',
        x: 24,
        y: top + 132,
        w: 150,
        h: 52,
        size: 16,
        fill: COLORS.panel,
        text: t('createRoom'),
        onPress: () => this.request({ type: 'pvp.create' }),
      }),
      button(this, {
        id: 'join',
        x: 186,
        y: top + 132,
        w: 150,
        h: 52,
        size: 16,
        fill: COLORS.panel,
        text: t('joinRoom'),
        onPress: () => void this.askCode(),
      }),
    )

    if (this.notice) {
      const msg = label(this, WIDTH / 2, 0, this.notice, {
        size: 13,
        color: COLORS.red,
        align: 'center',
        wrap: WIDTH - 48,
      }).setDepth(2)
      const h = Math.max(54, msg.height + 16)
      // Above the buttons: below them a long list of monsters would run off the screen.
      const box = panel(this, 14, top - h - 10, WIDTH - 28, h).setDepth(1)
      msg.setY(top - h - 10 + Math.round((h - msg.height) / 2))
      this.parts.push(box, msg)
    }
  }

  private drawWaiting(code: string | null, mode?: 'room' | 'quick' | 'season') {
    const top = this.cardBottom + 8
    if (code) {
      this.parts.push(panel(this, 24, top, WIDTH - 48, 176))
      this.parts.push(label(this, WIDTH / 2, top + 12, t('roomCode'), { size: 14, color: 0x5a5078, align: 'center' }))
      this.parts.push(label(this, WIDTH / 2, top + 36, code, { size: 46, align: 'center' }))
      this.parts.push(button(this, { id: 'copy', x: 36, y: top + 110, w: 138, h: 50, size: 14, text: t('copyCode'), onPress: () => void this.copy(code) }))
      this.parts.push(button(this, { id: 'share', x: 186, y: top + 110, w: 138, h: 50, size: 14, text: t('shareLink'), onPress: () => void this.share(code) }))
    }

    const showHint = !code && this.waitHintShown
    const middle = showHint ? this.cardBottom + 18 : BOTTOM - 180
    const captionKey = code ? 'waitingFriend' : mode === 'season' ? 'seasonSearching' : 'searching'
    const caption = label(this, WIDTH / 2, middle, t(captionKey), { size: 16, color: 0xffffff, align: 'center', stroke: COLORS.ink })
    this.parts.push(caption)

    // Three QR finder squares taking turns to hop.
    for (let i = 0; i < 3; i++) {
      const dot = this.add.rectangle(WIDTH / 2 - 36 + i * 36, middle + 46, 18, 18, 0xffffff).setStrokeStyle(5, COLORS.gold)
      const hop = this.tweens.add({ targets: dot, y: dot.y - 14, angle: 90, yoyo: true, repeat: -1, repeatDelay: 360, delay: i * 180, duration: 260 })
      this.parts.push({
        destroy: () => {
          hop.remove()
          dot.destroy()
        },
      })
    }

    if (showHint) {
      const hintTop = middle + 80
      const hintTxt = label(this, WIDTH / 2, hintTop + 10, t('seasonWaitHint'), {
        size: 13,
        color: 0x3b2a6e,
        align: 'center',
        wrap: WIDTH - 52,
      }).setDepth(1)
      const hintH = hintTxt.height + 76
      // Left at the default depth so the buttons created next sit on top of it.
      this.parts.push(panel(this, 16, hintTop, WIDTH - 32, hintH, 0xfff8e6), hintTxt)
      const btnY = hintTop + hintTxt.height + 20
      if (mode === 'season') {
        this.parts.push(
          button(this, {
            id: 'try-friends',
            x: 24,
            y: btnY,
            w: 152,
            h: 48,
            size: 13,
            fill: COLORS.gold,
            text: t('seasonTryFriends'),
            onPress: () => {
              app.send({ type: 'pvp.cancel' })
              app.lobby = { waiting: null, offered: false }
              goTo(this, 'friends')
            },
          }),
          button(this, {
            id: 'try-quick',
            x: 184,
            y: btnY,
            w: 152,
            h: 48,
            size: 13,
            fill: 0xcfe8ff,
            text: t('seasonTryQuick'),
            onPress: () => this.request({ type: 'pvp.quick' }),
          }),
        )
      } else {
        this.parts.push(
          button(this, {
            id: 'try-friends',
            x: 40,
            y: btnY,
            w: WIDTH - 80,
            h: 48,
            size: 14,
            fill: COLORS.gold,
            text: t('seasonTryFriends'),
            onPress: () => {
              app.send({ type: 'pvp.cancel' })
              app.lobby = { waiting: null, offered: false }
              goTo(this, 'friends')
            },
          }),
        )
      }
      this.parts.push(
        button(this, {
          id: 'cancel',
          x: 80,
          y: hintTop + hintH + 14,
          w: WIDTH - 160,
          h: 52,
          text: t('cancel'),
          sfx: 'cancel',
          onPress: () => this.request({ type: 'pvp.cancel' }),
        }),
      )
      return
    }

    this.parts.push(
      button(this, { id: 'cancel', x: 80, y: middle + 88, w: WIDTH - 160, h: 54, text: t('cancel'), sfx: 'cancel', onPress: () => this.request({ type: 'pvp.cancel' }) }),
    )
  }

  private async askCode() {
    const typed = await prompt(this, t('askCode'), { placeholder: t('codePlaceholder'), maxLength: 5 })
    if (typed === null) return
    const code = typed.toUpperCase()
    if (!/^[A-Z0-9]{5}$/.test(code)) return this.fail(t('badCode'))
    this.request({ type: 'pvp.join', code })
  }

  private fail(notice: string) {
    this.notice = notice
    this.draw()
  }

  private async copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast(this, t('copied'))
    } catch {
      await say(this, text)
    }
  }

  private async share(code: string) {
    const url = shareUrl(code)
    if (!navigator.share) return this.copy(url)
    await navigator.share({ title: 'QR Code Monster', text: t('inviteText', { code }), url }).catch(() => {})
  }
}
