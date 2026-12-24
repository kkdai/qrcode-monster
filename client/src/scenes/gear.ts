import { ELEMENTS, GEARS, GEAR_IDS, gearOwned, gearShortfall, type Element, type GearId, type PublicPlayer } from '@qrm/shared'
import { app } from '../app.ts'
import { sound } from '../audio.ts'
import { errorText, getLanguage, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BOTTOM, BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { confirm, toast } from '../ui/dialog.ts'
import { backdrop, fadeIn, goTo, header } from '../ui/screen.ts'
import { displayNameOf, drawShardStrip } from '../ui/storage-widgets.ts'
import { COLORS, button, label, panel } from '../ui/widgets.ts'

const PER_PAGE = 4
const ROW_Y = SAFE.top + 122
const ROW_H = 114
const PAGER = BOTTOM - 56

interface GearData {
  /** Whose gear to change. Absent means plain crafting. */
  monsterId?: string
  from: 'party' | 'storage'
  page?: number
  toastMsg?: string
}

const shardList = (amounts: Partial<Record<Element, number>>) =>
  ELEMENTS.filter((element) => amounts[element])
    .map((element) => t('gearShard', { el: t(`element_${element}`), n: amounts[element]! }))
    .join(t('listComma'))

/** Every piece of gear: what it does, what it costs, and crafting or putting it on. */
export class GearScene extends BaseScene {
  private args!: GearData

  constructor() {
    super('gear')
  }

  create(data: GearData) {
    fadeIn(this)
    backdrop(this, 0x4a3a62, 0x17122a)
    this.args = data
    const player = app.player!
    const monster = data.monsterId ? player.monsters[data.monsterId] : undefined
    const back = () => goTo(this, data.from, data.monsterId ? { open: data.monsterId } : {})
    header(this, t(monster ? 'gearTitle' : 'gearCraftTitle'), back)
    drawShardStrip(this, 8, SAFE.top + 64, WIDTH - 16, player.shards)
    label(this, WIDTH / 2, SAFE.top + 100, monster ? t('gearFor', { name: displayNameOf(monster) }) : t('gearCraftHint'), {
      size: 14,
      color: 0xffffff,
      align: 'center',
    })

    // What the monster wears comes first, then what is already in the bag.
    const rank = (gear: GearId) => (monster?.gear === gear ? 0 : monster && player.gear[gear] ? 1 : 2)
    const list = monster ? [...GEAR_IDS].sort((a, b) => rank(a) - rank(b)) : [...GEAR_IDS]
    const pages = Math.ceil(list.length / PER_PAGE)
    const page = Math.min(data.page ?? 0, pages - 1)
    list.slice(page * PER_PAGE, (page + 1) * PER_PAGE).forEach((gear, i) => this.row(player, gear, ROW_Y + i * ROW_H))

    const turn = (by: number) => () => this.scene.restart({ monsterId: data.monsterId, from: data.from, page: (page + by + pages) % pages })
    button(this, { id: 'prev', x: 90, y: PAGER, w: 56, h: 48, text: '‹', size: 24, onPress: turn(-1) })
    button(this, { id: 'next', x: 214, y: PAGER, w: 56, h: 48, text: '›', size: 24, onPress: turn(1) })
    label(this, WIDTH / 2, PAGER + 14, `${page + 1}/${pages}`, { color: 0xffffff, align: 'center' })
    if (data.toastMsg) toast(this, data.toastMsg)
  }

  private row(player: PublicPlayer, gear: GearId, y: number) {
    const lang = getLanguage()
    const { name, description, cost } = GEARS[gear]
    const monster = this.args.monsterId ? player.monsters[this.args.monsterId] : undefined
    const worn = monster?.gear === gear
    const inBag = player.gear[gear] ?? 0
    const short = gearShortfall(player.shards, gear)
    panel(this, 8, y, WIDTH - 16, ROW_H - 4, worn ? 0xfff0b8 : COLORS.panel)
    label(this, 18, y + 7, `${name[lang]}${worn ? t('gearWorn') : ''}`, { size: 16 })
    const about = label(this, 18, y + 28, description[lang], { size: 14, color: 0x5a5078, wrap: 244 })
    // Follows the description, which leaves room under the shortfall when it takes one line.
    const price = label(this, 18, about.y + about.height + 2, t('gearCost', { list: shardList(cost) }), { size: 14 })
    const crafts = !worn && !(monster && inBag > 0)
    if (crafts && short) label(this, 18, price.y + price.height, t('gearShort', { list: shardList(short) }), { size: 14, color: COLORS.red })
    label(this, 308, y + 60, monster ? t('gearBagCount', { n: inBag }) : t('gearOwnedCount', { n: gearOwned(player, gear) }), {
      size: 14,
      align: 'center',
    })

    const action = worn
      ? { id: `remove-${gear}`, text: t('gearRemove'), enabled: true, run: () => this.equip(null) }
      : !crafts
        ? { id: `equip-${gear}`, text: t('gearEquip'), enabled: true, run: () => this.equip(gear) }
        : { id: `craft-${gear}`, text: t('gearCraft'), enabled: !short, run: () => this.craft(gear) }
    button(this, { id: action.id, x: 270, y: y + 8, w: 76, h: 48, size: 14, fill: COLORS.gold, text: action.text, enabled: action.enabled, onPress: () => void action.run() })
  }

  private async craft(gear: GearId) {
    const name = GEARS[gear].name[getLanguage()]
    if (!(await confirm(this, t('gearCraftAsk', { name, cost: shardList(GEARS[gear].cost) })))) return
    const owned = gearOwned(app.player!, gear)
    await this.change(() => app.post('/api/gear/craft', { gear, owned }), t('gearCrafted', { name }))
  }

  private equip(gear: GearId | null) {
    const done = gear ? t('gearEquipped', { name: GEARS[gear].name[getLanguage()] }) : t('gearRemoved')
    return this.change(() => app.post(`/api/monsters/${this.args.monsterId}/gear`, { gear }), done)
  }

  private async change(task: () => Promise<void>, done: string) {
    // Input is held until the answer, so a second tap cannot send the request again.
    const release = this.openModal()
    try {
      await task()
      sound.play('buy')
      // Putting a piece on or taking it off moves it to the top of the first page.
      this.scene.restart({ ...this.args, page: this.args.monsterId ? 0 : this.args.page, toastMsg: done })
    } catch (error) {
      release()
      toast(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }
}
