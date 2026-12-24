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
  readonly sprite: Phaser.GameObjects.Image
  private readonly scene: BaseScene
  private readonly layout: Layout
  private readonly name: Phaser.GameObjects.Text
  private readonly level: Phaser.GameObjects.Text
  private readonly numbers: Phaser.GameObjects.Text
  private readonly status: Phaser.GameObjects.Text
  private readonly gauge: ReturnType<typeof bar>
  private readonly card: Phaser.GameObjects.Container
  private breathing: Phaser.Tweens.Tween | null = null

  constructor(scene: BaseScene, side: 'you' | 'foe', raid = false) {
    this.scene = scene
    this.layout = LAYOUTS[side]
    const { sprite, hud } = this.layout
    shadowTexture(scene)
    scene.add.image(sprite.x, sprite.y + 2, 'shadow').setScale(sprite.scale * 1.1)
    this.sprite = scene.add.image(sprite.from, sprite.y, '__DEFAULT').setOrigin(0.5, 46 / 48).setVisible(false)
    const showNumbers = hud.numbers || raid
    const width = raid ? 188 : 174
    const height = showNumbers ? 78 : 62
    const g = panel(scene, hud.x, hud.y, width, height)
    this.name = label(scene, hud.x + 10, hud.y + 7, '', { size: 14 })
    this.level = label(scene, hud.x + width - 10, hud.y + 8, '', { size: 12, align: 'right' })
    this.gauge = bar(scene, hud.x + 12, hud.y + 32, width - 24, 8, 1)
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

  get centre(): [number, number] {
    const scale = this.info?.raid ? this.layout.sprite.scale * 1.25 : this.layout.sprite.scale
    return [this.sprite.x, this.layout.sprite.y - scale * 22]
  }

  /** Replaces the creature shown, sliding it in. */
  async enter(info: ActorInfo) {
    this.info = { ...info }
    const { sprite } = this.layout
    const scale = info.raid ? sprite.scale * 1.25 : sprite.scale
    this.breathing?.remove()
    this.sprite
      .setTexture(info.raid ? raidBossTexture(this.scene, info.genome) : monsterTexture(this.scene, info.genome, stageOf(info.level), sprite.back))
      .setPosition(sprite.from, sprite.y)
      .setScale(scale)
      .setAlpha(1)
      .setVisible(true)
    this.card.setVisible(true)
    this.draw(0)
    await new Promise<void>((done) => this.scene.tweens.add({ targets: this.sprite, x: sprite.x, duration: 380, ease: 'Back.out', onComplete: () => done() }))
    this.breathe()
  }

  private breathe() {
    const scale = this.info.raid ? this.layout.sprite.scale * 1.25 : this.layout.sprite.scale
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
  }

  async faint() {
    this.breathing?.remove()
    await new Promise<void>((done) =>
      this.scene.tweens.add({ targets: this.sprite, y: this.sprite.y + 60, alpha: 0, duration: 420, ease: 'Quad.in', onComplete: () => done() }),
    )
    this.sprite.setVisible(false)
    await wait(this.scene, 120)
  }
}
