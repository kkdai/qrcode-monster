import {
  GEARS,
  REGIONS,
  SCAN_SURE_AFTER,
  TRAITS,
  damageOf,
  formatCardName,
  hasCaught,
  moveOf,
  type Action,
  type BattleEvent,
  type BattleView,
  type Element,
  type Fighter,
  type RegionId,
  type RuleId,
  type Side,
} from '@qrm/shared'
import { app, type BattleMessage } from '../app.ts'
import { itemTexture } from '../art/items.ts'
import { CLINIC_DOOR } from '../art/map.ts'
import { sound } from '../audio.ts'
import { errorText, getLanguage, t, trainerName } from '../i18n.ts'
import { loadWorld, updateWorld } from '../progress.ts'
import { BaseScene, HEIGHT, SAFE, WIDTH } from '../ui/base.ts'
import { showCloneResults } from '../ui/card-results.ts'
import { showRaidResults } from '../ui/raid-results.ts'
import { say, toast } from '../ui/dialog.ts'
import {
  burst,
  impact,
  popNumber,
  qrTexture,
  spawnWeakCallout,
  type CalloutHandle,
  type ImpactRecord,
  type RectBounds,
} from '../ui/fx.ts'
import { prefersReducedMotion, resolveImpact, type ImpactDecision } from '../ui/impact.ts'
import { calloutAnchor, computeWeakPlan, currentWeakStyle, type WeakPlan, type WeakStyle } from '../ui/weakness.ts'
import { moveName } from '../ui/monster-info.ts'
import { fadeIn, goTo, loading } from '../ui/screen.ts'
import { COLORS, drawPanel, label, squeeze, wait } from '../ui/widgets.ts'
import { Actor, DROP, LAYOUTS, type ActorInfo } from './battle-actor.ts'
import { arena } from './battle-arena.ts'
import { BattleMenu } from './battle-menu.ts'
import { PvpHud } from './battle-pvp.ts'
import { showMatchResults, showResults } from './battle-results.ts'

const ownInfo = (fighter: BattleView['you']['party'][number]) => ({
  ...fighter,
  ailment: fighter.ailment?.kind ?? null,
  buff: fighter.buff?.kind ?? null,
})

/** Plays back what the server reports. It never computes an outcome itself. */
export class BattleScene extends BaseScene {
  private stage: Phaser.GameObjects.Container | null = null
  private dimOverlay: Phaser.GameObjects.Rectangle | null = null
  private you!: Actor
  private foe!: Actor
  private menu!: BattleMenu
  private message!: Phaser.GameObjects.Text
  private dots!: Phaser.GameObjects.Graphics
  private ruleBox: Phaser.GameObjects.Graphics | null = null
  private ruleText: Phaser.GameObjects.Text | null = null
  private pityBox: Phaser.GameObjects.Graphics | null = null
  private pityText: Phaser.GameObjects.Text | null = null
  private cookieBox: Phaser.GameObjects.Graphics | null = null
  private cookieText: Phaser.GameObjects.Text | null = null
  private roundBox: Phaser.GameObjects.Graphics | null = null
  private roundText: Phaser.GameObjects.Text | null = null
  private view: BattleView | null = null
  private moveElement: Element | 'none' = 'none'
  /** Bumped when the scene starts or stops, so a pump left from an earlier battle gives up. */
  private run = 0
  private impactEpoch = 0
  private lastImpact: ImpactRecord | null = null
  private weakStyle: WeakStyle = 'd'
  private weakHitsInBattle = 0
  private activeCallout: CalloutHandle | null = null
  private lastCalloutBounds: RectBounds | null = null
  private lastNumberBounds: RectBounds | null = null
  private pvp: PvpHud | null = null
  /** Which choice the menu is showing, so an unrelated update leaves it where the player put it. */
  private offered: string | null = null
  private stopLoading: (() => void) | null = null
  private forfeited = false
  private firstCatch = false
  private catchPressed = false

  constructor() {
    super('battle')
  }

  create() {
    fadeIn(this)
    sound.music('battle')
    this.stage = null
    this.dimOverlay = null
    this.view = null
    this.pvp = null
    this.lastImpact = null
    this.weakStyle = currentWeakStyle()
    this.weakHitsInBattle = 0
    this.activeCallout = null
    this.lastCalloutBounds = null
    this.lastNumberBounds = null
    this.impactEpoch++
    this.ruleBox = null
    this.ruleText = null
    this.pityBox = null
    this.pityText = null
    this.cookieBox = null
    this.cookieText = null
    this.roundBox = null
    this.roundText = null
    this.offered = null
    this.forfeited = false
    this.firstCatch = false
    this.catchPressed = false
    const run = ++this.run
    app.onEmote = (side, emote) => {
      if (this.view && this.pvp) this.pvp.showEmote(side, this.view.side, emote)
    }
    this.onShutdown(() => {
      this.run++
      this.resetBattleVisuals()
      app.onEmote = () => {}
    })
    this.stopLoading = loading(this)
    void this.pump(run)
  }

  /** Diagnostics exposed only via `?e2e` test hooks. */
  debugBattle() {
    if (!this.view || !this.stage) return null
    return {
      cameraX: this.cameras.main.scrollX,
      cameraY: this.cameras.main.scrollY,
      stageX: this.stage.x,
      stageY: this.stage.y,
      stageScaleX: this.stage.scaleX,
      stageScaleY: this.stage.scaleY,
      dimAlpha: this.dimOverlay?.alpha ?? 0,
      weakStyle: this.weakStyle,
      weakHitsInBattle: this.weakHitsInBattle,
      callout: this.activeCallout?.bounds ?? null,
      lastCallout: this.lastCalloutBounds,
      lastNumber: this.lastNumberBounds,
      hudBoxes: {
        message: { x: 8, y: SAFE.top + 10, w: 344, h: 54 },
        foeCard: this.foe.cardBounds,
        youCard: this.you.cardBounds,
      },
      foe: this.foe.debugPose(),
      you: this.you.debugPose(),
      lastImpact: this.lastImpact,
    }
  }

  private resetBattleVisuals() {
    this.impactEpoch++
    this.activeCallout?.destroy()
    this.activeCallout = null
    if (this.dimOverlay?.active) {
      this.tweens.killTweensOf(this.dimOverlay)
      this.dimOverlay.setAlpha(0)
    }
    if (this.stage?.active) {
      this.tweens.killTweensOf(this.stage)
      this.stage.setScale(1).setPosition(0, 0)
    }
    if (this.view) {
      this.you?.resetPose()
      this.foe?.resetPose()
    }
  }

  private async hitFeedback(
    actor: Actor,
    decision: ImpactDecision,
    element: Element | 'none',
    aliveAfter: boolean,
    weakPlan?: WeakPlan,
    weakHitIndex = 0,
  ) {
    const epoch = this.impactEpoch
    const dirX = actor === this.foe ? 0.86 : -0.86
    const dirY = actor === this.foe ? -0.51 : 0.51
    actor.stopMotion()
    await impact(this, actor.sprite, {
      profile: decision.profile,
      weak: decision.weak,
      crit: decision.crit,
      weakPlan,
      weakHitIndex,
      stage: this.stage ?? undefined,
      dimOverlay: this.dimOverlay ?? undefined,
      card: actor.card,
      element,
      dirX,
      dirY,
      homeX: actor.homeX,
      homeY: actor.homeY,
      homeScale: actor.homeScale,
      centre: actor.centre,
      onCrackBar: (ms) => actor.crackBar(ms),
      isCancelled: () => epoch !== this.impactEpoch || app.battle.some((next) => next.type === 'battle.turn'),
      onRecord: (record) => {
        this.lastImpact = record
      },
    })
    if (this.stage?.active) {
      const stageMs = Math.max(decision.profile.shakeMs, weakPlan?.active ? weakPlan.zoomMs : 0)
      if (stageMs <= 265) this.stage.setScale(1).setPosition(0, 0)
    }
    actor.resetPose(aliveAfter)
  }

  update() {
    this.pvp?.tick()
  }

  private build(view: BattleView) {
    // After a reload the region is only known from the guardian's rule.
    const ruled = (Object.keys(REGIONS) as RegionId[]).find((region) => REGIONS[region].rule === view.rule)
    this.stage = this.add.container(0, 0)
    arena(this, view.kind, app.battleRegion ?? ruled ?? null, this.stage)
    // Overscanned dim sits between arena and actors so sprites, effects, and UI stay crisp.
    this.dimOverlay = this.add.rectangle(-32, -32, WIDTH + 64, HEIGHT + 64, 0x0c0820, 1).setOrigin(0).setAlpha(0)
    this.stage.add(this.dimOverlay)
    this.foe = new Actor(this, 'foe', view.kind === 'raid', this.stage)
    this.you = new Actor(this, 'you', false, this.stage)
    this.dots = this.add.graphics()
    const box = this.add.graphics()
    drawPanel(box, 8, SAFE.top + 10, 344, 54, COLORS.panel, COLORS.ink)
    this.message = label(this, 20, SAFE.top + 18, '', { size: 14, wrap: 320 })
    this.menu = new BattleMenu(
      this,
      (action) => this.choose(action),
      (text) => this.message.setText(text),
    )
    if (view.kind === 'pvp') {
      this.pvp = new PvpHud(this, this.foeName(view), {
        emotes: !view.clone,
        onEmote: (emote) => app.sendEmote(view.battleId, emote),
      })
    }
    if (view.rule) {
      this.ruleBox = this.add.graphics().setDepth(20)
      this.ruleText = label(this, 95, SAFE.top + 172, '', { size: 14, align: 'center' }).setOrigin(0.5).setDepth(21)
      this.drawRule(view)
    }
    if (view.kind === 'wild') {
      this.pityBox = this.add.graphics().setDepth(20)
      this.pityText = label(this, 95, SAFE.top + 154, '', { size: 14, align: 'center' }).setOrigin(0.5).setDepth(21).setVisible(false)
      this.cookieBox = this.add.graphics().setDepth(20)
      this.cookieText = label(this, 95, SAFE.top + 154, '', { size: 14, align: 'center' }).setOrigin(0.5).setDepth(21).setVisible(false)
      this.drawWildBadges(view)
    }
    if (view.kind === 'raid' && view.maxRounds !== undefined) {
      this.roundBox = this.add.graphics().setDepth(20)
      this.roundText = label(this, 301, SAFE.top + 86, '', { size: 14, align: 'center' }).setOrigin(0.5).setDepth(21)
      this.drawRound(view)
    }
  }

  private drawRound(view: BattleView) {
    if (!this.roundBox || !this.roundText || view.maxRounds === undefined) return
    this.roundBox.clear()
    const shown = Math.min(view.maxRounds, (view.round ?? 0) + 1)
    drawPanel(this.roundBox, 250, SAFE.top + 70, 102, 32, shown >= view.maxRounds ? COLORS.gold : COLORS.panel, COLORS.ink)
    this.roundText.setText(t('raidRoundBadge', { n: shown, max: view.maxRounds }))
  }

  private drawRule(view: BattleView) {
    if (!view.rule || !this.ruleBox || !this.ruleText) return
    const fills: Record<RuleId, number> = {
      hearth: 0xffc8a8,
      fog: 0xbce0ff,
      overload: 0xffe880,
      vines: 0xc2f0b0,
      noise: 0xe4ccff,
    }
    const shown = view.ruleNext ?? view.rule
    this.ruleBox.clear()
    const urgent = view.ruleIn === 1
    // Placed under the foe card and dots (aligned with x=8, w=174) so it never overlaps either sprite on 360x640.
    drawPanel(this.ruleBox, 8, SAFE.top + 156, 174, 32, urgent ? COLORS.gold : fills[shown], COLORS.ink)
    const rule = t(`rule_${shown}`)
    const caption =
      view.rule === 'noise'
        ? view.ruleIn === 1
          ? t('ruleNoiseBadgeNow', { rule })
          : t('ruleNoiseBadgeIn', { rule, n: view.ruleIn ?? 3 })
        : view.ruleIn === null
          ? t('ruleBadgeSwitch', { rule })
          : view.ruleIn === 1
            ? t('ruleBadgeNow', { rule })
            : t('ruleBadgeIn', { rule, n: view.ruleIn })
    this.ruleText.setText(caption)
  }

  private drawWildBadges(view: BattleView, cookieTurns = view.cookieTurns) {
    if (!this.pityBox || !this.pityText || !this.cookieBox || !this.cookieText) return
    this.pityBox.clear()
    this.cookieBox.clear()
    let nextY = SAFE.top + 140
    const showPity = view.captureBlock === null && (view.sureCapture || (view.scanMisses ?? 0) > 0)
    if (showPity) {
      drawPanel(this.pityBox, 8, nextY, 174, 28, view.sureCapture ? COLORS.gold : COLORS.panel, COLORS.ink)
      const text = view.sureCapture ? t('scanSureBadge') : t('scanMissBadge', { n: view.scanMisses!, max: SCAN_SURE_AFTER })
      this.pityText.setPosition(95, nextY + 14).setText(text).setVisible(true)
      squeeze(this.pityText, 162)
      nextY += 32
    } else {
      this.pityText.setVisible(false)
    }
    if (cookieTurns > 0) {
      drawPanel(this.cookieBox, 8, nextY, 174, 28, 0xffe4b0, COLORS.ink)
      this.cookieText.setPosition(95, nextY + 14).setText(t('cookieBadge', { n: cookieTurns })).setVisible(true)
      squeeze(this.cookieText, 162)
    } else {
      this.cookieText.setVisible(false)
    }
  }

  private async pump(run: number) {
    while (run === this.run) {
      const message = await app.battle.next()
      if (run !== this.run) return
      await this.handle(message, run)
    }
  }

  private async handle(message: BattleMessage, run: number) {
    switch (message.type) {
      case 'battle.state':
        this.pvp?.sync(message.view, message.at)
        if (!this.view) await this.open(message.view, message.at)
        else await this.apply(message.view)
        return this.offer()
      case 'battle.turn':
        this.pvp?.sync(message.view, message.at)
        if (!this.view) await this.open(message.view, message.at)
        this.hideMenu()
        for (const event of message.events) {
          // A slow or backgrounded device skips to the present once a newer turn has arrived.
          if (app.battle.some((next) => next.type === 'battle.turn')) break
          await this.play(event)
        }
        this.resetBattleVisuals()
        await this.apply(message.view)
        return this.offer()
      case 'battle.end': {
        const kind = this.view?.kind
        if (this.view) this.hideMenu()
        this.stopLoading?.()
        this.pvp?.stop()
        if (this.view?.clone) return showCloneResults(this, message.result, message.rewards, this.forfeited)
        if (message.rewards.raid) return showRaidResults(this, message.rewards.raid, message.rewards.quests)
        if (kind === 'pvp') return showMatchResults(this, message.result, message.rewards, message.player)
        const wildCapturable = kind === 'wild' && this.view?.captureBlock === null
        const source = app.battleSource
        await showResults(this, message.result, message.rewards, message.player, (text) => this.tell(text), {
          wild: wildCapturable,
          source,
        })
        if (run !== this.run || !this.scene.isActive()) return
        // A lost party always wakes up outside the town clinic.
        if (message.rewards.whiteout !== null) {
          localStorage.setItem('qrm.position', JSON.stringify({ map: 'town', x: CLINIC_DOOR.x, y: CLINIC_DOOR.y, facing: 'down' }))
          if (app.battleRegion === 'tower') app.notice = 'towerReset'
        }
        app.battleRegion = null
        app.clearBattleSource()
        return goTo(this, 'town')
      }
      case 'rejected':
        toast(this, errorText(message.code))
        this.offered = null
        return this.offer()
      case 'abort':
        if (this.view) this.hideMenu()
        this.stopLoading?.()
        app.clearBattleSource()
        app.notice = message.notice
        await app.refresh().catch(() => {})
        return goTo(this, 'town')
    }
  }

  private async open(view: BattleView, at: number) {
    this.stopLoading?.()
    this.stopLoading = null
    this.build(view)
    this.view = view
    this.pvp?.sync(view, at)
    const you = view.you.party[view.you.active]!
    await this.foe.enter({ ...view.foe.active, raid: view.kind === 'raid' })
    this.drawDots(view)
    const name = this.foe.displayName
    const intro =
      view.kind === 'raid'
        ? t('raidAppears', { name })
        : view.kind === 'wild'
          ? t(view.captureBlock === 'already_caught' ? 'knownAppears' : 'wildAppears', { name })
          : t('trainerSends', { trainer: this.foeName(), name })
    await this.narrate(intro, 800)
    await this.you.enter(ownInfo(you))
    // Reopened while a replacement is pending: the fallen one is not standing there.
    if (you.hp <= 0) this.you.sprite.setVisible(false)
    if (view.foe.active.hp <= 0) this.foe.sprite.setVisible(false)
    this.firstCatch = Boolean(view.kind === 'wild' && view.captureBlock === null && view.sureCapture && app.player && !hasCaught(app.player))
    if (view.rule) await this.narrate(t(`ruleIntro_${view.rule}`), 1100)
    if (view.kind === 'wild' && view.captureBlock === null && !this.firstCatch) {
      if (view.sureCapture) await this.narrate(t('scanSureOpen'), 900)
      else if ((view.scanMisses ?? 0) > 0) await this.narrate(t('scanMissOpen', { n: view.scanMisses!, max: SCAN_SURE_AFTER }), 850)
    }
  }

  /** A player's name is shown as typed; a trainer's is looked up; a masked card owner is localized. */
  private foeName(view = this.view!) {
    const { kind, foe } = view
    if (foe.fallbackCode) return formatCardName(null, foe.fallbackCode, getLanguage())
    return kind === 'trainer' ? trainerName(foe.name) : foe.name
  }

  private async apply(view: BattleView) {
    this.view = view
    // Turns missed while disconnected arrive only as a new view, possibly with another monster out.
    const settle = async (actor: Actor, info: ActorInfo) => {
      const hiddenActive = view.phase !== 'over' && !actor.sprite.visible && info.hp > 0
      const changed = actor.info.genome !== info.genome || actor.info.level !== info.level || hiddenActive
      if (changed && info.hp > 0) await actor.enter(info)
      else actor.sync(info)
    }
    await settle(this.you, ownInfo(view.you.party[view.you.active]!))
    await settle(this.foe, { ...view.foe.active, raid: view.kind === 'raid' })
    this.drawDots(view)
    this.drawRule(view)
    this.drawWildBadges(view)
    this.drawRound(view)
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

  private hideMenu() {
    this.menu.clear()
    this.offered = null
  }

  private offer() {
    const view = this.view!
    if (view.phase === 'over') return
    const key = `${view.turn}|${view.phase}|${view.submitted}`
    if (key === this.offered) return
    this.offered = key
    if (view.submitted || view.actions.length === 0) {
      this.message.setText(this.waitingText())
      this.menu.showWaiting(view)
    } else {
      const pebbleHint = this.takePebbleHint(view)
      this.menu.show(view, 'root', { pebbleHint, pulseCatch: this.firstCatch && !this.catchPressed })
    }
  }

  /** Shows a one-time hint when a wild capturable foe is healthy and a move could knock it out. */
  private takePebbleHint(view: BattleView): boolean {
    if (view.kind !== 'wild' || view.captureBlock !== null || view.sureCapture || view.phase !== 'choose') return false
    if (view.you.items.pebble <= 0 || view.foe.active.hp <= 1) return false
    if (view.foe.active.hp / view.foe.active.maxHp < 0.5) return false
    const playerId = app.player?.id
    if (!playerId || loadWorld(playerId).storiesSeen.includes('pebbleHint')) return false
    const you = view.you.party[view.you.active]!
    const foe: Fighter = {
      id: 'foe',
      genome: view.foe.active.genome,
      level: view.foe.active.level,
      hp: view.foe.active.hp,
      energy: 0,
      ailment: null,
      buff: null,
      trait: null,
      uses: 0,
      fresh: false,
      charge: 0,
      gear: null,
      gearUses: 0,
      moves: [],
    }
    const lethal = you.moves.some((move) => moveOf(move).power > 0 && damageOf(you, foe, move, false, 1) >= view.foe.active.hp)
    if (!lethal) return false
    updateWorld(playerId, (world) => {
      if (!world.storiesSeen.includes('pebbleHint')) world.storiesSeen.push('pebbleHint')
    })
    return true
  }

  private waitingText() {
    return t(this.view!.kind === 'pvp' && !this.view!.clone ? 'waitingFoe' : 'waiting')
  }

  private choose(action: Action) {
    const view = this.view!
    if (action.type === 'forfeit') this.forfeited = true
    if (action.type === 'capsule' || action.type === 'capsulePlus') this.catchPressed = true
    this.hideMenu()
    this.message.setText(this.waitingText())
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
          actor === this.you ? t('go', { name: entered }) : t('trainerSends', { trainer: this.foeName(), name: entered }),
        )
      }
      case 'move':
        this.moveElement = moveOf(event.move).element ?? 'none'
        this.message.setText(t('used', { name, move: moveName(event.move) }))
        if (moveOf(event.move).power > 0) await actor.lunge()
        else burst(this, ...actor.centre, this.moveElement)
        return wait(this, 260)
      case 'damage': {
        const decision = resolveImpact({
          damageRatio: event.amount / Math.max(1, actor.maxHp),
          effectiveness: event.effectiveness,
          crit: event.crit,
          ko: event.hp <= 0,
        })
        const { profile } = decision
        const weakHitIndex = decision.weak ? ++this.weakHitsInBattle : this.weakHitsInBattle
        const weakPlan = computeWeakPlan({
          style: this.weakStyle,
          weak: decision.weak,
          crit: decision.crit,
          ko: decision.ko,
          element: this.moveElement,
          defenderSide: actor.side,
          weakHitIndex,
          reducedMotion: prefersReducedMotion(),
        })
        burst(this, ...actor.centre, this.moveElement, 20, this.stage ?? undefined)
        const sfxToPlay = weakPlan.elementalSfx ?? profile.sfx
        sound.play(sfxToPlay)
        if (profile.duckMusic && sfxToPlay === 'hit') sound.duck(-4, 200)
        if (weakPlan.callout && weakPlan.calloutKey) {
          this.activeCallout?.destroy()
          const anchor = calloutAnchor(actor.side, DROP.foe, DROP.you)
          const color = decision.crit ? 0xffae42 : 0xfff2a6
          const handle = spawnWeakCallout(this, t(weakPlan.calloutKey), anchor, weakPlan.calloutSize, color, weakPlan.calloutMs, () => {
            if (this.activeCallout === handle) this.activeCallout = null
          })
          this.activeCallout = handle
          this.lastCalloutBounds = handle.bounds
        }
        await this.hitFeedback(actor, decision, this.moveElement, event.hp > 0, weakPlan, weakHitIndex)
        this.lastNumberBounds = popNumber(
          this,
          ...actor.centre,
          String(event.amount),
          weakPlan.numberColor,
          weakPlan.numberScale,
        )
        actor.setHp(event.hp)
        const showEffStrong = event.effectiveness > 1 && !weakPlan.replacesEffStrongText
        const notes = [
          event.crit ? t('crit') : '',
          showEffStrong ? t('effStrong') : event.effectiveness < 1 ? t('effWeak') : '',
          event.shielded ? t('shielded') : '',
        ].filter(Boolean)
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
      case 'cure':
        actor.setStatus(event.ailment, false)
        burst(this, ...actor.centre, 'heal')
        sound.play('heal')
        return this.narrate(t('cured', { name, status: t(event.ailment) }))
      case 'pebble':
        return this.throwPebble(actor, event.amount, event.hp)
      case 'cookie':
        return this.feedCookie(actor, event.turns)
      case 'eating':
        return this.munchCookie(actor)
      case 'cookieEnd':
        if (this.view) this.drawWildBadges(this.view, 0)
        if (event.interrupted) {
          sound.play('blip')
          await new Promise<void>((done) =>
            this.tweens.add({ targets: actor.sprite, y: actor.sprite.y - 14, yoyo: true, duration: 110, ease: 'Quad.out', onComplete: () => done() }),
          )
          return this.narrate(t('cookieInterrupted', { name }), 650)
        }
        return this.narrate(t('cookieFinished', { name }), 550)
      case 'rule':
        if (event.rule === 'hearth') {
          const decision = resolveImpact({
            damageRatio: (event.amount ?? 0) / Math.max(1, actor.maxHp),
            effectiveness: 1,
            crit: false,
            ko: false,
            minor: true,
          })
          burst(this, ...actor.centre, 'fire', 20, this.stage ?? undefined)
          sound.play(decision.profile.sfx)
          await this.hitFeedback(actor, decision, 'fire', (event.hp ?? actor.info.hp) > 0)
          popNumber(this, ...actor.centre, String(event.amount ?? 0), 0xff8a4a)
          if (event.hp !== undefined) actor.setHp(event.hp)
          return this.narrate(t('ruleHit_hearth', { name }))
        }
        if (event.rule === 'fog') {
          burst(this, ...actor.centre, 'water')
          sound.play('blip')
          return this.narrate(t('ruleHit_fog'), 520)
        }
        if (event.rule === 'overload') {
          burst(this, ...actor.centre, 'electric')
          sound.play('heal')
          popNumber(this, ...actor.centre, '+1⚡', 0xffe45c)
          return this.narrate(t('ruleHit_overload', { name }), 560)
        }
        actor.setStatus('regen', true)
        burst(this, ...actor.centre, 'wood')
        sound.play('heal')
        return this.narrate(t('ruleHit_vines', { name }), 560)
      case 'trait': {
        if (event.trait === 'reflector') actor.setStatus('shield', true)
        this.showTrait(actor, TRAITS[event.trait].name[getLanguage()])
        sound.play('blip')
        return this.narrate(t(`traitHit_${event.trait}`, { name }), 700)
      }
      case 'gear': {
        this.showTrait(actor, GEARS[event.gear].name[getLanguage()])
        sound.play('blip')
        if (event.target !== undefined && event.hp !== undefined) {
          const changed = this.actor(event.target)
          burst(this, ...changed.centre, event.target === event.side ? 'heal' : 'none')
          changed.setHp(event.hp)
        }
        return this.narrate(t(`gearHit_${event.gear}`, { name }), 700)
      }
      case 'burnDamage': {
        const decision = resolveImpact({
          damageRatio: event.amount / Math.max(1, actor.maxHp),
          effectiveness: 1,
          crit: false,
          ko: false,
          minor: true,
        })
        burst(this, ...actor.centre, 'fire', 20, this.stage ?? undefined)
        sound.play(decision.profile.sfx)
        await this.hitFeedback(actor, decision, 'fire', event.hp > 0)
        popNumber(this, ...actor.centre, String(event.amount), 0xff8a4a)
        actor.setHp(event.hp)
        return this.narrate(t('burnHurt', { name }))
      }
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
        if (event.side === this.view!.side) this.forfeited = true
        return
    }
  }

  /** A name strip beside the monster whose trait or gear just fired. */
  private showTrait(actor: Actor, name: string) {
    // Both sit in the free column right of centre: under the foe's platform, and above your own card.
    const y = actor === this.you ? LAYOUTS.you.hud.y - 32 : LAYOUTS.foe.sprite.y + 12
    const box = this.add.graphics().setDepth(22)
    drawPanel(box, 204, y, 148, 28, COLORS.gold, COLORS.ink)
    const text = label(this, 278, y + 14, name, { size: 14, align: 'center' }).setOrigin(0.5).setDepth(23)
    this.tweens.add({ targets: [box, text], alpha: 0, delay: 1100, duration: 250, onComplete: () => [box, text].forEach((part) => part.destroy()) })
  }

  private async throwPebble(actor: Actor, amount: number, hp: number) {
    const [tx, ty] = actor.centre
    this.message.setText(t('threwPebble', { name: actor.displayName }))
    const stone = this.add.image(110, DROP.you + 380, itemTexture(this, 'pebble')).setScale(1.6).setDepth(25)
    sound.play('pebble')
    await new Promise<void>((done) =>
      this.tweens.add({
        targets: stone,
        x: tx,
        y: ty,
        angle: 540,
        duration: 280,
        ease: 'Quad.out',
        onComplete: () => done(),
      }),
    )
    stone.destroy()
    const decision = resolveImpact({
      damageRatio: amount / Math.max(1, actor.maxHp),
      effectiveness: 1,
      crit: false,
      ko: false,
      minor: true,
    })
    burst(this, tx, ty, 'none', 20, this.stage ?? undefined)
    await this.hitFeedback(actor, decision, 'none', hp > 0)
    popNumber(this, tx, ty, String(amount), 0xe6e4f4)
    actor.setHp(hp)
    await wait(this, 360)
  }

  private async feedCookie(actor: Actor, turns: number) {
    const [tx, ty] = actor.centre
    this.message.setText(t('fedCookie', { name: actor.displayName }))
    const treat = this.add.image(110, DROP.you + 380, itemTexture(this, 'cookie')).setScale(1.8).setDepth(25)
    sound.play('cookie')
    await new Promise<void>((done) =>
      this.tweens.add({
        targets: treat,
        x: tx - 14,
        y: ty + 20,
        angle: 360,
        duration: 320,
        ease: 'Quad.out',
        onComplete: () => done(),
      }),
    )
    if (this.view) this.drawWildBadges(this.view, turns)
    await new Promise<void>((done) =>
      this.tweens.add({
        targets: actor.sprite,
        y: actor.sprite.y + 10,
        yoyo: true,
        repeat: 1,
        duration: 120,
        ease: 'Sine.inOut',
        onComplete: () => done(),
      }),
    )
    burst(this, tx, ty + 14, 'none', 26)
    treat.destroy()
    await wait(this, 320)
  }

  private async munchCookie(actor: Actor) {
    this.message.setText(t('foeEating', { name: actor.displayName }))
    sound.play('blip')
    await new Promise<void>((done) =>
      this.tweens.add({
        targets: actor.sprite,
        y: actor.sprite.y + 8,
        yoyo: true,
        repeat: 1,
        duration: 130,
        ease: 'Sine.inOut',
        onComplete: () => done(),
      }),
    )
    await wait(this, 260)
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
      this.foe.stopMotion()
      this.foe.sprite.clearTint().setVisible(false)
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
