import type Phaser from 'phaser'
import {
  ELEMENTS,
  MAX_BATCH_RELEASE,
  MAX_LEVEL,
  MAX_PARTY,
  RARITIES,
  expToNext,
  filterAndSortMonsters,
  monsterName,
  movesOf,
  presetSlotsContaining,
  releaseBlockOf,
  shardYield,
  speciesOf,
  stageOf,
  statsOf,
  type Element,
  type MonsterSave,
  type Rarity,
  type StorageFilter,
  type StorageSort,
} from '@qrm/shared'
import { app } from '../app.ts'
import { monsterImage, monsterTexture } from '../art/monsters.ts'
import { sound } from '../audio.ts'
import { errorText, getLanguage, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BOTTOM, BaseScene, EXTRA, HEIGHT, SAFE, WIDTH, type Target } from '../ui/base.ts'
import { choose, say, toast } from '../ui/dialog.ts'
import { prompt } from '../ui/input.ts'
import { ELEMENT_COLORS, elementChip, moveName, rarityColor, statLine } from '../ui/monster-info.ts'
import { releaseBatch, releaseSingle, type BlockedSummary } from '../ui/release-dialog.ts'
import { backdrop, fadeIn, goTo } from '../ui/screen.ts'
import { openShareModal } from '../ui/share-modal.ts'
import { displayNameOf, drawCheckBox, drawLockIcon, drawShardStrip, formatShards, presetTitle } from '../ui/storage-widgets.ts'
import { COLORS, bar, button, drawPanel, label, panel, type Button } from '../ui/widgets.ts'

const HEADER_Y = SAFE.top + 10
const SHARDS_Y = SAFE.top + 64
const FILTER_Y = SAFE.top + 124
const GRID_TOP = SAFE.top + 178
const FOOTER_Y = BOTTOM - 56
const GRID_BOTTOM = FOOTER_Y - 6
const GRID_H = GRID_BOTTOM - GRID_TOP

const COLS = 4
const CELL_W = 83
const CELL_H = 84
const STEP_X = 87
const STEP_Y = 88

const SORTS: readonly StorageSort[] = ['level_desc', 'level_asc', 'rarity_desc', 'element', 'recent']

interface StorageState {
  filter?: StorageFilter
  sort?: StorageSort
  scrollY?: number
  selecting?: boolean
  toastMsg?: string
}

interface PooledCell {
  container: Phaser.GameObjects.Container
  bg: Phaser.GameObjects.Graphics
  sprite: Phaser.GameObjects.Image
  lv: Phaser.GameObjects.Text
  tag: Phaser.GameObjects.Text
  target: Target
  monsterId: string | null
  textureKey: string
  screenY: number
}

/** Full-screen monster storage with shards bar, filtering/sorting, virtualized 120-monster scroll, and batch release. */
export class StorageScene extends BaseScene {
  private filter: StorageFilter = { element: 'all', rarity: 'all', unlockedOnly: false }
  private sort: StorageSort = 'level_desc'
  private scrollY = 0
  private maxScroll = 0
  private selecting = false
  private selected = new Set<string>()

  private list: MonsterSave[] = []
  private pool: PooledCell[] = []
  private scrollbar!: Phaser.GameObjects.Graphics
  private emptyLabel!: Phaser.GameObjects.Text
  private footerButtons: Button[] = []
  private footerObjects: Array<{ destroy(): void }> = []

  private pointerDown = false
  private dragging = false
  private dragStartY = 0
  private dragLastY = 0
  private velocity = 0
  private modalOpen = false

  constructor() {
    super('storage')
  }

  create(data?: StorageState) {
    fadeIn(this)
    backdrop(this, 0x294b5f, 0x111d2c)

    const player = app.player
    if (!player) {
      goTo(this, 'town')
      return
    }

    this.filter = data?.filter ? { ...data.filter } : { element: 'all', rarity: 'all', unlockedOnly: false }
    this.sort = data?.sort ?? 'level_desc'
    this.scrollY = data?.scrollY ?? 0
    this.selecting = data?.selecting ?? false
    this.selected = new Set()
    this.pool = []
    this.footerButtons = []
    this.footerObjects = []
    this.pointerDown = false
    this.dragging = false
    this.velocity = 0
    this.modalOpen = false

    this.buildHeader()
    drawShardStrip(this, 8, SHARDS_Y, WIDTH - 16, player.shards)
    this.buildFilterBar()
    this.buildGrid()
    this.buildFooter()
    this.bindScrollInput()
    this.refreshList()
    if (data?.toastMsg) toast(this, data.toastMsg)
  }

  override update() {
    if (!this.pointerDown && Math.abs(this.velocity) > 0.3) {
      this.setScroll(this.scrollY + this.velocity)
      this.velocity *= 0.88
    } else if (!this.pointerDown && this.velocity !== 0) {
      this.velocity = 0
    }
  }

  private buildHeader() {
    button(this, { id: 'back', x: 8, y: HEADER_Y, w: 52, h: 48, text: '‹', size: 24, sfx: 'cancel', onPress: () => goTo(this, 'party') })
    panel(this, 64, HEADER_Y, 200, 48, COLORS.accent)
    label(this, 164, HEADER_Y + 24, t('storage'), { size: 18, color: 0xffffff, align: 'center', stroke: COLORS.ink }).setOrigin(0.5)
    button(this, {
      id: 'select-mode',
      x: 268,
      y: HEADER_Y,
      w: 84,
      h: 48,
      size: 14,
      text: this.selecting ? t('done') : t('batchSelect'),
      fill: this.selecting ? COLORS.gold : COLORS.panel,
      onPress: () => this.restartWith({ selecting: !this.selecting }),
    })
  }

  private buildFilterBar() {
    const elText = this.filter.element === 'all' ? t('filterAllEl') : t(`element_${this.filter.element}`)
    const rarText = this.filter.rarity === 'all' ? t('filterAllRar') : t(`rarity_${this.filter.rarity}`)
    button(this, {
      id: 'filter-el',
      x: 8,
      y: FILTER_Y,
      w: 83,
      h: 48,
      size: 14,
      text: elText,
      fill: this.filter.element === 'all' ? COLORS.panel : ELEMENT_COLORS[this.filter.element],
      color: this.filter.element === 'all' ? COLORS.ink : 0xffffff,
      onPress: () => void this.pickElement(),
    })
    button(this, {
      id: 'filter-rar',
      x: 95,
      y: FILTER_Y,
      w: 83,
      h: 48,
      size: 14,
      text: rarText,
      fill: this.filter.rarity === 'all' ? COLORS.panel : COLORS.gold,
      onPress: () => void this.pickRarity(),
    })
    button(this, {
      id: 'filter-unlock',
      x: 182,
      y: FILTER_Y,
      w: 83,
      h: 48,
      size: 14,
      text: t('filterUnlocked'),
      fill: this.filter.unlockedOnly ? COLORS.gold : COLORS.panel,
      onPress: () => this.restartWith({ filter: { ...this.filter, unlockedOnly: !this.filter.unlockedOnly }, scrollY: 0 }),
    })
    button(this, {
      id: 'sort-btn',
      x: 269,
      y: FILTER_Y,
      w: 83,
      h: 48,
      size: 14,
      text: t(`sort_${this.sort}`),
      onPress: () => void this.pickSort(),
    })
  }

  private async pickElement() {
    this.modalOpen = true
    const picked = await choose<Element | 'all' | null>(this, t('filterElTitle'), [
      { id: 'el-all', text: t('filterAllEl'), value: 'all' },
      ...ELEMENTS.map((el) => ({ id: `el-${el}`, text: t(`element_${el}`), value: el })),
      { id: 'cancel', text: t('cancel'), value: null },
    ])
    this.modalOpen = false
    if (picked !== null) this.restartWith({ filter: { ...this.filter, element: picked }, scrollY: 0 })
  }

  private async pickRarity() {
    this.modalOpen = true
    const picked = await choose<Rarity | 'all' | null>(this, t('filterRarTitle'), [
      { id: 'rar-all', text: t('filterAllRar'), value: 'all' },
      ...RARITIES.map((rar) => ({ id: `rar-${rar}`, text: t(`rarity_${rar}`), value: rar })),
      { id: 'cancel', text: t('cancel'), value: null },
    ])
    this.modalOpen = false
    if (picked !== null) this.restartWith({ filter: { ...this.filter, rarity: picked }, scrollY: 0 })
  }

  private async pickSort() {
    this.modalOpen = true
    const picked = await choose<StorageSort | null>(this, t('sortTitle'), [
      ...SORTS.map((sort) => ({ id: `sort-${sort}`, text: t(`sortFull_${sort}`), value: sort })),
      { id: 'cancel', text: t('cancel'), value: null },
    ])
    this.modalOpen = false
    if (picked !== null) this.restartWith({ sort: picked, scrollY: 0 })
  }

  private buildGrid() {
    const gridContainer = this.add.container(0, 0)
    const maskGfx = this.make.graphics({})
    maskGfx.fillStyle(0xffffff).fillRect(0, GRID_TOP, WIDTH, GRID_H)
    gridContainer.setMask(maskGfx.createGeometryMask())
    this.onShutdown(() => maskGfx.destroy())

    // Virtualized pool: allocate only enough cells to cover the visible viewport so 120 monsters scroll smoothly.
    const poolRows = Math.ceil(GRID_H / STEP_Y) + 2
    for (let i = 0; i < poolRows * COLS; i++) {
      const bg = this.add.graphics()
      const sprite = this.add.image(CELL_W / 2, 60, '__DEFAULT').setOrigin(0.5, 1)
      const lv = label(this, CELL_W / 2, 61, '', { size: 14, align: 'center' })
      const tag = label(this, 26, 12, '', { size: 12, color: 0xffffff, align: 'center' }).setOrigin(0.5)
      const container = this.add.container(0, 0, [bg, sprite, lv, tag]).setVisible(false)
      gridContainer.add(container)

      const cell: PooledCell = {
        container,
        bg,
        sprite,
        lv,
        tag,
        monsterId: null,
        textureKey: '',
        screenY: -999,
        target: {
          id: `storage-pool-${i}`,
          x: 0,
          y: 0,
          w: CELL_W,
          h: CELL_H,
          enabled: () =>
            !this.modalOpen &&
            cell.container.visible &&
            cell.monsterId !== null &&
            cell.screenY >= GRID_TOP - 4 &&
            cell.screenY + CELL_H <= GRID_BOTTOM + 4,
          press: () => {
            if (cell.monsterId) this.onCellTap(cell.monsterId)
          },
        },
      }
      this.addTarget(cell.target)
      this.pool.push(cell)
    }

    this.scrollbar = this.add.graphics()
    this.emptyLabel = label(this, WIDTH / 2, GRID_TOP + Math.floor(GRID_H / 2) - 10, t('storageEmptyFilter'), {
      size: 16,
      color: 0xd8e4f0,
      align: 'center',
      wrap: WIDTH - 48,
    }).setVisible(false)
  }

  private bindScrollInput() {
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.modalOpen) return
      const py = pointer.worldY
      if (py < GRID_TOP || py > GRID_BOTTOM) return
      this.pointerDown = true
      this.dragging = false
      this.dragStartY = py
      this.dragLastY = py
      this.velocity = 0
    })

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!this.pointerDown || !pointer.isDown || this.modalOpen) return
      const py = pointer.worldY
      const dy = py - this.dragLastY
      if (!this.dragging && Math.abs(py - this.dragStartY) > 8) this.dragging = true
      if (this.dragging) {
        this.setScroll(this.scrollY - dy)
        this.velocity = -dy
        this.dragLastY = py
      }
    })

    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (!this.pointerDown) return
      const wasDrag = this.dragging
      this.pointerDown = false
      this.dragging = false
      if (wasDrag || this.modalOpen) return
      const px = pointer.worldX
      const py = pointer.worldY
      if (py < GRID_TOP || py > GRID_BOTTOM) return
      const hit = this.pool.find(
        (cell) =>
          cell.container.visible &&
          cell.monsterId !== null &&
          px >= cell.target.x &&
          px <= cell.target.x + CELL_W &&
          py >= cell.screenY &&
          py <= cell.screenY + CELL_H,
      )
      if (hit && !this.isBlocked(hit.target)) {
        sound.play('confirm')
        hit.target.press()
      }
    })

    this.input.on('wheel', (_pointer: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
      if (this.modalOpen || this.maxScroll <= 0) return
      this.velocity = 0
      this.setScroll(this.scrollY + dy * 0.5)
    })
  }

  private refreshList() {
    const player = app.player!
    const all = Object.values(player.monsters)
    this.list = filterAndSortMonsters(all, this.filter, this.sort)
    const rows = Math.ceil(this.list.length / COLS)
    const contentH = rows * STEP_Y
    this.maxScroll = Math.max(0, contentH - GRID_H)
    this.scrollY = Math.max(0, Math.min(this.scrollY, this.maxScroll))
    this.emptyLabel.setVisible(this.list.length === 0)
    this.syncPool()
    this.buildFooter()
  }

  private setScroll(next: number) {
    const clamped = Math.max(0, Math.min(this.maxScroll, next))
    if (clamped === this.scrollY) return
    this.scrollY = clamped
    this.syncPool()
  }

  private syncPool() {
    const player = app.player!
    const firstRow = Math.floor(this.scrollY / STEP_Y)
    const poolRows = Math.floor(this.pool.length / COLS)

    for (let r = 0; r < poolRows; r++) {
      const dataRow = firstRow + r
      for (let c = 0; c < COLS; c++) {
        const cell = this.pool[r * COLS + c]!
        const index = dataRow * COLS + c
        const monster = this.list[index]
        if (!monster) {
          cell.container.setVisible(false)
          cell.monsterId = null
          continue
        }
        const x = 8 + c * STEP_X
        const y = Math.round(GRID_TOP + dataRow * STEP_Y - this.scrollY)
        cell.container.setPosition(x, y).setVisible(true)
        cell.screenY = y
        cell.monsterId = monster.id
        cell.target.id = `storage-${index}`
        cell.target.x = x
        cell.target.y = y

        const key = monsterTexture(this, monster.genome, stageOf(monster.level))
        if (cell.textureKey !== key) {
          cell.sprite.setTexture(key)
          cell.textureKey = key
        }
        cell.lv.setText(`Lv.${monster.level}`)

        const species = speciesOf(monster.genome)
        const block = releaseBlockOf(player, monster.id)
        const isSelected = this.selected.has(monster.id)
        const fill = isSelected
          ? 0xfff0b8
          : this.selecting && block
            ? 0xd6d0dc
            : COLORS.panel
        const border = isSelected ? COLORS.gold : species.rarity === 'legendary' ? 0xd09a10 : species.rarity === 'epic' ? 0x8a52c8 : COLORS.ink

        cell.bg.clear()
        drawPanel(cell.bg, 0, 0, CELL_W, CELL_H, fill, border)
        // Element color dot top-left.
        cell.bg.fillStyle(ELEMENT_COLORS[species.element]).fillRect(6, 6, 8, 8)
        cell.bg.lineStyle(1, COLORS.ink).strokeRect(6, 6, 8, 8)

        if (monster.locked) drawLockIcon(cell.bg, CELL_W - 18, 5, true)
        if (this.selecting && !block) drawCheckBox(cell.bg, CELL_W - 21, 5, isSelected)

        const inParty = player.party.includes(monster.id)
        const inPreset = !inParty && presetSlotsContaining(player.presets, monster.id).length > 0
        if (inParty || inPreset) {
          const pillColor = inParty ? COLORS.blue : 0x8a52c8
          const pillX = 18
          cell.bg.fillStyle(pillColor).fillRoundedRect(pillX, 4, 16, 16, 3)
          cell.tag.setPosition(pillX + 8, 12).setText(inParty ? 'P' : '★').setVisible(true)
        } else {
          cell.tag.setVisible(false)
        }

        cell.sprite.setAlpha(this.selecting && block ? 0.45 : 1)
      }
    }

    this.scrollbar.clear()
    if (this.maxScroll > 0) {
      this.scrollbar.fillStyle(0xffffff, 0.15).fillRect(WIDTH - 5, GRID_TOP, 3, GRID_H)
      const totalH = this.maxScroll + GRID_H
      const thumbH = Math.max(28, Math.round((GRID_H / totalH) * GRID_H))
      const thumbY = GRID_TOP + Math.round((this.scrollY / this.maxScroll) * (GRID_H - thumbH))
      this.scrollbar.fillStyle(COLORS.gold, 0.85).fillRect(WIDTH - 5, thumbY, 3, thumbH)
    }
  }

  private buildFooter() {
    for (const b of this.footerButtons) b.destroy()
    for (const o of this.footerObjects) o.destroy()
    this.footerButtons = []
    this.footerObjects = []

    const player = app.player!
    const total = Object.keys(player.monsters).length

    if (!this.selecting) {
      this.footerObjects.push(
        label(this, 12, FOOTER_Y + 15, t('storageCount', { shown: this.list.length, total }), {
          size: 14,
          color: 0xffffff,
        }),
      )
      if (this.maxScroll > 0) {
        this.footerButtons.push(
          button(this, {
            id: 'scroll-up',
            x: 242,
            y: FOOTER_Y,
            w: 52,
            h: 48,
            text: '▲',
            size: 18,
            onPress: () => this.setScroll(this.scrollY - STEP_Y * 3),
          }),
          button(this, {
            id: 'scroll-down',
            x: 300,
            y: FOOTER_Y,
            w: 52,
            h: 48,
            text: '▼',
            size: 18,
            onPress: () => this.setScroll(this.scrollY + STEP_Y * 3),
          }),
        )
      }
      return
    }

    this.footerButtons.push(
      button(this, {
        id: 'select-cancel',
        x: 8,
        y: FOOTER_Y,
        w: 80,
        h: 48,
        size: 14,
        text: t('cancel'),
        sfx: 'cancel',
        onPress: () => this.restartWith({ selecting: false }),
      }),
      button(this, {
        id: 'select-clear',
        x: 92,
        y: FOOTER_Y,
        w: 104,
        h: 48,
        size: 14,
        text: t('selectedCount', { n: this.selected.size, max: MAX_BATCH_RELEASE }),
        enabled: this.selected.size > 0,
        onPress: () => {
          this.selected.clear()
          this.syncPool()
          this.buildFooter()
        },
      }),
      button(this, {
        id: 'batch-release',
        x: 200,
        y: FOOTER_Y,
        w: 152,
        h: 48,
        size: 14,
        text: t('batchReleaseBtn', { n: this.selected.size }),
        fill: 0xffd0d0,
        enabled: this.selected.size > 0,
        onPress: () => void this.runBatchRelease(),
      }),
    )
  }

  private onCellTap(id: string) {
    const player = app.player!
    if (!this.selecting) {
      this.openMonsterModal(id)
      return
    }
    const block = releaseBlockOf(player, id)
    if (block) {
      if (block === 'in_preset') {
        const names = presetSlotsContaining(player.presets, id)
          .map((slot) => presetTitle(player.presets[slot]!, slot))
          .join(t('listComma'))
        toast(this, t('releaseBlockedInPreset', { presets: names }))
      } else {
        toast(this, errorText(block))
      }
      return
    }
    if (this.selected.has(id)) {
      this.selected.delete(id)
    } else {
      if (this.selected.size >= MAX_BATCH_RELEASE) {
        toast(this, t('batchMaxToast', { max: MAX_BATCH_RELEASE }))
        return
      }
      this.selected.add(id)
    }
    this.syncPool()
    this.buildFooter()
  }

  private async runBatchRelease() {
    if (this.selected.size === 0) return
    const player = app.player!
    const blocked: BlockedSummary = { locked: 0, party: 0, preset: 0 }
    for (const monster of this.list) {
      const reason = releaseBlockOf(player, monster.id)
      if (reason === 'monster_locked') blocked.locked += 1
      else if (reason === 'in_party') blocked.party += 1
      else if (reason === 'in_preset') blocked.preset += 1
    }
    this.modalOpen = true
    const toastMsg = await releaseBatch(this, [...this.selected], blocked)
    this.modalOpen = false
    if (toastMsg) {
      this.restartWith({ selecting: false, toastMsg })
    }
  }

  private openMonsterModal(id: string) {
    const player = app.player!
    const monster = player.monsters[id]
    if (!monster) return
    this.modalOpen = true
    const close = this.openModal()
    const made: Array<{ destroy(): void }> = []
    const buttons: Button[] = []
    const dismiss = () => {
      for (const object of made) object.destroy()
      for (const b of buttons) b.destroy()
      close()
      this.modalOpen = false
    }

    const { genome, level } = monster
    const species = speciesOf(genome)
    const dy = SAFE.top + EXTRA
    const add = <T extends Phaser.GameObjects.GameObject & { setDepth(depth: number): unknown }>(object: T) => {
      object.setDepth(61)
      made.push(object)
      return object
    }

    add(this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0c0820, 0.75).setOrigin(0).setInteractive()).setDepth(60)
    add(panel(this, 8, dy + 64, WIDTH - 16, 570)).setDepth(60)
    add(monsterImage(this, 82, dy + 214, genome, level, 3))
    add(label(this, 160, dy + 78, displayNameOf(monster), { size: 18, wrap: 180 }))
    if (monster.nickname) add(label(this, 160, dy + 102, monsterName(genome, level, getLanguage()), { size: 12, color: 0x5a5078 }))
    for (const object of elementChip(this, 160, dy + 122, genome)) add(object)
    add(label(this, 210, dy + 122, t(`rarity_${species.rarity}`), { size: 12, color: rarityColor(genome) }))
    const max = statsOf(genome, level).hp
    add(label(this, 160, dy + 146, `Lv.${level}   HP ${monster.hp}/${max}`, { size: 14, ...(monster.hp === 0 ? { color: COLORS.red } : {}) }))
    add(bar(this, 162, dy + 172, 170, 8, monster.hp / max).g)
    add(bar(this, 162, dy + 190, 170, 5, level >= MAX_LEVEL ? 1 : monster.exp / expToNext(level), 0x58b8f4).g)
    add(label(this, 160, dy + 200, level >= MAX_LEVEL ? 'MAX' : `EXP ${monster.exp}/${expToNext(level)}`, { size: 12, color: 0x5a5078 }))

    const yieldInfo = shardYield(monster)
    const shardText = formatShards({ fire: 0, water: 0, electric: 0, wood: 0, [yieldInfo.element]: yieldInfo.count })
    const badges: string[] = []
    if (monster.locked) badges.push(t('lockedBadge'))
    if (player.party.includes(id)) badges.push(t('inPartyBadge'))
    if (presetSlotsContaining(player.presets, id).length > 0) badges.push(t('inPresetBadge'))
    const metaLine = badges.length > 0 ? `${t('shardGain', { shards: shardText })}　[${badges.join('/')}]` : t('shardGain', { shards: shardText })
    const metaLabel = add(label(this, 24, dy + 220, metaLine, { size: 14, color: 0x5a5078, wrap: WIDTH - 48 }))
    const statsTop = Math.max(dy + 246, Math.round(metaLabel.y + metaLabel.height + 6))

    statLine(statsOf(genome, level)).forEach((line, i) => add(label(this, 28 + (i % 2) * 160, statsTop + Math.floor(i / 2) * 22, line, { size: 14 })))
    const movesTop = statsTop + 50
    add(label(this, 28, movesTop, t('moves'), { size: 14, color: 0x5a5078 }))
    movesOf(genome, level).forEach((move, i) => add(label(this, 28 + (i % 2) * 160, movesTop + 22 + Math.floor(i / 2) * 22, `・${moveName(move)}`, { size: 14 })))

    const slot = player.party.indexOf(id)
    const actions: Array<{ id: string; text: string; fill?: number; run: () => Promise<void> | void }> = [
      {
        id: 'lock',
        text: monster.locked ? t('unlock') : t('lock'),
        fill: monster.locked ? COLORS.gold : COLORS.panel,
        run: async () => {
          const next = !monster.locked
          if (await this.runChange(() => app.post(`/api/monsters/${id}/lock`, { locked: next }))) {
            dismiss()
            this.restartWith({ toastMsg: t(next ? 'lockDone' : 'unlockDone') })
          }
        },
      },
      slot < 0
        ? {
            id: 'join',
            text: t('toParty'),
            run: async () => {
              if (await this.joinParty(id)) {
                dismiss()
                this.restartWith({})
              }
            },
          }
        : {
            id: 'store',
            text: t('toStorage'),
            run: async () => {
              if (player.party.length <= 1) return void (await say(this, t('keepOne'), 120))
              if (await this.runChange(() => app.post('/api/party', { ids: player.party.filter((m) => m !== id) }))) {
                dismiss()
                this.restartWith({})
              }
            },
          },
      {
        id: 'rename',
        text: t('rename'),
        run: async () => {
          const nickname = await prompt(this, t('rename'), {
            placeholder: t('nicknamePlaceholder'),
            maxLength: 12,
            value: monster.nickname ?? '',
            allowEmpty: true,
          })
          if (nickname !== null && (await this.runChange(() => app.post(`/api/monsters/${id}/nickname`, { nickname })))) {
            dismiss()
            this.restartWith({})
          }
        },
      },
      {
        id: 'release',
        text: t('release'),
        fill: 0xffd0d0,
        run: async () => {
          const toastMsg = await releaseSingle(this, id)
          if (toastMsg) {
            dismiss()
            this.restartWith({ toastMsg })
          }
        },
      },
    ]

    actions.forEach((action, i) => {
      const madeBtn = button(this, {
        id: action.id,
        x: 24 + (i % 2) * 160,
        y: dy + 394 + Math.floor(i / 2) * 58,
        w: 152,
        h: 50,
        size: 14,
        text: action.text,
        ...(action.fill === undefined ? {} : { fill: action.fill }),
        onPress: () => void action.run(),
      })
      madeBtn.container.setDepth(62)
      buttons.push(madeBtn)
    })

    const closer = button(this, { id: 'back', x: 24, y: dy + 562, w: 152, h: 56, text: t('back'), sfx: 'cancel', onPress: dismiss })
    closer.container.setDepth(62)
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
    sharer.container.setDepth(62)
    buttons.push(sharer)
  }

  private async joinParty(id: string): Promise<boolean> {
    const player = app.player!
    if (player.party.length < MAX_PARTY) {
      return this.runChange(() => app.post('/api/party', { ids: [...player.party, id] }))
    }
    const out = await choose<string | null>(
      this,
      t('swapWith'),
      [
        ...player.party.map((member, i) => ({
          id: `swap-${i}`,
          text: `${displayNameOf(player.monsters[member]!)}  Lv.${player.monsters[member]!.level}`,
          value: member,
        })),
        { id: 'cancel', text: t('cancel'), value: null },
      ],
      120,
    )
    if (!out) return false
    return this.runChange(() => app.post('/api/party', { ids: player.party.map((m) => (m === out ? id : m)) }))
  }

  private async runChange(task: () => Promise<void>): Promise<boolean> {
    try {
      await task()
      return true
    } catch (error) {
      toast(this, errorText(error instanceof ApiError ? error.code : 'network'))
      return false
    }
  }

  private restartWith(patch: Partial<StorageState>) {
    this.scene.restart({
      filter: patch.filter ?? this.filter,
      sort: patch.sort ?? this.sort,
      scrollY: patch.scrollY ?? this.scrollY,
      selecting: patch.selecting ?? this.selecting,
      ...(patch.toastMsg ? { toastMsg: patch.toastMsg } : {}),
    })
  }
}
