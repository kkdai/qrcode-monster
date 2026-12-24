import type Phaser from 'phaser'
import { EMOTE_COOLDOWN_MS, EMOTE_IDS, type BattleView, type EmoteId, type Side } from '@qrm/shared'
import { emoteIconTexture, emoteTexture } from '../art/emotes.ts'
import { sound } from '../audio.ts'
import { t } from '../i18n.ts'
import { SAFE, WIDTH, type BaseScene } from '../ui/base.ts'
import { toast } from '../ui/dialog.ts'
import { COLORS, button, drawPanel, label, panel, type Button } from '../ui/widgets.ts'
import { LAYOUTS } from './battle-actor.ts'

const WARN_SECONDS = 10

/** What only a match against a person shows: who they are, turn clock, connection, and pixel stickers. */
export class PvpHud {
  private readonly scene: BaseScene
  private readonly clock: Phaser.GameObjects.Text
  private readonly clockBox: Phaser.GameObjects.Graphics
  private readonly away: Phaser.GameObjects.Text
  private readonly awayBox: Phaser.GameObjects.Graphics
  private readonly onEmote?: (emote: EmoteId) => boolean
  private emoteBtn: Button | null = null
  private emoteIcon: Phaser.GameObjects.Image | null = null
  private emoteCoolLabel: Phaser.GameObjects.Text | null = null
  private muteBtn: Button | null = null
  private muteIcon: Phaser.GameObjects.Image | null = null
  private muted = false
  private emoteCooldownUntil = 0
  private lastCoolShown = 0
  private pickerClose: (() => void) | null = null
  private bubbles: Partial<Record<'you' | 'foe', Phaser.GameObjects.Container>> = {}
  /** When the server's countdowns run out, on the page's own clock. */
  private turnEnds: number | null = null
  private foeForfeits: number | null = null
  private shown: number | null = null

  constructor(scene: BaseScene, foeName: string, options: { emotes?: boolean; onEmote?: (emote: EmoteId) => boolean } = {}) {
    this.scene = scene
    this.onEmote = options.onEmote
    const tag = label(scene, 16, SAFE.top + 156, t('vs', { name: foeName }), { size: 14, color: 0xffffff, stroke: COLORS.ink })
    tag.setDepth(20)
    this.clockBox = scene.add.graphics().setDepth(20)
    this.clock = label(scene, WIDTH - 40, SAFE.top + 86, '', { size: 24, align: 'center' }).setOrigin(0.5).setDepth(21)
    // Between the foe's platform and your own card.
    const middle = Math.round((LAYOUTS.foe.sprite.y + LAYOUTS.you.hud.y) / 2)
    this.awayBox = scene.add.graphics().setDepth(30)
    drawPanel(this.awayBox, 20, middle - 30, WIDTH - 40, 60, COLORS.gold, COLORS.ink)
    this.away = label(scene, WIDTH / 2, middle, '', { size: 14, align: 'center', wrap: WIDTH - 60 }).setOrigin(0.5).setDepth(31)
    this.awayBox.setVisible(false)
    this.away.setVisible(false)

    if (options.emotes) {
      const btnY = SAFE.top + 182
      this.emoteBtn = button(scene, {
        id: 'emote-open',
        x: 8,
        y: btnY,
        w: 50,
        h: 48,
        fill: COLORS.panel,
        onPress: () => this.openPicker(),
      })
      this.emoteBtn.container.setDepth(22)
      this.emoteIcon = scene.add.image(25, 24, emoteIconTexture(scene, 'bubble')).setScale(2)
      this.emoteCoolLabel = label(scene, 25, 24, '', { size: 16, color: COLORS.accent, align: 'center' }).setOrigin(0.5).setVisible(false)
      this.emoteBtn.container.add([this.emoteIcon, this.emoteCoolLabel])

      this.muteBtn = button(scene, {
        id: 'emote-mute',
        x: 64,
        y: btnY,
        w: 50,
        h: 48,
        fill: COLORS.panel,
        onPress: () => this.toggleMute(),
      })
      this.muteBtn.container.setDepth(22)
      this.muteIcon = scene.add.image(25, 24, emoteIconTexture(scene, 'unmuted')).setScale(2)
      this.muteBtn.container.add(this.muteIcon)
    }
  }

  /** `at` is when the view arrived. */
  sync(view: BattleView, at: number) {
    this.turnEnds = view.timeLeft === null || view.phase === 'over' ? null : at + view.timeLeft
    this.foeForfeits = view.foeAway === null || view.phase === 'over' ? null : at + view.foeAway
  }

  stop() {
    this.turnEnds = null
    this.foeForfeits = null
    this.closePicker()
    this.tick()
  }

  showEmote(side: Side, mySide: Side, emote: EmoteId) {
    const who = side === mySide ? 'you' : 'foe'
    if (who === 'foe' && this.muted) return
    sound.play('blip')
    this.bubbles[who]?.destroy()

    const x = who === 'you' ? 148 : 164
    const y = who === 'you' ? LAYOUTS.you.sprite.y - 148 : LAYOUTS.foe.sprite.y - 60
    const box = this.scene.add.graphics()
    drawPanel(box, -28, -26, 56, 52, 0xffffff, COLORS.ink)
    const sprite = this.scene.add.image(0, 0, emoteTexture(this.scene, emote)).setScale(2)
    const bubble = this.scene.add.container(x, y, [box, sprite]).setDepth(35).setScale(0.4)
    this.bubbles[who] = bubble

    this.scene.tweens.add({
      targets: bubble,
      scale: 1,
      duration: 140,
      ease: 'Back.out',
      onComplete: () => {
        this.scene.tweens.add({
          targets: bubble,
          alpha: 0,
          delay: 2000,
          duration: 240,
          onComplete: () => {
            if (this.bubbles[who] === bubble) delete this.bubbles[who]
            bubble.destroy()
          },
        })
      },
    })
  }

  private toggleMute() {
    this.muted = !this.muted
    this.muteIcon?.setTexture(emoteIconTexture(this.scene, this.muted ? 'muted' : 'unmuted'))
    if (this.muted) {
      this.bubbles.foe?.destroy()
      delete this.bubbles.foe
    }
    toast(this.scene, t(this.muted ? 'emoteMutedToast' : 'emoteUnmutedToast'))
  }

  private closePicker() {
    this.pickerClose?.()
    this.pickerClose = null
  }

  private openPicker() {
    if (this.pickerClose) return
    if (performance.now() < this.emoteCooldownUntil) {
      toast(this.scene, t('emoteCooldownToast'))
      return
    }
    const releaseModal = this.scene.openModal()
    const parts: Array<{ destroy(): void }> = []
    const destroy = () => {
      for (const part of parts.splice(0)) part.destroy()
      releaseModal()
      this.pickerClose = null
    }
    this.pickerClose = destroy

    const px = 14
    const py = SAFE.top + 168
    const pw = WIDTH - 28
    const ph = 252
    parts.push(this.scene.add.rectangle(0, 0, WIDTH, 900, 0x0c0820, 0.45).setOrigin(0).setDepth(59))
    parts.push(panel(this.scene, px, py, pw, ph).setDepth(60))
    parts.push(label(this.scene, WIDTH / 2, py + 10, t('emoteTitle'), { size: 16, align: 'center' }).setDepth(61))

    EMOTE_IDS.forEach((emote, i) => {
      const col = i % 4
      const row = Math.floor(i / 4)
      const bx = px + 12 + col * 78
      const by = py + 38 + row * 74
      const made = button(this.scene, {
        id: `emote-${emote}`,
        x: bx,
        y: by,
        w: 72,
        h: 66,
        fill: 0xfffcf4,
        onPress: () => {
          destroy()
          if (this.onEmote?.(emote)) {
            this.emoteCooldownUntil = performance.now() + EMOTE_COOLDOWN_MS
            this.tick()
          }
        },
      })
      made.container.setDepth(61)
      made.container.add([
        this.scene.add.image(36, 21, emoteTexture(this.scene, emote)).setScale(2),
        label(this.scene, 36, 42, t(`emote_${emote}`), { size: 12, align: 'center' }),
      ])
      parts.push(made)
    })

    const closeBtn = button(this.scene, {
      id: 'emote-close',
      x: WIDTH / 2 - 76,
      y: py + ph - 58,
      w: 152,
      h: 48,
      size: 14,
      text: t('close'),
      sfx: 'cancel',
      onPress: destroy,
    })
    closeBtn.container.setDepth(61)
    parts.push(closeBtn)
  }

  tick() {
    const left = (until: number) => Math.max(0, Math.ceil((until - performance.now()) / 1000))
    const gone = this.foeForfeits !== null
    this.awayBox.setVisible(gone)
    this.away.setVisible(gone)
    if (gone) this.away.setText(t('foeAway', { n: left(this.foeForfeits!) }))

    if (this.emoteIcon && this.emoteCoolLabel) {
      const cool = performance.now() < this.emoteCooldownUntil ? left(this.emoteCooldownUntil) : 0
      if (cool !== this.lastCoolShown) {
        this.lastCoolShown = cool
        this.emoteIcon.setVisible(cool === 0)
        this.emoteCoolLabel.setVisible(cool > 0).setText(cool > 0 ? String(cool) : '')
      }
    }

    const seconds = this.turnEnds === null ? null : left(this.turnEnds)
    if (seconds === this.shown) return
    this.shown = seconds
    this.clockBox.clear()
    this.clock.setText(seconds === null ? '' : String(seconds))
    if (seconds === null) return
    const urgent = seconds <= WARN_SECONDS
    drawPanel(this.clockBox, WIDTH - 68, SAFE.top + 68, 56, 36, urgent ? COLORS.red : COLORS.panel, COLORS.ink)
    this.clock.setColor(urgent ? '#ffffff' : '#1b1630')
    if (urgent && seconds > 0) sound.play('blip')
  }
}
