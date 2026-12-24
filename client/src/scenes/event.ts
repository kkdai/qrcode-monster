import { TAIPEI_OFFSET_MS, familyGenome, type EventPreview, type Stamp } from '@qrm/shared'
import { app } from '../app.ts'
import { monsterImage } from '../art/monsters.ts'
import { sound } from '../audio.ts'
import { errorText, getLanguage, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { say } from '../ui/dialog.ts'
import { startEncounter } from '../ui/encounter.ts'
import { backdrop, fadeIn, goTo, header, loading } from '../ui/screen.ts'
import { familyRow } from '../ui/silhouettes.ts'
import { COLORS, button, label, panel, type Button } from '../ui/widgets.ts'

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

  /** Why there is nothing to meet, drawn as a screen of its own with a way back. */
  private refuse(error: unknown) {
    const code = error instanceof ApiError ? error.code : 'network'
    // A lost connection says nothing about the event, so it stays for a reload.
    if (code !== 'network') app.clearEvent()
    this.empty(SAFE.top + 70, errorText(code))
  }

  private empty(top: number, message: string) {
    const text = label(this, WIDTH / 2, top + 128, message, { size: 16, align: 'center', wrap: WIDTH - 56 }).setDepth(1)
    const height = 146 + text.height
    panel(this, 10, top, WIDTH - 20, height, 0xfff8e6)
    // An unknown shape: the monster that is not there.
    monsterImage(this, WIDTH / 2, top + 108, familyGenome('wood', 16), 1, 2).setTintFill(0xb9a98a).setDepth(1)
    label(this, WIDTH / 2, top + 60, '?', { size: 36, color: 0xffffff, align: 'center' }).setOrigin(0.5).setDepth(2)
    button(this, { id: 'back-town', x: 60, y: top + height + 24, w: WIDTH - 120, h: 52, size: 16, text: t('eventBack'), onPress: () => this.leave() })
  }

  private async fetchEvent() {
    this.busy = true
    const stop = loading(this)
    let preview: EventPreview
    try {
      preview = await app.peekEvent()
    } catch (error) {
      stop()
      if (this.scene.isActive()) this.refuse(error)
      return
    }
    stop()
    if (!this.scene.isActive()) return
    for (const stamp of preview.stamps) {
      await this.showStamp(stamp)
      if (!this.scene.isActive()) return
    }
    this.busy = false
    this.draw(preview)
  }

  /** The stamp lands before anything else, so the visit is seen to count. */
  private async showStamp(stamp: Stamp) {
    const close = this.openModal()
    const language = getLanguage()
    const top = SAFE.top + 76
    const name = label(this, WIDTH / 2, top + 16, stamp.route[language], { size: 16, align: 'center', wrap: WIDTH - 48 }).setDepth(91)
    const card = panel(this, 10, top, WIDTH - 20, 300, 0xfff8e6).setDepth(90)
    const cy = top + 154
    const ink = this.add.graphics().setDepth(91)
    ink.lineStyle(6, 0xc23b3b).strokeCircle(0, 0, 70).lineStyle(2, 0xc23b3b).strokeCircle(0, 0, 60)
    const word = this.add.existing(label(this, 0, 0, t('stampWord'), { size: 24, color: 0xc23b3b, align: 'center' }).setOrigin(0.5))
    const mark = this.add.container(WIDTH / 2, cy, [ink, word]).setDepth(91).setScale(3).setAlpha(0).setAngle(-18)
    const stop = label(this, WIDTH / 2, top + 232, stamp.stop[language], { size: 16, align: 'center', wrap: WIDTH - 48 }).setDepth(91)
    const count = label(this, WIDTH / 2, stop.y + stop.height + 8, `${stamp.count} / ${stamp.total}`, { size: 16, color: 0x8a6400, align: 'center' }).setDepth(91)
    await new Promise<void>((done) => this.tweens.add({ targets: mark, scale: 1, alpha: 1, delay: 250, duration: 260, ease: 'Back.out', onComplete: () => done() }))
    sound.play('confirm')
    this.cameras.main.shake(120, 0.006)
    let ok!: Button
    await new Promise<void>((done) => {
      ok = button(this, { id: 'stamp-ok', x: 80, y: top + 316, w: WIDTH - 160, h: 52, size: 16, text: t('ok'), onPress: () => done() })
      ok.container.setDepth(92)
    })
    for (const part of [name, card, mark, stop, count, ok.container]) part.destroy()
    close()
    if (stamp.completed) {
      sound.play('level')
      await say(this, t('routeCompleted', { title: stamp.completed[language] }))
    }
  }

  private draw(preview: EventPreview) {
    const top = SAFE.top + 66
    if (preview.remaining === 0) {
      app.clearEvent()
      this.empty(top, t('e_event_used_up'))
      return
    }
    const lines = [
      { text: preview.name[getLanguage()], size: 18, color: COLORS.ink },
      { text: t('eventEnds', { time: endTime(preview.endsAt) }), size: 14, color: 0x3f5f8a },
      { text: t('eventRemaining', { n: preview.remaining ?? preview.limit }), size: 16, color: 0x8a6400 },
      { text: t(preview.sure ? 'eventSure' : 'eventRules'), size: 14, color: preview.sure ? 0x247a3c : 0x4a4262 },
    ]
    let y = top + 14
    for (const { text, size, color } of lines) {
      const line = label(this, WIDTH / 2, y, text, { size, color, align: 'center', wrap: WIDTH - 44 }).setDepth(1)
      y += line.height + 10
    }
    panel(this, 10, top, WIDTH - 20, y - top + 4, 0xfff8e6)
    y += 14
    y += familyRow(this, y, preview.spawns) + 14
    button(this, {
      id: 'start-event',
      x: 16,
      y,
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
    try {
      if (!(await startEncounter(this, { type: 'event', pass }, () => app.clearEvent()))) this.busy = false
    } catch (error) {
      if (!this.scene.isActive()) return
      app.clearEvent()
      await say(this, errorText(error instanceof ApiError ? error.code : 'network'))
      goTo(this, 'town')
    }
  }
}
