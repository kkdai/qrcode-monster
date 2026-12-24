import { MAX_LEVEL, MAX_PARTY, monsterName, statsOf, type MonsterSave } from '@qrm/shared'
import { app } from '../app.ts'
import { monsterImage } from '../art/monsters.ts'
import { errorText, getLanguage, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BOTTOM, BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { choose, say, toast } from '../ui/dialog.ts'
import { prompt } from '../ui/input.ts'
import { openMonsterDetail, type MonsterDetailAction } from '../ui/monster-detail.ts'
import { releaseSingle } from '../ui/release-dialog.ts'
import { backdrop, fadeIn, goTo, header } from '../ui/screen.ts'
import { drawLockIcon } from '../ui/storage-widgets.ts'
import { COLORS, bar, button, label, panel } from '../ui/widgets.ts'

const GRID_TOP = SAFE.top + 386
const PAGER = BOTTOM - 56
/** As many rows of the storage grid as fit above the pager. */
const PER_PAGE = 4 * Math.floor((PAGER - GRID_TOP) / 78)

export const nameOf = (monster: MonsterSave) => monster.nickname ?? monsterName(monster.genome, monster.level, getLanguage())

export class PartyScene extends BaseScene {
  private page = 0

  constructor() {
    super('party')
  }

  create(data?: { open?: string; toastMsg?: string }) {
    fadeIn(this)
    backdrop(this, 0x2f5a6b, 0x122030)
    header(this, t('party'), () => goTo(this, 'town'))
    const player = app.player!
    for (let slot = 0; slot < MAX_PARTY; slot++) this.partyCard(slot, player.monsters[player.party[slot] ?? ''])

    button(this, { id: 'presets', x: 8, y: SAFE.top + 288, w: 168, h: 48, size: 14, text: t('presets'), onPress: () => goTo(this, 'presets') })
    button(this, { id: 'storage-manage', x: 184, y: SAFE.top + 288, w: 168, h: 48, size: 14, text: t('storageManage'), onPress: () => goTo(this, 'storage') })

    const stored = Object.values(player.monsters)
      .filter((monster) => !player.party.includes(monster.id))
      .sort((a, b) => b.caughtAt - a.caughtAt)
    const pages = Math.max(1, Math.ceil(stored.length / PER_PAGE))
    this.page = Math.min(this.page, pages - 1)
    label(this, WIDTH / 2, SAFE.top + 340, t('pvpPartyNote'), { size: 14, color: 0xcfe4f0, align: 'center' })
    label(this, 12, GRID_TOP - 24, `${t('storage')} ${stored.length}`, { size: 16, color: 0xffffff })
    stored.slice(this.page * PER_PAGE, (this.page + 1) * PER_PAGE).forEach((monster, i) => {
      const [x, y] = [8 + (i % 4) * 87, GRID_TOP + Math.floor(i / 4) * 78]
      const cell = button(this, { id: `stored-${i}`, x, y, w: 83, h: 74, onPress: () => this.details(monster.id) })
      cell.container.add([monsterImage(this, 41, 50, monster.genome, monster.level, 1), label(this, 41, 50, `Lv.${monster.level}`, { size: 12, align: 'center' })])
      if (monster.locked) {
        const badge = this.add.graphics()
        drawLockIcon(badge, 65, 5, true)
        cell.container.add(badge)
      }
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
    if (data?.toastMsg) toast(this, data.toastMsg)
  }

  private partyCard(slot: number, monster: MonsterSave | undefined) {
    const y = SAFE.top + 64 + slot * 74
    if (!monster) {
      panel(this, 8, y, WIDTH - 16, 70, 0x3a4a5a)
      label(this, WIDTH / 2, y + 25, t('emptySlot'), { color: 0xc4d4e0, align: 'center' })
      return
    }
    const max = statsOf(monster.genome, monster.level).hp
    const card = button(this, { id: `party-${slot}`, x: 8, y, w: WIDTH - 16, h: 70, onPress: () => this.details(monster.id) })
    const down = monster.hp === 0
    const gauge = bar(this, 90, 36, 160, 8, monster.hp / max)
    const picture = monsterImage(this, 46, 62, monster.genome, monster.level, 1.4)
    // A fainted monster must be obvious: the pixel zero is easy to misread as an eight.
    if (down) picture.setTint(0x6a6478).setAlpha(0.8)
    card.container.add([
      picture,
      label(this, 90, 7, nameOf(monster), { size: 16 }),
      label(this, WIDTH - 30, 9, `Lv.${monster.level}`, { size: 14, align: 'right' }),
      gauge.g,
      label(this, WIDTH - 30, 46, `HP ${monster.hp}/${max}`, { size: 12, align: 'right', ...(down ? { color: COLORS.red } : {}) }),
    ])
    if (monster.locked) {
      const badge = this.add.graphics()
      drawLockIcon(badge, 68, 8, true)
      card.container.add(badge)
    }
    if (monster.level >= MAX_LEVEL) card.container.add(this.add.graphics().lineStyle(3, COLORS.gold).strokeRect(4, 4, WIDTH - 24, 62))
  }

  /** Drawn below depth 100, where dialogs and prompts open. */
  private details(id: string) {
    const player = app.player!
    const monster = player.monsters[id]!
    const actions: MonsterDetailAction[] = []
    const slot = player.party.indexOf(id)
    if (slot > 0) actions.push({ id: 'lead', text: t('toLead'), run: () => this.setParty([id, ...player.party.filter((other) => other !== id)], id) })
    if (slot < 0) actions.push({ id: 'join', text: t('toParty'), run: () => this.join(id) })
    else actions.push({ id: 'store', text: t('toStorage'), run: () => (player.party.length > 1 ? this.setParty(player.party.filter((other) => other !== id)) : say(this, t('keepOne'), 120)) })
    actions.push({ id: 'rename', text: t('rename'), run: () => this.rename(id) })
    actions.push({ id: 'lock', text: monster.locked ? t('unlock') : t('lock'), ...(monster.locked ? { fill: COLORS.gold } : {}), run: () => this.toggleLock(id, !monster.locked) })
    actions.push({ id: 'release', text: t('release'), fill: 0xffd0d0, run: () => this.release(id) })
    openMonsterDetail(this, { player, monster, actions, depth: 50, reopen: (toastMsg) => this.scene.restart({ open: id, ...(toastMsg ? { toastMsg } : {}) }) })
  }

  private async change(task: () => Promise<void>, open?: string, toastMsg?: string) {
    try {
      await task()
      this.scene.restart({ ...(open ? { open } : {}), ...(toastMsg ? { toastMsg } : {}) })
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

  private toggleLock(id: string, locked: boolean) {
    return this.change(() => app.post(`/api/monsters/${id}/lock`, { locked }), id, t(locked ? 'lockDone' : 'unlockDone'))
  }

  private async release(id: string) {
    const toastMsg = await releaseSingle(this, id)
    if (toastMsg) this.scene.restart({ toastMsg })
  }
}
