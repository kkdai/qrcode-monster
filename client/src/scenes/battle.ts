import { moveOf, monsterName, type Action, type BattleEvent, type BattleView, type Element, type Side } from '@qrm/shared'
import { app, type BattleMessage } from '../app.ts'
import { sound } from '../audio.ts'
import { errorText, getLanguage, t, trainerName } from '../i18n.ts'
import { BaseScene, SAFE } from '../ui/base.ts'
import { say, toast } from '../ui/dialog.ts'
import { burst, impact, popNumber, qrTexture } from '../ui/fx.ts'
import { moveName } from '../ui/monster-info.ts'
import { fadeIn, goTo, loading } from '../ui/screen.ts'
import { COLORS, drawPanel, label, wait } from '../ui/widgets.ts'
import { Actor, DROP, LAYOUTS } from './battle-actor.ts'
import { arena } from './battle-arena.ts'
import { BattleMenu } from './battle-menu.ts'
import { showResults } from './battle-results.ts'

const ownInfo = (fighter: BattleView['you']['party'][number]) => ({
  ...fighter,
  ailment: fighter.ailment?.kind ?? null,
  buff: fighter.buff?.kind ?? null,
})

/** Plays back what the server reports. It never computes an outcome itself. */
export class BattleScene extends BaseScene {
  private you!: Actor
  private foe!: Actor
  private menu!: BattleMenu
  private message!: Phaser.GameObjects.Text
  private dots!: Phaser.GameObjects.Graphics
  private view: BattleView | null = null
  private moveElement: Element | 'none' = 'none'
  private alive = true
  private stopLoading: (() => void) | null = null

  constructor() {
    super('battle')
  }

  create() {
    fadeIn(this)
    sound.music('battle')
    this.alive = true
    this.view = null
    this.onShutdown(() => {
      this.alive = false
      app.inBattle = false
    })
    this.stopLoading = loading(this)
    void this.pump()
  }

  private build(view: BattleView) {
    arena(this, view.kind)
    this.foe = new Actor(this, 'foe')
    this.you = new Actor(this, 'you')
    this.dots = this.add.graphics()
    const box = this.add.graphics()
    drawPanel(box, 8, SAFE.top + 10, 344, 54, COLORS.panel, COLORS.ink)
    this.message = label(this, 20, SAFE.top + 18, '', { size: 14, wrap: 320 })
    this.menu = new BattleMenu(
      this,
      (action) => this.choose(action),
      (text) => this.message.setText(text),
    )
  }

  private async pump() {
    while (this.alive) {
      const message = await app.battle.next()
      if (!this.alive) return
      await this.handle(message)
    }
  }

  private async handle(message: BattleMessage) {
    switch (message.type) {
      case 'battle.state':
        if (!this.view) await this.open(message.view)
        else this.apply(message.view)
        return this.offer()
      case 'battle.turn':
        if (!this.view) await this.open(message.view)
        this.menu.clear()
        for (const event of message.events) {
          if (!this.alive) return
          await this.play(event)
        }
        this.apply(message.view)
        return this.offer()
      case 'battle.end':
        this.menu?.clear()
        await showResults(this, message.result, message.rewards, message.player, (text) => this.tell(text))
        // A lost party wakes up at the clinic.
        if (message.rewards.whiteout !== null) localStorage.removeItem('qrm.position')
        return goTo(this, 'town')
      case 'rejected':
        toast(this, errorText(message.code))
        return this.offer()
      case 'abort':
        this.menu?.clear()
        this.stopLoading?.()
        app.notice = message.notice
        await app.refresh().catch(() => {})
        return goTo(this, 'town')
    }
  }

  private async open(view: BattleView) {
    this.stopLoading?.()
    this.stopLoading = null
    this.build(view)
    this.view = view
    const you = view.you.party[view.you.active]!
    await this.foe.enter(view.foe.active)
    this.drawDots(view)
    const name = this.foe.displayName
    const intro =
      view.kind === 'wild'
        ? t(view.captureBlock === 'already_caught' ? 'knownAppears' : 'wildAppears', { name })
        : t('trainerSends', { trainer: view.kind === 'trainer' ? trainerName(view.foe.name) : view.foe.name, name })
    await this.narrate(intro, 800)
    await this.you.enter(ownInfo(you))
  }

  private apply(view: BattleView) {
    this.view = view
    this.you.sync(ownInfo(view.you.party[view.you.active]!))
    this.foe.sync(view.foe.active)
    this.drawDots(view)
  }

  /** Little markers under the foe card: how many of a trainer's monsters still stand. */
  private drawDots(view: BattleView) {
    this.dots.clear()
    if (view.foe.size < 2) return
    for (let i = 0; i < view.foe.size; i++) {
      this.dots.fillStyle(COLORS.ink).fillCircle(20 + i * 18, SAFE.top + 144, 7)
      this.dots.fillStyle(i < view.foe.standing ? COLORS.red : COLORS.grey).fillCircle(20 + i * 18, SAFE.top + 144, 5)
    }
  }

  private offer() {
    const view = this.view!
    if (view.phase === 'over') return
    if (view.submitted || view.actions.length === 0) {
      this.menu.clear()
      this.message.setText(t('waiting'))
    } else this.menu.show(view)
  }

  private choose(action: Action) {
    const view = this.view!
    this.menu.clear()
    this.message.setText(t('waiting'))
    if (!app.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action })) {
      // The socket is down; the state sent after reconnecting restores the menu.
      this.message.setText(t('connecting'))
    }
  }

  private async narrate(text: string, ms = 620) {
    this.message.setText(text)
    await wait(this, ms)
  }

  /** A message the player dismisses, used for results. */
  private tell(text: string) {
    return say(this, text)
  }

  private actor(side: Side) {
    return side === this.view!.side ? this.you : this.foe
  }

  private async play(event: BattleEvent) {
    if (event.type === 'capture') return this.capture(event.success, event.shakes)
    const actor = this.actor(event.side)
    const name = event.type === 'switch' ? '' : actor.displayName
    switch (event.type) {
      case 'switch': {
        await actor.enter({ genome: event.genome, level: event.level, ...(event.nickname ? { nickname: event.nickname } : {}), hp: event.hp, ailment: null, buff: null })
        const entered = actor.displayName
        return this.narrate(
          actor === this.you ? t('go', { name: entered }) : t('trainerSends', { trainer: trainerName(this.view!.foe.name), name: event.nickname ?? monsterName(event.genome, event.level, getLanguage()) }),
        )
      }
      case 'move':
        this.moveElement = moveOf(event.move).element ?? 'none'
        this.message.setText(t('used', { name, move: moveName(event.move) }))
        if (moveOf(event.move).power > 0) await actor.lunge()
        else burst(this, ...actor.centre, this.moveElement)
        return wait(this, 260)
      case 'damage': {
        const strong = event.effectiveness > 1 || event.crit
        burst(this, ...actor.centre, this.moveElement)
        sound.play(strong ? 'super' : 'hit')
        await impact(this, actor.sprite, strong)
        popNumber(this, ...actor.centre, String(event.amount), strong ? 0xffd23c : 0xffffff)
        actor.setHp(event.hp)
        const notes = [event.crit ? t('crit') : '', event.effectiveness > 1 ? t('effStrong') : event.effectiveness < 1 ? t('effWeak') : '', event.shielded ? t('shielded') : ''].filter(Boolean)
        if (event.shielded) actor.setStatus('shield', false)
        if (notes.length) return this.narrate(notes.join(' '), 700)
        return wait(this, 420)
      }
      case 'heal':
        burst(this, ...actor.centre, 'heal')
        sound.play('heal')
        popNumber(this, ...actor.centre, `+${event.amount}`, 0x7cf09a)
        actor.setHp(event.hp)
        return this.narrate(t('healed', { name, n: event.amount }))
      case 'burnDamage':
        burst(this, ...actor.centre, 'fire')
        sound.play('hit')
        popNumber(this, ...actor.centre, String(event.amount), 0xff8a4a)
        actor.setHp(event.hp)
        return this.narrate(t('burnHurt', { name }))
      case 'status':
        actor.setStatus(event.kind, true)
        burst(this, ...actor.centre, event.kind === 'burn' ? 'fire' : event.kind === 'paralyze' ? 'electric' : event.kind === 'regen' ? 'heal' : 'water')
        return this.narrate(t(`st_${event.kind}`, { name }))
      case 'expire':
        actor.setStatus(event.kind, false)
        return this.narrate(t('expired', { name, status: t(event.kind) }), 450)
      case 'paralyzed':
        burst(this, ...actor.centre, 'electric')
        return this.narrate(t('paralyzed', { name }))
      case 'faint':
        sound.play('faint')
        await actor.faint()
        return this.narrate(t('fainted', { name }))
      case 'run':
        sound.play('cancel')
        return this.narrate(t('ranAway'))
      case 'forfeit':
        return
    }
  }

  /** The seal frame flies over, closes round the target and shakes before the verdict. */
  private async capture(success: boolean, shakes: number) {
    const [x, y] = this.foe.centre
    this.message.setText(t('throwCapsule'))
    const frame = this.add.container(70, DROP.you + 420).setDepth(25)
    const g = this.add.graphics()
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1]] as const) {
      g.fillStyle(COLORS.ink).fillRect(dx * 22 - 11, dy * 22 - 11, 22, 22)
      g.fillStyle(0xffe27a).fillRect(dx * 22 - 8, dy * 22 - 8, 16, 16)
      g.fillStyle(COLORS.ink).fillRect(dx * 22 - 4, dy * 22 - 4, 8, 8)
    }
    g.lineStyle(3, 0xffe27a).strokeRect(-36, -36, 72, 72)
    frame.add(g)
    sound.play('throw')
    const tween = (config: Omit<Phaser.Types.Tweens.TweenBuilderConfig, 'targets'>, targets: object = frame) =>
      new Promise<void>((done) => this.tweens.add({ ...config, targets, onComplete: () => done() }))
    await tween({ x, y, angle: 360, scale: 2.2, duration: 420, ease: 'Quad.out' })
    this.foe.sprite.setTintFill(0xffe27a)
    await Promise.all([
      tween({ scale: 0.7, duration: 420, ease: 'Back.in' }),
      tween({ scaleX: 0, scaleY: 0, alpha: 0.3, duration: 420, ease: 'Quad.in' }, this.foe.sprite),
    ])
    for (let i = 0; i < shakes; i++) {
      await wait(this, 260)
      sound.play('shake')
      await tween({ angle: { from: -22, to: 22 }, duration: 90, yoyo: true, repeat: 1 })
      frame.setAngle(0)
    }
    await wait(this, 300)
    if (success) {
      sound.play('catch')
      const code = this.add.image(x, y, qrTexture(this)).setScale(1).setDepth(26)
      burst(this, x, y, 'none', 27)
      frame.destroy()
      await tween({ scale: 5, duration: 260, ease: 'Back.out' }, code)
      await this.narrate(t('captured', { name: this.foe.displayName }), 900)
      await tween({ alpha: 0, scale: 7, duration: 250 }, code)
      code.destroy()
      return
    }
    frame.destroy()
    burst(this, x, y, 'none', 27)
    this.foe.sprite.clearTint()
    await tween({ scaleX: LAYOUTS.foe.sprite.scale, scaleY: LAYOUTS.foe.sprite.scale, alpha: 1, duration: 220, ease: 'Back.out' }, this.foe.sprite)
    await this.narrate(t('brokeFree', { name: this.foe.displayName }))
  }
}
