import { MAX_PARTY, MAX_LEVEL, TRAITS, TRAIT_LEVEL, activeTrait, expToNext, monsterName, movesOf, speciesOf, statsOf, traitOf, type MonsterSave } from '@qrm/shared'
import { app } from '../app.ts'
import { monsterImage } from '../art/monsters.ts'
import { sound } from '../audio.ts'
import { errorText, getLanguage, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BOTTOM, BaseScene, EXTRA, HEIGHT, SAFE, WIDTH } from '../ui/base.ts'
import { choose, confirm, say, toast } from '../ui/dialog.ts'
import { prompt } from '../ui/input.ts'
import { elementChip, moveName, rarityColor, statLine } from '../ui/monster-info.ts'
import { openShareModal } from '../ui/share-modal.ts'
import { backdrop, fadeIn, goTo, header } from '../ui/screen.ts'
import { COLORS, bar, button, label, panel, type Button } from '../ui/widgets.ts'

const GRID_TOP = SAFE.top + 346
const PAGER = BOTTOM - 56
/** As many rows of the storage grid as fit above the pager. */
const PER_PAGE = 4 * Math.floor((PAGER - GRID_TOP) / 78)

export const nameOf = (monster: MonsterSave) => monster.nickname ?? monsterName(monster.genome, monster.level, getLanguage())

export class PartyScene extends BaseScene {
  private page = 0

  constructor() {
    super('party')
  }

  create(data: { open?: string }) {
    fadeIn(this)
    backdrop(this, 0x2f5a6b, 0x122030)
    header(this, t('party'), () => goTo(this, 'town'))
    const player = app.player!
    for (let slot = 0; slot < MAX_PARTY; slot++) this.partyCard(slot, player.monsters[player.party[slot] ?? ''])

    const stored = Object.values(player.monsters)
      .filter((monster) => !player.party.includes(monster.id))
      .sort((a, b) => b.caughtAt - a.caughtAt)
    const pages = Math.max(1, Math.ceil(stored.length / PER_PAGE))
    this.page = Math.min(this.page, pages - 1)
    label(this, 12, GRID_TOP - 28, `${t('storage')} ${stored.length}`, { size: 16, color: 0xffffff })
    stored.slice(this.page * PER_PAGE, (this.page + 1) * PER_PAGE).forEach((monster, i) => {
      const [x, y] = [8 + (i % 4) * 87, GRID_TOP + Math.floor(i / 4) * 78]
      const cell = button(this, { id: `stored-${i}`, x, y, w: 83, h: 74, onPress: () => this.details(monster.id) })
      cell.container.add([monsterImage(this, 41, 50, monster.genome, monster.level, 1), label(this, 41, 50, `Lv.${monster.level}`, { size: 12, align: 'center' })])
    })
    if (pages > 1) {
      const turn = (by: number) => () => {
        this.page = (this.page + by + pages) % pages
        this.scene.restart({})
      }
      button(this, { id: 'prev', x: 90, y: PAGER, w: 56, h: 48, text: '‹', size: 24, onPress: turn(-1) })
      button(this, { id: 'next', x: 214, y: PAGER, w: 56, h: 48, text: '›', size: 24, onPress: turn(1) })
      label(this, WIDTH / 2, PAGER + 14, `${this.page + 1}/${pages}`, { color: 0xffffff, align: 'center' })
    }
    if (data?.open && player.monsters[data.open]) this.details(data.open)
  }

  private partyCard(slot: number, monster: MonsterSave | undefined) {
    const y = SAFE.top + 68 + slot * 82
    if (!monster) {
      panel(this, 8, y, WIDTH - 16, 76, 0x3a4a5a)
      label(this, WIDTH / 2, y + 28, t('emptySlot'), { color: 0xc4d4e0, align: 'center' })
      return
    }
    const max = statsOf(monster.genome, monster.level).hp
    const card = button(this, { id: `party-${slot}`, x: 8, y, w: WIDTH - 16, h: 76, onPress: () => this.details(monster.id) })
    const down = monster.hp === 0
    const gauge = bar(this, 90, 40, 160, 8, monster.hp / max)
    const picture = monsterImage(this, 46, 66, monster.genome, monster.level, 1.5)
    // A fainted monster must be obvious: the pixel zero is easy to misread as an eight.
    if (down) picture.setTint(0x6a6478).setAlpha(0.8)
    card.container.add([
      picture,
      label(this, 90, 9, nameOf(monster), { size: 16 }),
      label(this, WIDTH - 30, 11, `Lv.${monster.level}`, { size: 14, align: 'right' }),
      gauge.g,
      label(this, WIDTH - 30, 50, `HP ${monster.hp}/${max}`, { size: 12, align: 'right', ...(down ? { color: COLORS.red } : {}) }),
    ])
  }

  /** Drawn below depth 100, where dialogs and prompts open. */
  private details(id: string) {
    const player = app.player!
    const monster = player.monsters[id]!
    const { genome, level } = monster
    const species = speciesOf(genome)
    const close = this.openModal()
    const made: Array<{ destroy(): void }> = []
    const buttons: Button[] = []
    const dismiss = () => {
      for (const object of made) object.destroy()
      for (const b of buttons) b.destroy()
      close()
    }
    // The sheet rides the bottom edge so its buttons are under the thumb.
    const dy = SAFE.top + EXTRA
    const add = <T extends Phaser.GameObjects.GameObject & { setDepth(depth: number): unknown }>(object: T) => {
      object.setDepth(51)
      made.push(object)
      return object
    }
    add(this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0c0820, 0.75).setOrigin(0).setInteractive()).setDepth(50)
    add(panel(this, 8, dy + 64, WIDTH - 16, 570)).setDepth(50)
    add(monsterImage(this, 82, dy + 214, genome, level, 3))
    this.tweens.add({ targets: made.at(-1) as Phaser.GameObjects.Image, scaleY: 2.9, yoyo: true, repeat: -1, duration: 800 })
    add(label(this, 160, dy + 78, nameOf(monster), { size: 18, wrap: 180 }))
    if (monster.nickname) add(label(this, 160, dy + 102, monsterName(genome, level, getLanguage()), { size: 12, color: 0x5a5078 }))
    for (const object of elementChip(this, 160, dy + 122, genome)) add(object)
    add(label(this, 210, dy + 122, t(`rarity_${species.rarity}`), { size: 12, color: rarityColor(genome) }))
    const max = statsOf(genome, level).hp
    add(label(this, 160, dy + 146, `Lv.${level}   HP ${monster.hp}/${max}`, { size: 14, ...(monster.hp === 0 ? { color: COLORS.red } : {}) }))
    add(bar(this, 162, dy + 172, 170, 8, monster.hp / max).g)
    add(bar(this, 162, dy + 190, 170, 5, level >= MAX_LEVEL ? 1 : monster.exp / expToNext(level), 0x58b8f4).g)
    add(label(this, 160, dy + 200, level >= MAX_LEVEL ? 'MAX' : `EXP ${monster.exp}/${expToNext(level)}`, { size: 12, color: 0x5a5078 }))
    statLine(statsOf(genome, level)).forEach((line, i) => add(label(this, 28 + (i % 2) * 160, dy + 234 + Math.floor(i / 2) * 26, line, { size: 14 })))
    add(label(this, 28, dy + 292, t('moves'), { size: 14, color: 0x5a5078 }))
    movesOf(genome, level).forEach((move, i) => add(label(this, 28 + (i % 2) * 160, dy + 318 + Math.floor(i / 2) * 26, `・${moveName(move)}`, { size: 14 })))

    const trait = TRAITS[traitOf(genome)]
    const awake = activeTrait(genome, level) !== null
    const heading = awake ? t('trait') : t('traitLocked', { n: TRAIT_LEVEL })
    add(label(this, 28, dy + 370, `${heading}：${trait.name[getLanguage()]}`, { size: 14, color: awake ? 0x8a3a9a : 0x5a5078 }))
    if (awake) add(label(this, 28, dy + 392, trait.description[getLanguage()], { size: 14, wrap: 312 }))

    const actions: Array<{ id: string; text: string; run: () => Promise<void> | void }> = []
    const slot = player.party.indexOf(id)
    if (slot > 0) actions.push({ id: 'lead', text: t('toLead'), run: () => this.setParty([id, ...player.party.filter((other) => other !== id)], id) })
    if (slot < 0) actions.push({ id: 'join', text: t('toParty'), run: () => this.join(id) })
    else actions.push({ id: 'store', text: t('toStorage'), run: () => (player.party.length > 1 ? this.setParty(player.party.filter((other) => other !== id)) : say(this, t('keepOne'), 120)) })
    actions.push({ id: 'rename', text: t('rename'), run: () => this.rename(id) })
    actions.push({ id: 'release', text: t('release'), run: () => this.release(id) })
    actions.forEach((action, i) => {
      const made = button(this, {
        id: action.id,
        x: 24 + (i % 2) * 160,
        y: dy + 440 + Math.floor(i / 2) * 60,
        w: 152,
        h: 54,
        size: 14,
        text: action.text,
        ...(action.id === 'release' ? { fill: 0xffd0d0 } : {}),
        onPress: () => void action.run(),
      })
      made.container.setDepth(52)
      buttons.push(made)
    })
    const closer = button(this, { id: 'back', x: 24, y: dy + 562, w: 152, h: 56, text: t('back'), sfx: 'cancel', onPress: dismiss })
    closer.container.setDepth(52)
    buttons.push(closer)
    const sharer = button(this, {
      id: 'share',
      x: 184,
      y: dy + 562,
      w: 152,
      h: 56,
      text: t('share'),
      fill: COLORS.gold,
      onPress: () => void openShareModal(this, player, monster),
    })
    sharer.container.setDepth(52)
    buttons.push(sharer)
  }

  private async change(task: () => Promise<void>, open?: string) {
    try {
      await task()
      this.scene.restart(open ? { open } : {})
    } catch (error) {
      toast(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }

  private setParty(ids: string[], open?: string) {
    return this.change(() => app.post('/api/party', { ids }), open)
  }

  private async join(id: string) {
    const player = app.player!
    if (player.party.length < MAX_PARTY) return this.setParty([...player.party, id], id)
    const out = await choose<string | null>(this, t('swapWith'), [
      ...player.party.map((member, i) => ({ id: `swap-${i}`, text: `${nameOf(player.monsters[member]!)}  Lv.${player.monsters[member]!.level}`, value: member })),
      { id: 'cancel', text: t('cancel'), value: null },
    ], 120)
    if (out) await this.setParty(player.party.map((member) => (member === out ? id : member)), id)
  }

  private async rename(id: string) {
    const monster = app.player!.monsters[id]!
    const nickname = await prompt(this, t('rename'), { placeholder: t('nicknamePlaceholder'), maxLength: 12, value: monster.nickname ?? '', allowEmpty: true })
    if (nickname !== null) await this.change(() => app.post(`/api/monsters/${id}/nickname`, { nickname }), id)
  }

  private async release(id: string) {
    const player = app.player!
    if (player.party.length === 1 && player.party[0] === id) return say(this, t('keepOne'), 120)
    if (!(await confirm(this, t('releaseAsk', { name: nameOf(player.monsters[id]!) })))) return
    sound.play('cancel')
    await this.change(() => app.post(`/api/monsters/${id}/release`))
  }
}
