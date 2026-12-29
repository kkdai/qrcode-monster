import type Phaser from 'phaser'
import { stageOf, statsOf, monsterName, type Ailment, type Buff, type Genome } from '@qrm/shared'
import { monsterTexture, raidBossTexture, shadowTexture } from '../art/monsters.ts'
import { getLanguage, t } from '../i18n.ts'
import { EXTRA, SAFE, type BaseScene } from '../ui/base.ts'
import { bar, label, panel, squeeze, wait, COLORS } from '../ui/widgets.ts'

export interface ActorInfo {
  genome: Genome
  level: number
  nickname?: string
  hp: number
  maxHp?: number
  raid?: boolean
  ailment: Ailment | null
  buff: Buff | null
}

interface Layout {
  sprite: { x: number; y: number; scale: number; back: boolean; from: number }
  hud: { x: number; y: number; numbers: boolean }
}

/** How far each side moves down from the shortest layout: yours stays with the menu at the bottom. */
export const DROP = { you: SAFE.top + EXTRA, foe: SAFE.top + Math.round(EXTRA * 0.35) }

export const LAYOUTS: Record<'you' | 'foe', Layout> = {
  you: { sprite: { x: 100, y: DROP.you + 432, scale: 4, back: true, from: -120 }, hud: { x: 178, y: DROP.you + 342, numbers: true } },
  foe: { sprite: { x: 260, y: DROP.foe + 236, scale: 3, back: false, from: 480 }, hud: { x: 8, y: SAFE.top + 72, numbers: false } },
}

/** One side's sprite and status card. */
export class Actor {
  info!: ActorInfo
  readonly side: 'you' | 'foe'
  readonly sprite: Phaser.GameObjects.Image
  readonly card: Phaser.GameObjects.Container
  private readonly scene: BaseScene
  private readonly layout: Layout
  private readonly name: Phaser.GameObjects.Text
  private readonly level: Phaser.GameObjects.Text
  private readonly numbers: Phaser.GameObjects.Text
  private readonly status: Phaser.GameObjects.Text
  private readonly gauge: ReturnType<typeof bar>
  private readonly gaugeRect: { x: number; y: number; w: number; h: number }
  readonly cardBounds: { x: number; y: number; w: number; h: number }
  private breathing: Phaser.Tweens.Tween | null = null
  private crackOverlay: Phaser.GameObjects.Graphics | null = null

  constructor(scene: BaseScene, side: 'you' | 'foe', raid = false, stage?: Phaser.GameObjects.Container) {
    this.scene = scene
    this.side = side
    this.layout = LAYOUTS[side]
    const { sprite, hud } = this.layout
    shadowTexture(scene)
    const shadow = scene.add.image(sprite.x, sprite.y + 2, 'shadow').setScale(sprite.scale * 1.1)
    this.sprite = scene.add.image(sprite.from, sprite.y, '__DEFAULT').setOrigin(0.5, 46 / 48).setVisible(false)
    if (stage) stage.add([shadow, this.sprite])
    const showNumbers = hud.numbers || raid
    const width = raid ? 188 : 174
    const height = showNumbers ? 78 : 62
    this.cardBounds = { x: hud.x, y: hud.y, w: width, h: height }
    this.gaugeRect = { x: hud.x + 12, y: hud.y + 32, w: width - 24, h: 8 }
    const g = panel(scene, hud.x, hud.y, width, height)
    this.name = label(scene, hud.x + 10, hud.y + 7, '', { size: 14 })
    this.level = label(scene, hud.x + width - 10, hud.y + 8, '', { size: 12, align: 'right' })
    this.gauge = bar(scene, this.gaugeRect.x, this.gaugeRect.y, this.gaugeRect.w, this.gaugeRect.h, 1)
    this.numbers = label(scene, hud.x + width - 10, hud.y + 46, '', { size: 12, align: 'right' }).setVisible(showNumbers)
    this.status = label(scene, hud.x + 10, hud.y + 46, '', { size: 12, color: COLORS.red })
    this.card = scene.add.container(0, 0, [g, this.name, this.level, this.gauge.g, this.numbers, this.status])
    this.card.setVisible(false)
  }

  get maxHp() {
    return this.info.maxHp ?? statsOf(this.info.genome, this.info.level).hp
  }

  get displayName() {
    if (this.info.raid) return monsterName(this.info.genome, 30, getLanguage())
    return this.info.nickname ?? monsterName(this.info.genome, this.info.level, getLanguage())
  }

  get homeScale() {
    return this.info?.raid ? this.layout.sprite.scale * 1.25 : this.layout.sprite.scale
  }

  get homeX() {
    return this.layout.sprite.x
  }

  get homeY() {
    return this.layout.sprite.y
  }

  get centre(): [number, number] {
    return [this.layout.sprite.x, this.layout.sprite.y - this.homeScale * 22]
  }

  /** Replaces the creature shown, sliding it in. */
  async enter(info: ActorInfo) {
    this.info = { ...info }
    const { sprite } = this.layout
    const scale = this.homeScale
    this.stopMotion()
    this.sprite
      .clearTint()
      .setTexture(info.raid ? raidBossTexture(this.scene, info.genome) : monsterTexture(this.scene, info.genome, stageOf(info.level), sprite.back))
      .setPosition(sprite.from, sprite.y)
      .setScale(scale)
      .setAlpha(1)
      .setVisible(true)
    this.card.setPosition(0, 0).setVisible(true)
    this.draw(0)
    await new Promise<void>((done) => this.scene.tweens.add({ targets: this.sprite, x: sprite.x, duration: 380, ease: 'Back.out', onComplete: () => done() }))
    this.breathe()
  }

  stopMotion() {
    this.breathing?.remove()
    this.breathing = null
    this.clearCrack()
    this.scene.tweens.killTweensOf(this.sprite)
    this.scene.tweens.killTweensOf(this.card)
  }

  private clearCrack() {
    if (this.crackOverlay) {
      this.scene.tweens.killTweensOf(this.crackOverlay)
      if (this.crackOverlay.active) this.crackOverlay.destroy()
      this.crackOverlay = null
    }
  }

  /** Flashes jagged pixel fracture lines across the HP gauge before draining (weak style C). */
  crackBar(durationMs: number) {
    this.clearCrack()
    if (durationMs <= 0) return
    const { x, y, w, h } = this.gaugeRect
    const g = this.scene.add.graphics()
    g.lineStyle(2, 0x1b1630, 0.95)
    for (const frac of [0.28, 0.56, 0.78]) {
      const cx = x + Math.round(w * frac)
      g.lineBetween(cx - 3, y - 3, cx + 2, y + h * 0.45)
      g.lineBetween(cx + 2, y + h * 0.45, cx - 2, y + h + 3)
    }
    g.lineStyle(2, 0xfff4a8, 1)
    for (const frac of [0.28, 0.56, 0.78]) {
      const cx = x + Math.round(w * frac)
      g.lineBetween(cx - 2, y - 2, cx + 3, y + h * 0.45)
      g.lineBetween(cx + 3, y + h * 0.45, cx - 1, y + h + 2)
    }
    this.card.add(g)
    this.crackOverlay = g
    this.scene.tweens.add({
      targets: g,
      alpha: { from: 1, to: 0 },
      delay: Math.round(durationMs * 0.55),
      duration: Math.max(40, Math.round(durationMs * 0.45)),
      onComplete: () => {
        if (this.crackOverlay === g) this.crackOverlay = null
        if (g.active) g.destroy()
      },
    })
  }

  /** Snaps sprite and card back to exact home transform after an impact or interruption. */
  resetPose(resumeBreathing = true) {
    this.stopMotion()
    this.card.setPosition(0, 0)
    if (!this.info) return
    this.sprite.clearTint()
    if (this.sprite.visible) {
      this.sprite.setPosition(this.homeX, this.homeY).setScale(this.homeScale).setAlpha(1)
      if (resumeBreathing && this.info.hp > 0) this.breathe()
    }
  }

  breathe() {
    this.breathing?.remove()
    const scale = this.homeScale
    this.breathing = this.scene.tweens.add({ targets: this.sprite, scaleY: scale * 0.965, scaleX: scale * 1.02, yoyo: true, repeat: -1, duration: 820, ease: 'Sine.inOut' })
  }

  /** Brings the card in line with the server's view. */
  sync(info: ActorInfo) {
    this.info = { ...info }
    this.draw(250)
  }

  setHp(hp: number) {
    this.info.hp = hp
    this.draw(420)
  }

  setStatus(kind: Ailment | Buff, on: boolean) {
    if (kind === 'burn' || kind === 'paralyze') this.info.ailment = on ? kind : null
    else this.info.buff = on ? kind : null
    this.draw(0)
  }

  private draw(duration: number) {
    this.level.setText(this.info.raid ? t('raidBadge') : `Lv.${this.info.level}`)
    this.name.setText(this.displayName)
    squeeze(this.name, this.level.x - this.level.width - this.name.x - 2)
    this.gauge.set(this.info.hp / this.maxHp, duration)
    this.numbers.setVisible(this.layout.hud.numbers || Boolean(this.info.raid))
    this.numbers.setText(`${this.info.hp} / ${this.maxHp}`)
    this.status.setText([this.info.ailment, this.info.buff].flatMap((kind) => (kind ? [t(kind)] : [])).join(' '))
  }

  async lunge() {
    const { x, y } = this.layout.sprite
    const toward = this.layout.sprite.back ? 1 : -1
    await new Promise<void>((done) =>
      this.scene.tweens.add({ targets: this.sprite, x: x + 36 * toward, y: y - 16 * toward, yoyo: true, duration: 130, ease: 'Quad.in', onComplete: () => done() }),
    )
    this.sprite.setPosition(x, y)
  }

  async faint() {
    this.stopMotion()
    this.card.setPosition(0, 0)
    this.sprite.clearTint().setPosition(this.homeX, this.homeY).setScale(this.homeScale)
    await new Promise<void>((done) =>
      this.scene.tweens.add({ targets: this.sprite, y: this.homeY + 60, alpha: 0, duration: 420, ease: 'Quad.in', onComplete: () => done() }),
    )
    this.sprite.setVisible(false)
    await wait(this.scene, 120)
  }

  debugPose() {
    return {
      x: this.sprite.x,
      y: this.sprite.y,
      homeX: this.homeX,
      homeY: this.homeY,
      scaleX: this.sprite.scaleX,
      scaleY: this.sprite.scaleY,
      homeScale: this.info ? this.homeScale : this.layout.sprite.scale,
      cardX: this.card.x,
      cardY: this.card.y,
      visible: this.sprite.visible,
      hp: this.info?.hp ?? 0,
      maxHp: this.info ? this.maxHp : 0,
    }
  }
}
