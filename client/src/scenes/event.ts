import { TAIPEI_OFFSET_MS, type EventPreview } from '@qrm/shared'
import { app } from '../app.ts'
import { sound } from '../audio.ts'
import { errorText, getLanguage, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { say } from '../ui/dialog.ts'
import { encounterTransition } from '../ui/fx.ts'
import { backdrop, fadeIn, goTo, header, loading } from '../ui/screen.ts'
import { COLORS, button, label, panel } from '../ui/widgets.ts'

const endTime = (at: number) => new Date(at + TAIPEI_OFFSET_MS).toISOString().slice(5, 16).replace('-', '/').replace('T', ' ')

/** What an official event QR leads to: the event, what is left for this player, and the way in. */
export class EventScene extends BaseScene {
  private busy = false

  constructor() {
    super('event')
  }

  create() {
    fadeIn(this)
    this.busy = false
    backdrop(this, 0x7a3a5a, 0x231230)
    header(this, t('eventTitle'), () => this.leave())
    if (!app.player) {
      goTo(this, 'title', { signedIn: false })
      return
    }
    void this.fetchEvent()
  }

  private leave() {
    app.clearEvent()
    goTo(this, 'town')
  }

  private async refuse(error: unknown) {
    const code = error instanceof ApiError ? error.code : 'network'
    // A lost connection says nothing about the event, so it stays for a reload.
    if (code !== 'network') app.clearEvent()
    await say(this, errorText(code))
    if (this.scene.isActive()) goTo(this, 'town')
  }

  private async fetchEvent() {
    this.busy = true
    const stop = loading(this)
    try {
      const preview = await app.peekEvent()
      stop()
      this.busy = false
      if (this.scene.isActive()) this.draw(preview)
    } catch (error) {
      stop()
      if (this.scene.isActive()) await this.refuse(error)
    }
  }

  private draw(preview: EventPreview) {
    const top = SAFE.top + 70
    const lines = [
      { text: preview.name[getLanguage()], size: 20, color: COLORS.ink },
      { text: t('eventEnds', { time: endTime(preview.endsAt) }), size: 14, color: 0x3f5f8a },
      { text: t('eventRemaining', { n: preview.remaining ?? preview.limit }), size: 16, color: 0x8a6400 },
      { text: t(preview.sure ? 'eventSure' : 'eventRules'), size: 14, color: preview.sure ? 0x247a3c : 0x4a4262 },
    ]
    let y = top + 18
    for (const { text, size, color } of lines) {
      const line = label(this, WIDTH / 2, y, text, { size, color, align: 'center', wrap: WIDTH - 44 }).setDepth(1)
      y += line.height + 14
    }
    panel(this, 10, top, WIDTH - 20, y - top + 4, 0xfff8e6)
    button(this, {
      id: 'start-event',
      x: 16,
      y: y + 24,
      w: WIDTH - 32,
      h: 56,
      size: 18,
      fill: COLORS.accent,
      color: 0xffffff,
      text: t('eventStart'),
      onPress: () => void this.start(preview.pass),
    })
  }

  private async start(pass: string) {
    if (this.busy) return
    this.busy = true
    const close = this.openModal()
    const stop = loading(this, t('summoning'))
    try {
      await app.startBattle({ type: 'event', pass })
      app.clearEvent()
      stop()
      sound.play('confirm')
      await encounterTransition(this)
      this.scene.start('battle')
    } catch (error) {
      stop()
      close()
      this.busy = false
      // Recoverable where the player stands: try again after healing or making room.
      const code = error instanceof ApiError ? error.code : 'network'
      if (code === 'party_fainted' || code === 'storage_full' || code === 'rate_limited' || code === 'busy') {
        await say(this, errorText(code))
      } else await this.refuse(error)
    }
  }
}
