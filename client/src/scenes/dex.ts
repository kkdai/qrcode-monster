import { monsterName, speciesOf, type Genome } from '@qrm/shared'
import { app } from '../app.ts'
import { monsterImage } from '../art/monsters.ts'
import { getLanguage, t } from '../i18n.ts'
import { BOTTOM, BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { say } from '../ui/dialog.ts'
import { backdrop, fadeIn, goTo, header } from '../ui/screen.ts'
import { button, label } from '../ui/widgets.ts'

const GRID_TOP = SAFE.top + 96
const PAGER = BOTTOM - 56
const PER_PAGE = 3 * Math.floor((PAGER - GRID_TOP) / 120)

/** Every QR monster met so far. Those not captured stay silhouettes. */
export class DexScene extends BaseScene {
  constructor() {
    super('dex')
  }

  create(data: { page?: number }) {
    fadeIn(this)
    backdrop(this, 0x6b2f4a, 0x2a1020)
    header(this, t('dex'), () => goTo(this, 'town'))
    const entries = Object.entries(app.player!.scans)
    const caught = entries.filter(([, scan]) => scan.caught).length
    label(this, WIDTH / 2, SAFE.top + 68, t('dexCount', { seen: entries.length, caught }), { color: 0xffffff, align: 'center' })
    if (!entries.length) {
      label(this, WIDTH / 2, BOTTOM / 2 - 40, t('dexEmpty'), { color: 0xffd8e4, align: 'center', wrap: WIDTH - 60 })
      return
    }
    const pages = Math.ceil(entries.length / PER_PAGE)
    const page = Math.min(data?.page ?? 0, pages - 1)
    entries.slice(page * PER_PAGE, (page + 1) * PER_PAGE).forEach(([genome, scan], i) => this.entry(genome, scan.caught, i))
    if (pages > 1) {
      button(this, { id: 'prev', x: 90, y: PAGER, w: 56, h: 48, text: '‹', size: 24, onPress: () => this.scene.restart({ page: (page + pages - 1) % pages }) })
      button(this, { id: 'next', x: 214, y: PAGER, w: 56, h: 48, text: '›', size: 24, onPress: () => this.scene.restart({ page: (page + 1) % pages }) })
      label(this, WIDTH / 2, PAGER + 14, `${page + 1}/${pages}`, { color: 0xffffff, align: 'center' })
    }
  }

  private entry(genome: Genome, caught: boolean, i: number) {
    const [x, y] = [8 + (i % 3) * 116, GRID_TOP + Math.floor(i / 3) * 120]
    const name = caught ? monsterName(genome, 1, getLanguage()) : t('unknown')
    const { element, rarity } = speciesOf(genome)
    const info = caught ? `${name}\n${t(`element_${element}`)}・${t(`rarity_${rarity}`)}` : t('unknown')
    const cell = button(this, { id: `dex-${i}`, x, y, w: 112, h: 114, onPress: () => void say(this, info) })
    const monster = monsterImage(this, 56, 82, genome, 1, 2)
    if (!caught) monster.setTintFill(0x2a2440)
    cell.container.add([monster, label(this, 56, 86, name, { size: 12, align: 'center' })])
  }
}
