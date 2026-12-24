import {
  DEX_MILESTONES,
  ELEMENTS,
  FAMILIES_PER_ELEMENT,
  THIRD_GENERATION,
  TOTAL_EVENT_FAMILIES,
  TOTAL_FAMILIES,
  dexClaimableCount,
  dexCounts,
  dexTitleOf,
  familyAt,
  familyGenome,
  monsterName,
  speciesOf,
  type Element,
  type FamilyKey,
  type Genome,
  type Stage,
} from '@qrm/shared'
import { app } from '../app.ts'
import { monsterImage, monsterTexture } from '../art/monsters.ts'
import { sound } from '../audio.ts'
import { errorText, getLanguage, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BOTTOM, BaseScene, HEIGHT, SAFE, WIDTH } from '../ui/base.ts'
import { say } from '../ui/dialog.ts'
import { backdrop, fadeIn, goTo, header } from '../ui/screen.ts'
import { COLORS, button, label, panel, squeeze } from '../ui/widgets.ts'

type Tab = 'family' | 'event' | 'qr'

interface DexData {
  tab?: Tab
  element?: Element
  page?: number
}

const ELEMENT_FILL: Record<Element, { fill: number; text: number }> = {
  fire: { fill: COLORS.accent, text: 0xffffff },
  water: { fill: COLORS.blue, text: 0xffffff },
  electric: { fill: COLORS.gold, text: COLORS.ink },
  wood: { fill: COLORS.green, text: 0xffffff },
}

const SUMMARY_Y = SAFE.top + 64
const TAB_Y = SAFE.top + 118
const ELEMENT_Y = SAFE.top + 172
const FAMILY_GRID_Y = SAFE.top + 226
const QR_COUNT_Y = SAFE.top + 172
const QR_GRID_Y = SAFE.top + 198
const PAGER = BOTTOM - 56
const QR_PER_PAGE = 3 * Math.max(1, Math.floor((PAGER - QR_GRID_Y) / 120))

/** Family collection dex (default tab), the event dex once one of those is owned, and the QR scan history. */
export class DexScene extends BaseScene {
  private tab: Tab = 'family'
  private element: Element = 'fire'
  private page = 0
  private claiming = false

  constructor() {
    super('dex')
  }

  create(data?: DexData) {
    fadeIn(this)
    backdrop(this, 0x6b2f4a, 0x2a1020)
    header(this, t('dex'), () => goTo(this, 'town'))

    const hasEvent = dexCounts(app.player!.families).event > 0
    this.tab = data?.tab === 'qr' ? 'qr' : data?.tab === 'event' && hasEvent ? 'event' : 'family'
    this.element = data?.element && ELEMENTS.includes(data.element) ? data.element : 'fire'
    this.page = data?.page ?? 0
    this.claiming = false

    this.buildSummary()
    this.buildTabs()
    if (this.tab === 'qr') this.buildQrLog()
    else this.buildFamilyGrid()
  }

  private buildSummary() {
    const player = app.player!
    const counts = dexCounts(player.families)
    // Event families have no title or milestones: the number is all there is to say.
    if (this.tab === 'event') {
      label(this, 12, SUMMARY_Y + 2, `${counts.event}/${TOTAL_EVENT_FAMILIES}`, { size: 16, color: 0xffffff })
      return
    }
    const count = counts.base
    const title = dexTitleOf(count)?.[getLanguage()]
    const claimable = dexClaimableCount(count, player.dexClaimed)
    const heading = title ? `${count}/${TOTAL_FAMILIES}　${title}` : `${count}/${TOTAL_FAMILIES}`
    label(this, 12, SUMMARY_Y + 2, heading, { size: 16, color: 0xffffff, wrap: claimable > 0 ? 210 : WIDTH - 24 })

    if (claimable > 0) {
      button(this, {
        id: 'claim',
        x: 228,
        y: SUMMARY_Y,
        w: 124,
        h: 48,
        size: 14,
        text: t('dexClaim'),
        fill: COLORS.gold,
        onPress: () => void this.claimMilestones(),
      })
    } else {
      const next = DEX_MILESTONES.find((milestone) => count < milestone.count)
      const sub = next ? t('dexNextMilestone', { n: next.count }) : t('dexAllComplete')
      label(this, 12, SUMMARY_Y + 26, sub, { size: 14, color: 0xffd8e4 })
    }
  }

  private async claimMilestones() {
    if (this.claiming) return
    this.claiming = true
    try {
      const reward = await app.claimDex()
      sound.play('level')
      await say(this, t('dexClaimedMsg', { coins: reward.coins, capsules: reward.capsules }))
      this.scene.restart({ tab: this.tab, element: this.element, page: this.page })
    } catch (error) {
      this.claiming = false
      await say(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }

  private buildTabs() {
    const { event } = dexCounts(app.player!.families)
    const tabs: Array<[Tab, string]> = [['family', t('dexTabFamily')]]
    if (event > 0) tabs.push(['event', t('dexTabEvent', { n: event, total: TOTAL_EVENT_FAMILIES })])
    tabs.push(['qr', t('dexTabQr')])
    const w = (WIDTH - 16 - (tabs.length - 1) * 8) / tabs.length
    tabs.forEach(([tab, text], i) => {
      button(this, {
        id: `tab-${tab}`,
        x: 8 + i * (w + 8),
        y: TAB_Y,
        w,
        h: 48,
        size: 14,
        text,
        fill: this.tab === tab ? COLORS.gold : COLORS.panel,
        onPress: () => {
          if (this.tab !== tab) this.scene.restart({ tab, element: this.element, page: 0 })
        },
      })
    })
  }

  /** The family numbers an element shows on the current tab. */
  private familiesShown(element: Element): number[] {
    const [first, count] = this.tab === 'event' ? [FAMILIES_PER_ELEMENT, THIRD_GENERATION[element].length] : [0, FAMILIES_PER_ELEMENT]
    return Array.from({ length: count }, (_, i) => first + i)
  }

  private buildFamilyGrid() {
    const families = app.player!.families
    ELEMENTS.forEach((element, i) => {
      const owned = this.familiesShown(element).filter((f) => families[`${element}-${f}` as FamilyKey]).length
      const active = element === this.element
      const style = ELEMENT_FILL[element]
      button(this, {
        id: `el-${element}`,
        x: 8 + i * 87,
        y: ELEMENT_Y,
        w: 83,
        h: 48,
        size: 14,
        text: `${t(`element_${element}`)} ${owned}`,
        fill: active ? style.fill : COLORS.panel,
        color: active ? style.text : COLORS.ink,
        onPress: () => {
          if (element !== this.element) this.scene.restart({ tab: this.tab, element })
        },
      })
    })

    const language = getLanguage()
    const elName = t(`element_${this.element}`)
    this.familiesShown(this.element).forEach((index, at) => {
      const col = at % 4
      const row = Math.floor(at / 4)
      const x = 8 + col * 87
      const y = FAMILY_GRID_Y + row * 100
      const key = `${this.element}-${index}` as FamilyKey
      const reached = families[key]
      const genome = familyGenome(this.element, index)
      const hidden = this.tab === 'event' ? t('dexEventOnly') : t('dexUnknownElement', { el: elName })
      const name = reached ? familyAt(this.element, index).names[0][language] : hidden

      const cell = button(this, {
        id: `fam-${index}`,
        x,
        y,
        w: 83,
        h: 96,
        onPress: () => this.showFamilyDetail(this.element, index, reached),
      })
      const monster = monsterImage(this, 41, 52, genome, 1, 1)
      if (!reached) monster.setTintFill(0x2a2440)
      const caption = label(this, 41, 55, name, {
        size: 14,
        color: reached ? COLORS.ink : 0x6a6080,
        align: 'center',
        wrap: 75,
      })
      cell.container.add([monster, squeeze(caption, 83, 30)])
    })
  }

  private showFamilyDetail(element: Element, index: number, reached: Stage | undefined) {
    const close = this.openModal()
    const shade = this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0c0820, 0.6).setOrigin(0).setDepth(80).setInteractive()
    const top = Math.round((SAFE.top + BOTTOM) / 2) - 165
    const box = panel(this, 8, top, WIDTH - 16, 330).setDepth(81)
    const created: Array<{ destroy(): void }> = [shade, box]
    const track = <T extends { destroy(): void }>(object: T) => {
      created.push(object)
      return object
    }

    const genome = familyGenome(element, index)
    const language = getLanguage()
    const names = familyAt(element, index).names
    const status = reached ? t('dexCaughtMark') : t('dexUncaughtMark')
    track(
      label(this, WIDTH / 2, top + 14, `${t(`element_${element}`)} #${(index % FAMILIES_PER_ELEMENT) + 1}　${status}`, {
        size: 16,
        align: 'center',
      }).setDepth(82),
    )

    // 100px card has 92px inner width; 48px sprite at 1.5x (72px) keeps >= 10px margin on all sides.
    const stages: readonly Stage[] = [1, 2, 3]
    stages.forEach((stage, i) => {
      const colX = 20 + i * 110
      const colY = top + 50
      const unlocked = reached !== undefined && stage <= reached
      track(panel(this, colX, colY, 100, 196, unlocked ? 0xffffff : COLORS.panelShade).setDepth(82))
      track(label(this, colX + 50, colY + 8, t('dexStage', { n: stage }), { size: 14, color: 0x5a5078, align: 'center' }).setDepth(83))
      const sprite = track(this.add.image(colX + 50, colY + 82, monsterTexture(this, genome, stage)).setScale(1.5).setDepth(83))
      if (!unlocked) sprite.setTintFill(0x2a2440)
      const stageName = unlocked ? names[stage - 1]![language] : t('unknown')
      const caption = label(this, colX + 50, colY + 134, stageName, {
        size: 14,
        color: unlocked ? COLORS.ink : 0x6a6080,
        align: 'center',
        wrap: 90,
      })
      track(squeeze(caption, 94).setDepth(83))
      if (i < 2) {
        track(label(this, colX + 105, colY + 82, '›', { size: 18, color: 0x5a5078, align: 'center' }).setOrigin(0.5).setDepth(83))
      }
    })

    const ok = button(this, {
      id: 'back',
      x: 110,
      y: top + 266,
      w: 140,
      h: 48,
      text: t('ok'),
      sfx: 'cancel',
      onPress: () => {
        for (const object of created) object.destroy()
        ok.destroy()
        close()
      },
    })
    ok.container.setDepth(84)
  }

  private buildQrLog() {
    const entries = Object.entries(app.player!.scans)
    const caught = entries.filter(([, scan]) => scan.caught).length
    label(this, WIDTH / 2, QR_COUNT_Y, t('dexCount', { seen: entries.length, caught }), { color: 0xffffff, align: 'center' })
    if (!entries.length) {
      label(this, WIDTH / 2, BOTTOM / 2 - 20, t('dexEmpty'), { color: 0xffd8e4, align: 'center', wrap: WIDTH - 60 })
      return
    }
    const pages = Math.ceil(entries.length / QR_PER_PAGE)
    const page = Math.min(this.page, pages - 1)
    entries.slice(page * QR_PER_PAGE, (page + 1) * QR_PER_PAGE).forEach(([genome, scan], i) => this.qrEntry(genome, scan.caught, i))
    if (pages > 1) {
      button(this, {
        id: 'prev',
        x: 90,
        y: PAGER,
        w: 56,
        h: 48,
        text: '‹',
        size: 24,
        onPress: () => this.scene.restart({ tab: 'qr', element: this.element, page: (page + pages - 1) % pages }),
      })
      button(this, {
        id: 'next',
        x: 214,
        y: PAGER,
        w: 56,
        h: 48,
        text: '›',
        size: 24,
        onPress: () => this.scene.restart({ tab: 'qr', element: this.element, page: (page + 1) % pages }),
      })
      label(this, WIDTH / 2, PAGER + 14, `${page + 1}/${pages}`, { color: 0xffffff, align: 'center' })
    }
  }

  private qrEntry(genome: Genome, caught: boolean, i: number) {
    const [x, y] = [8 + (i % 3) * 116, QR_GRID_Y + Math.floor(i / 3) * 120]
    const name = caught ? monsterName(genome, 1, getLanguage()) : t('unknown')
    const { element, rarity } = speciesOf(genome)
    const info = caught ? `${name}\n${t(`element_${element}`)}・${t(`rarity_${rarity}`)}` : t('unknown')
    const cell = button(this, { id: `dex-${i}`, x, y, w: 112, h: 114, onPress: () => void say(this, info) })
    const monster = monsterImage(this, 56, 82, genome, 1, 2)
    if (!caught) monster.setTintFill(0x2a2440)
    cell.container.add([monster, squeeze(label(this, 56, 86, name, { size: 12, align: 'center' }), 110)])
  }
}
