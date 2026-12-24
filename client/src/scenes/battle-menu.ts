import { effectiveness, monsterName, moveOf, speciesOf, statsOf, type Action, type BattleView, type MoveId } from '@qrm/shared'
import { getLanguage, t } from '../i18n.ts'
import type { BaseScene } from '../ui/base.ts'
import { DROP } from './battle-actor.ts'
import { ELEMENT_COLORS, moveName } from '../ui/monster-info.ts'
import { COLORS, button, label, type Button } from '../ui/widgets.ts'

export type MenuPage = 'root' | 'moves' | 'bag' | 'swap' | 'forfeit'

const DY = DROP.you

const SLOTS = [
  [8, DY + 512],
  [184, DY + 512],
  [8, DY + 576],
  [184, DY + 576],
] as const

/** The command area under the message box. Rebuilt for each page from the server's legal actions. */
export class BattleMenu {
  private readonly scene: BaseScene
  private readonly send: (action: Action) => void
  private readonly prompt: (text: string) => void
  private view: BattleView | null = null
  private parts: Array<{ destroy(): void }> = []

  constructor(scene: BaseScene, send: (action: Action) => void, prompt: (text: string) => void) {
    this.scene = scene
    this.send = send
    this.prompt = prompt
  }

  clear() {
    for (const part of this.parts.splice(0)) part.destroy()
  }

  show(view: BattleView, page: MenuPage = 'root') {
    this.clear()
    this.view = view
    const you = view.you.party[view.you.active]!
    const name = you.nickname ?? monsterName(you.genome, you.level, getLanguage())
    if (view.phase === 'replace') {
      this.prompt(t('chooseNext'))
      return this.swapPage(view, false)
    }
    this.prompt(t('whatWill', { name }))
    if (page === 'moves') this.movesPage(view)
    else if (page === 'bag') this.bagPage(view)
    else if (page === 'swap') this.swapPage(view, true)
    else if (page === 'forfeit') this.forfeitPage(() => this.show(view))
    else this.rootPage(view)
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

  private rootPage(view: BattleView) {
    this.energy(view)
    const can = (type: Action['type']) => view.actions.some((action) => action.type === type)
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
    const why =
      view.captureBlock === 'already_caught'
        ? t('capsuleCaught')
        : view.captureBlock === 'storage_full'
          ? t('capsuleFull')
          : view.captureBlock
            ? t('capsuleNotWild')
            : ''
    if (why) this.prompt(why)
    const rows = [
      { id: 'potion' as const, x: 8, y: DY + 454 },
      { id: 'potionBig' as const, x: 184, y: DY + 454 },
      { id: 'tonic' as const, x: 8, y: DY + 512 },
      { id: 'capsule' as const, x: 184, y: DY + 512 },
      { id: 'capsulePlus' as const, x: 8, y: DY + 570 },
    ]
    for (const item of rows) {
      this.add(
        button(this.scene, {
          id: item.id,
          x: item.x,
          y: item.y,
          w: 168,
          h: 52,
          size: 14,
          text: `${t(item.id)} ×${view.you.items[item.id]}`,
          enabled: can(item.id),
          onPress: () => this.send({ type: item.id }),
        }),
      )
    }
    this.add(
      button(this.scene, {
        id: 'back',
        x: 184,
        y: DY + 570,
        w: 168,
        h: 52,
        size: 14,
        text: t('back'),
        sfx: 'cancel',
        onPress: () => this.show(this.view!),
      }),
    )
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
