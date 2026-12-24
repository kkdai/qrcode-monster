import type { ClientMessage, ErrorCode } from '@qrm/shared'
import { app } from '../app.ts'
import { monsterImage, shadowTexture } from '../art/monsters.ts'
import { sound } from '../audio.ts'
import { errorText, t } from '../i18n.ts'
import { BOTTOM, BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { say, toast } from '../ui/dialog.ts'
import { prompt } from '../ui/input.ts'
import { backdrop, fadeIn, goTo, header } from '../ui/screen.ts'
import { COLORS, button, label, panel } from '../ui/widgets.ts'

const shareUrl = (code: string) => `${location.origin}/?room=${code}`

/** The battle tower: make or join a room, or take whoever else is looking. */
export class LobbyScene extends BaseScene {
  private parts: Array<{ destroy(): void }> = []
  /** A room from a share link, sent as soon as the socket is up. */
  private joining: string | null = null
  private notice = ''

  constructor() {
    super('lobby')
  }

  create() {
    fadeIn(this)
    sound.music('town')
    backdrop(this)
    this.parts = []
    this.notice = ''
    this.joining = app.takeInvite()
    header(this, t('tower'), () => {
      if (app.lobby.waiting) app.send({ type: 'pvp.cancel' })
      app.lobby = { waiting: null, offered: false }
      goTo(this, 'town')
    })
    panel(this, 8, SAFE.top + 68, WIDTH - 16, 96)
    const record = app.player?.pvp
    label(this, WIDTH / 2, SAFE.top + 78, t('record', { w: record?.wins ?? 0, l: record?.losses ?? 0 }), { size: 18, align: 'center' })
    label(this, WIDTH / 2, SAFE.top + 112, t('lobbyHint'), { size: 12, color: 0x5a5078, align: 'center', wrap: WIDTH - 32 })
    label(this, WIDTH / 2, SAFE.top + 134, t('pvpRuleNote'), { size: 14, color: 0x5a5078, align: 'center' })
    app.onLobby = (problem) => this.changed(problem)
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
  }

  private changed(problem?: ErrorCode | 'network') {
    this.fail(problem === undefined ? '' : problem === 'network' ? t('waitLost') : errorText(problem))
  }

  private request(message: ClientMessage) {
    this.notice = ''
    this.draw()
    if (!app.send(message)) toast(this, t('networkError'))
  }

  private draw() {
    for (const part of this.parts.splice(0)) part.destroy()
    const waiting = app.lobby.waiting
    if (waiting) this.drawWaiting(waiting.code)
    else this.drawMenu()
  }

  private drawMenu() {
    const entries = [
      { id: 'create', text: t('createRoom'), fill: COLORS.gold, go: () => this.request({ type: 'pvp.create' }) },
      { id: 'join', text: t('joinRoom'), fill: COLORS.panel, go: () => void this.askCode() },
      { id: 'quick', text: t('quickMatch'), fill: COLORS.panel, go: () => this.request({ type: 'pvp.quick' }) },
    ]
    const top = BOTTOM - 328
    const player = app.player
    const lead = player?.monsters[player.party[0]!]
    if (lead) {
      shadowTexture(this)
      const floor = Math.round((SAFE.top + 164 + top) / 2) + 66
      this.parts.push(this.add.image(WIDTH / 2, floor, 'shadow').setScale(3.3))
      this.parts.push(monsterImage(this, WIDTH / 2, floor, lead.genome, lead.level, 3))
    }
    entries.forEach((entry, i) => {
      this.parts.push(button(this, { id: entry.id, x: 40, y: top + i * 80, w: WIDTH - 80, h: 64, size: 20, text: entry.text, fill: entry.fill, onPress: entry.go }))
    })
    if (this.notice) {
      this.parts.push(panel(this, 16, top + 256, WIDTH - 32, 64))
      this.parts.push(label(this, WIDTH / 2, top + 288, this.notice, { size: 14, color: COLORS.red, align: 'center', wrap: WIDTH - 56 }).setOrigin(0.5))
    }
  }

  private drawWaiting(code: string | null) {
    const top = SAFE.top + 160
    if (code) {
      this.parts.push(panel(this, 24, top, WIDTH - 48, 184))
      this.parts.push(label(this, WIDTH / 2, top + 14, t('roomCode'), { size: 14, color: 0x5a5078, align: 'center' }))
      this.parts.push(label(this, WIDTH / 2, top + 40, code, { size: 48, align: 'center' }))
      this.parts.push(button(this, { id: 'copy', x: 36, y: top + 116, w: 138, h: 52, size: 14, text: t('copyCode'), onPress: () => void this.copy(code) }))
      this.parts.push(button(this, { id: 'share', x: 186, y: top + 116, w: 138, h: 52, size: 14, text: t('shareLink'), onPress: () => void this.share(code) }))
    }
    const middle = BOTTOM - 172
    const caption = label(this, WIDTH / 2, middle, t(code ? 'waitingFriend' : 'searching'), { size: 16, color: 0xffffff, align: 'center', stroke: COLORS.ink })
    this.parts.push(caption)
    // Three QR finder squares taking turns to hop.
    for (let i = 0; i < 3; i++) {
      const dot = this.add.rectangle(WIDTH / 2 - 36 + i * 36, middle + 52, 18, 18, 0xffffff).setStrokeStyle(5, COLORS.gold)
      const hop = this.tweens.add({ targets: dot, y: dot.y - 16, angle: 90, yoyo: true, repeat: -1, repeatDelay: 360, delay: i * 180, duration: 260 })
      this.parts.push({
        destroy: () => {
          hop.remove()
          dot.destroy()
        },
      })
    }
    this.parts.push(
      button(this, { id: 'cancel', x: 80, y: middle + 92, w: WIDTH - 160, h: 56, text: t('cancel'), sfx: 'cancel', onPress: () => this.request({ type: 'pvp.cancel' }) }),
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
      // No clipboard on plain http: show the text so it can be typed or selected.
      await say(this, text)
    }
  }

  private async share(code: string) {
    const url = shareUrl(code)
    if (!navigator.share) return this.copy(url)
    // Rejects when the player closes the share sheet, which needs no answer.
    await navigator.share({ title: 'QR Code Monster', text: t('inviteText', { code }), url }).catch(() => {})
  }
}
