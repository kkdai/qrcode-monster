import {
  COOKIE_MAX_USES,
  catchBonus,
  catchChance,
  effectiveness,
  monsterName,
  moveOf,
  speciesOf,
  statsOf,
  type Action,
  type BattleView,
  type ItemId,
  type MoveId,
} from '@qrm/shared'
import { sound } from '../audio.ts'
import { getLanguage, t } from '../i18n.ts'
import type { BaseScene } from '../ui/base.ts'
import { DROP } from './battle-actor.ts'
import { ELEMENT_COLORS, moveName } from '../ui/monster-info.ts'
import { COLORS, button, label, squeeze, type Button } from '../ui/widgets.ts'

export type MenuPage = 'root' | 'moves' | 'bag' | 'swap' | 'forfeit'

const DY = DROP.you

const SLOTS = [
  [8, DY + 512],
  [184, DY + 512],
  [8, DY + 576],
  [184, DY + 576],
] as const

const BAG_ITEMS: readonly ItemId[] = ['potion', 'potionBig', 'tonic', 'pebble', 'cookie', 'capsule', 'capsulePlus']

function itemDisabledReason(view: BattleView, item: ItemId): string {
  if (item === 'pebble' || item === 'cookie' || item === 'capsule' || item === 'capsulePlus') {
    if (view.captureBlock === 'already_caught') return t('bagBlockCaught')
    if (view.captureBlock === 'storage_full') return t('bagBlockFull')
    if (view.captureBlock) return t('bagBlockNotWild')
    if (item === 'pebble' && view.foe.active.hp <= 1) return t('pebbleFoeLow')
    if (item === 'cookie' && view.cookieTurns > 0) return t('cookieEatingNow')
    if (item === 'cookie' && view.cookiesUsed >= COOKIE_MAX_USES) return t('cookieLimitHit')
    if (view.you.items[item] <= 0) return t('bagOutOfItem')
    return t('bagBlockNotWild')
  }
  if (view.you.items[item] <= 0) return t('bagOutOfItem')
  if (item === 'tonic') return t('bagNoAilment')
  return t('bagFullHp')
}

function bagPrompt(view: BattleView): string | null {
  if (view.captureBlock === 'already_caught') return t('bagBlockCaught')
  if (view.captureBlock === 'storage_full') return t('bagBlockFull')
  if (view.captureBlock) return t('bagBlockNotWild')
  if (view.cookieTurns > 0) return t('cookieEatingNow')
  if (view.cookiesUsed >= COOKIE_MAX_USES && view.you.items.cookie > 0) return t('cookieLimitHit')
  if (view.foe.active.hp <= 1 && view.you.items.pebble > 0) return t('pebbleFoeLow')
  return null
}

/** The command area under the message box. Rebuilt for each page from the server's legal actions. */
export class BattleMenu {
  private readonly scene: BaseScene
  private readonly send: (action: Action) => void
  private readonly prompt: (text: string) => void
  private view: BattleView | null = null
  private parts: Array<{ destroy(): void }> = []
  private pulseTween: Phaser.Tweens.Tween | null = null
  private pulseActive = false

  constructor(scene: BaseScene, send: (action: Action) => void, prompt: (text: string) => void) {
    this.scene = scene
    this.send = send
    this.prompt = prompt
  }

  clear() {
    this.stopPulse()
    for (const part of this.parts.splice(0)) part.destroy()
  }

  private stopPulse() {
    this.pulseTween?.stop()
    this.pulseTween = null
  }

  show(view: BattleView, page: MenuPage = 'root', options: { pebbleHint?: boolean; pulseCatch?: boolean } = {}) {
    this.clear()
    this.view = view
    if (options.pulseCatch !== undefined) this.pulseActive = options.pulseCatch
    const you = view.you.party[view.you.active]!
    const name = you.nickname ?? monsterName(you.genome, you.level, getLanguage())
    if (view.phase === 'replace') {
      this.prompt(t('chooseNext'))
      return this.swapPage(view, false)
    }
    const rootPrompt = options.pebbleHint ? t('pebbleHint') : this.pulseActive ? t('firstCatchOpen') : t('whatWill', { name })
    this.prompt(page === 'root' ? rootPrompt : t('whatWill', { name }))
    if (page === 'moves') this.movesPage(view)
    else if (page === 'bag') this.bagPage(view)
    else if (page === 'swap') this.swapPage(view, true)
    else if (page === 'forfeit') this.forfeitPage(() => this.show(view))
    else this.rootPage(view, this.pulseActive)
  }

  /** Nothing left to choose this turn, though a PvP player may still give up. */
  showWaiting(view: BattleView) {
    this.clear()
    this.view = view
    if (view.kind !== 'pvp' || view.phase !== 'choose') return
    this.add(button(this.scene, { id: 'forfeit', x: 8, y: SLOTS[2][1], w: 344, h: 58, text: t('forfeit'), onPress: () => this.forfeitPage(() => this.showWaiting(view)) }))
  }

  private forfeitPage(back: () => void) {
    this.clear()
    const isRaid = this.view?.kind === 'raid'
    this.prompt(t(isRaid ? 'raidRetreatAsk' : 'forfeitAsk'))
    this.add(button(this.scene, { id: 'yes', x: 8, y: SLOTS[0][1], w: 344, h: 58, text: t(isRaid ? 'raidRetreatYes' : 'forfeitYes'), fill: COLORS.red, color: 0xffffff, onPress: () => this.send({ type: 'forfeit' }) }))
    this.add(button(this.scene, { id: 'back', x: 8, y: SLOTS[2][1], w: 344, h: 58, text: t('back'), sfx: 'cancel', onPress: back }))
  }

  private add(made: Button) {
    this.parts.push(made)
    return made
  }

  private back(y = DY + 576) {
    this.add(button(this.scene, { id: 'back', x: 8, y, w: 344, h: 52, text: t('back'), sfx: 'cancel', onPress: () => this.show(this.view!) }))
  }

  private energy(view: BattleView) {
    const energy = view.you.party[view.you.active]!.energy
    const g = this.scene.add.graphics()
    g.fillStyle(COLORS.ink).fillRoundedRect(178, DY + 422, 174, 22, 6)
    for (let i = 0; i < 5; i++) {
      g.fillStyle(i < energy ? 0x58d8f4 : 0x4a4262).fillRect(224 + i * 24, DY + 427, 20, 12)
      if (i < energy) g.fillStyle(0xffffff, 0.45).fillRect(224 + i * 24, DY + 427, 20, 3)
    }
    this.parts.push(g, label(this.scene, 186, DY + 424, '⚡', { size: 12, color: 0xffe45c }))
  }

  private rootPage(view: BattleView, pulseCatch: boolean) {
    this.energy(view)
    const can = (type: Action['type']) => view.actions.some((action) => action.type === type)
    if (view.kind === 'wild' && view.captureBlock === null) {
      this.catchButton(view, can, pulseCatch)
    }
    const entries = [
      { id: 'fight', text: t('fight'), fill: 0xffd8c8, enabled: can('move'), go: () => this.show(view, 'moves') },
      { id: 'swap', text: t('swap'), fill: 0xcfe8ff, enabled: can('switch'), go: () => this.show(view, 'swap') },
      { id: 'bag', text: t('bag'), fill: 0xd8f0c8, enabled: true, go: () => this.show(view, 'bag') },
      { id: 'run', text: t('run'), fill: 0xe8e0f4, enabled: can('run'), go: () => this.send({ type: 'run' }) },
    ]
    const noBag = view.kind === 'pvp' || view.kind === 'raid'
    if (noBag) {
      entries.splice(2, 2, { id: 'forfeit', text: t(view.kind === 'raid' ? 'raidRetreat' : 'forfeit'), fill: 0xe8e0f4, enabled: can('forfeit'), go: () => this.show(view, 'forfeit') })
    } else if (view.kind === 'trainer' && can('forfeit')) {
      entries[3] = { id: 'forfeit', text: t('forfeit'), fill: 0xe8e0f4, enabled: true, go: () => this.show(view, 'forfeit') }
    }
    entries.forEach((entry, i) => {
      this.add(button(this.scene, { id: entry.id, x: SLOTS[i]![0], y: SLOTS[i]![1], w: noBag && i === 2 ? 344 : 168, h: 58, size: 18, text: entry.text, fill: entry.fill, enabled: entry.enabled, onPress: entry.go }))
    })
  }

  private catchButton(view: BattleView, can: (type: Action['type']) => boolean, pulseCatch: boolean) {
    const bx = 8
    const by = DY + 450
    const bw = 344
    const bh = 56
    const usePlus = view.you.items.capsule <= 0 && view.you.items.capsulePlus > 0
    const item: 'capsule' | 'capsulePlus' = usePlus ? 'capsulePlus' : 'capsule'
    const count = usePlus ? view.you.items.capsulePlus : view.you.items.capsule
    const enabled = count > 0 && can(item)
    const dot = getLanguage() === 'en' ? ' · ' : '・'
    let subText: string
    if (count <= 0) {
      subText = `${t('capsule')} ×0`
    } else {
      const foe = view.foe.active
      const chance = catchChance(foe.genome, foe.hp, foe.maxHp, foe.ailment !== null, catchBonus(usePlus, view.cookieTurns > 0))
      const odds = view.sureCapture
        ? t('catchOddsSure')
        : chance >= 0.6
          ? t('catchOddsEasy')
          : chance >= 0.3
            ? t('catchOddsFair')
            : t('catchOddsHard')
      subText = `${t(item)} ×${count}${dot}${odds}`
    }
    const made = this.add(
      button(this.scene, {
        id: 'catch',
        x: bx,
        y: by,
        w: bw,
        h: bh,
        fill: COLORS.gold,
        enabled,
        onPress: () => {
          this.pulseActive = false
          this.stopPulse()
          this.send({ type: item })
        },
      }),
    )
    // Two-line layout keeps the main verb prominent while the detail line fits all 3 languages at crisp 12px.
    const alpha = enabled ? 1 : 0.75
    const title = label(this.scene, bw / 2, 17, t('catchBtn'), { size: 20, color: COLORS.ink, align: 'center' })
      .setOrigin(0.5)
      .setAlpha(alpha)
    const sub = label(this.scene, bw / 2, 39, subText, { size: 12, color: enabled ? 0x3b2c0a : COLORS.ink, align: 'center' })
      .setOrigin(0.5)
      .setFontSize(12)
      .setAlpha(alpha)
    made.container.add([title, sub])
    if (!enabled) {
      // Passive tap zone matching the bag page: explains where to get more frames without exposing an active target.
      const zone = this.scene.add.zone(bx + bw / 2, by + bh / 2, bw, bh).setInteractive({ useHandCursor: true })
      zone.on('pointerup', () => {
        sound.unlock()
        sound.play('cancel')
        this.prompt(t('catchNoFrames'))
      })
      this.parts.push(zone)
    } else if (pulseCatch) {
      const pulse = { s: 1 }
      const cx = bx + bw / 2
      const cy = by + bh / 2
      this.pulseTween = this.scene.tweens.add({
        targets: pulse,
        s: 1.025,
        yoyo: true,
        repeat: -1,
        duration: 520,
        ease: 'Sine.inOut',
        onUpdate: () => {
          if (!made.container.active) return
          made.container.setScale(pulse.s)
          made.container.setPosition(Math.round(cx - (bw * pulse.s) / 2), Math.round(cy - (bh * pulse.s) / 2))
        },
      })
    }
  }

  private movesPage(view: BattleView) {
    this.energy(view)
    const you = view.you.party[view.you.active]!
    const foe = speciesOf(view.foe.active.genome).element
    // Show every move brought along; the ones the server does not offer are greyed out.
    const legal = view.actions.flatMap((action) => (action.type === 'move' ? [action.move] : []))
    const known: MoveId[] = you.moves
    known.forEach((id, i) => {
      const move = moveOf(id)
      const [x, y] = [i % 2 ? 184 : 8, DY + 450 + Math.floor(i / 2) * 64]
      const made = this.add(button(this.scene, { id: `move-${i}`, x, y, w: 168, h: 60, enabled: legal.includes(id), onPress: () => this.send({ type: 'move', move: id }) }))
      const chip = this.scene.add.rectangle(8, 8, 6, 44, ELEMENT_COLORS[move.element ?? 'none']).setOrigin(0)
      const rate = move.power > 0 ? effectiveness(move.element, foe) : 1
      const hint = move.power === 0 ? t('support') : rate > 1 ? `▲${t('strong')}` : rate < 1 ? `▼${t('weak')}` : ''
      made.container.add([
        chip,
        label(this.scene, 20, 5, moveName(id), { size: 14 }),
        label(this.scene, 20, 33, `${t(`element_${move.element ?? 'none'}`)} ${move.power || '—'}`, { size: 12, color: 0x5a5078 }),
        label(this.scene, 160, 5, '●'.repeat(move.cost) || '0', { size: 12, color: 0x2088b0, align: 'right' }),
        label(this.scene, 160, 33, hint, { size: 12, color: rate > 1 ? 0xc0382a : 0x5a5078, align: 'right' }),
      ])
    })
    this.back()
  }

  private bagPage(view: BattleView) {
    const can = (type: Action['type']) => view.actions.some((action) => action.type === type)
    const why = bagPrompt(view)
    if (why) this.prompt(why)
    BAG_ITEMS.forEach((item, index) => {
      const x = index % 2 === 0 ? 8 : 184
      const y = DY + 434 + Math.floor(index / 2) * 51
      const enabled = can(item)
      const made = this.add(
        button(this.scene, {
          id: item,
          x,
          y,
          w: 168,
          h: 48,
          size: 14,
          text: `${t(item)} ×${view.you.items[item]}`,
          enabled,
          onPress: () => this.send({ type: item }),
        }),
      )
      if (made.label) squeeze(made.label, 156, 40)
      if (!enabled) {
        // Passive tap zone so clicking a greyed-out item explains why it cannot be used without exposing it as an active target.
        const reason = itemDisabledReason(view, item)
        const zone = this.scene.add.zone(x + 84, y + 24, 168, 48).setInteractive({ useHandCursor: true })
        zone.on('pointerup', () => {
          sound.unlock()
          sound.play('cancel')
          this.prompt(reason)
        })
        this.parts.push(zone)
      }
    })
    const back = this.add(
      button(this.scene, {
        id: 'back',
        x: 184,
        y: DY + 434 + 3 * 51,
        w: 168,
        h: 48,
        size: 14,
        text: t('back'),
        sfx: 'cancel',
        onPress: () => this.show(this.view!),
      }),
    )
    if (back.label) squeeze(back.label, 156, 40)
  }

  private swapPage(view: BattleView, cancellable: boolean) {
    view.you.party.forEach((member, index) => {
      const max = statsOf(member.genome, member.level).hp
      const name = member.nickname ?? monsterName(member.genome, member.level, getLanguage())
      const active = index === view.you.active && member.hp > 0
      this.add(
        button(this.scene, {
          id: `member-${index}`,
          x: 8,
          y: DY + 434 + index * 50,
          w: 344,
          h: 48,
          size: 14,
          text: `${active ? '▶ ' : ''}${name}  Lv.${member.level}  HP ${member.hp}/${max}`,
          enabled: view.actions.some((action) => action.type === 'switch' && action.index === index),
          onPress: () => this.send({ type: 'switch', index }),
        }),
      )
    })
    if (cancellable) this.back(DY + 584)
  }
}
