import type { BattleView } from '@qrm/shared'
import { sound } from '../audio.ts'
import { t } from '../i18n.ts'
import { SAFE, WIDTH, type BaseScene } from '../ui/base.ts'
import { COLORS, drawPanel, label } from '../ui/widgets.ts'
import { LAYOUTS } from './battle-actor.ts'

const WARN_SECONDS = 10

/** What only a match against a person shows: who they are, the turn clock and their connection. */
export class PvpHud {
  private readonly clock: Phaser.GameObjects.Text
  private readonly clockBox: Phaser.GameObjects.Graphics
  private readonly away: Phaser.GameObjects.Text
  private readonly awayBox: Phaser.GameObjects.Graphics
  /** When the server's countdowns run out, on the page's own clock. */
  private turnEnds: number | null = null
  private foeForfeits: number | null = null
  private shown: number | null = null

  constructor(scene: BaseScene, foeName: string) {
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
  }

  /** `at` is when the view arrived. */
  sync(view: BattleView, at: number) {
    this.turnEnds = view.timeLeft === null || view.phase === 'over' ? null : at + view.timeLeft
    this.foeForfeits = view.foeAway === null || view.phase === 'over' ? null : at + view.foeAway
  }

  stop() {
    this.turnEnds = null
    this.foeForfeits = null
    this.tick()
  }

  tick() {
    const left = (until: number) => Math.max(0, Math.ceil((until - performance.now()) / 1000))
    const gone = this.foeForfeits !== null
    this.awayBox.setVisible(gone)
    this.away.setVisible(gone)
    if (gone) this.away.setText(t('foeAway', { n: left(this.foeForfeits!) }))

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
