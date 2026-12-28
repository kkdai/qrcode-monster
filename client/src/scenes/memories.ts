import {
  MAX_ORIGIN_LENGTH,
  bondPointsOf,
  daysTogether,
  heartProgress,
  memoryTimeline,
  monsterName,
  personalityOf,
  stageOf,
  type TimelineEntry,
} from '@qrm/shared'
import { app } from '../app.ts'
import {
  BUDDY_DECOR_ORIGIN_Y,
  buddyCrownTexture,
  buddyDecorOffset,
  buddyRibbonTexture,
  formatTaipeiDate,
  heartsBar,
} from '../art/buddy.ts'
import { monsterImage, shadowTexture } from '../art/monsters.ts'
import { sound } from '../audio.ts'
import { errorText, getLanguage, t, trainerName, type TextKey } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BOTTOM, BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { toast } from '../ui/dialog.ts'
import { prompt } from '../ui/input.ts'
import { backdrop, fadeIn, goTo, header } from '../ui/screen.ts'
import { displayNameOf } from '../ui/storage-widgets.ts'
import { COLORS, bar, button, fontSize, label, panel } from '../ui/widgets.ts'

export interface MemoriesData {
  monsterId: string
  from: 'town' | 'party' | 'storage'
  page?: number
  toastMsg?: string
}

const ENTRY_COLORS: Record<TimelineEntry['kind'], number> = {
  met: 0x4aa050,
  evolved: 0x3f8fe0,
  guardian: 0xd49a00,
  maxed: 0xd09a10,
  heart: 0xe8557a,
}

export class MemoriesScene extends BaseScene {
  private args!: MemoriesData

  constructor() {
    super('memories')
  }

  create(data: MemoriesData) {
    fadeIn(this)
    backdrop(this, 0x4a3b5c, 0x1a1428)
    this.args = data

    const player = app.player
    const monster = player?.monsters[data.monsterId]
    const back = () => {
      if (data.from === 'town') goTo(this, 'town')
      else goTo(this, data.from, { open: data.monsterId })
    }
    if (!player || !monster) {
      back()
      return
    }

    const lang = getLanguage()
    header(this, t('memoriesTitle'), back)

    // Top profile card: portrait, name, species, personality, hearts + progress, days together.
    const profileTop = SAFE.top + 62
    const profileH = 166
    panel(this, 8, profileTop, WIDTH - 16, profileH)

    const footX = 62
    const footY = profileTop + 124
    this.add.image(footX, footY, shadowTexture(this)).setOrigin(0.5).setScale(1.4)
    const portrait = monsterImage(this, footX, footY, monster.genome, monster.level, 2)
    this.tweens.add({ targets: portrait, scaleY: 1.92, yoyo: true, repeat: -1, duration: 800, ease: 'Sine.inOut' })

    const progress = heartProgress(bondPointsOf(monster))
    if (progress.level >= 3) {
      const pos = buddyDecorOffset(monster.genome, stageOf(monster.level), false, 2, false)
      this.add
        .image(footX + pos.x, footY + pos.y, progress.level >= 5 ? buddyCrownTexture(this) : buddyRibbonTexture(this))
        .setOrigin(0.5, BUDDY_DECOR_ORIGIN_Y)
        .setScale(2)
    }

    const infoX = 118
    const infoW = WIDTH - infoX - 18
    const nameText = label(this, infoX, profileTop + 10, displayNameOf(monster), { size: 16, wrap: infoW })
    const speciesLine = `${monsterName(monster.genome, monster.level, lang)}  Lv.${monster.level}`
    const subText = label(this, infoX, Math.round(nameText.y + nameText.height + 2), speciesLine, {
      size: 13,
      color: 0x5a5078,
      wrap: infoW,
    })

    const personality = personalityOf(monster.genome)
    const personalityText = label(
      this,
      infoX,
      Math.round(subText.y + subText.height + 3),
      `${t('personalityLabel')}${t(`personality_${personality}` as TextKey)}`,
      { size: 13, color: 0x6b4c8a },
    )

    const progressLabel = progress.next !== null ? `${progress.points}/${progress.next}` : 'MAX'
    const heartsY = Math.round(personalityText.y + personalityText.height + 5)
    const heartsObj = label(this, infoX, heartsY, `${heartsBar(progress.level)}  ${progressLabel}`, {
      size: 14,
      color: 0xd93860,
    })
    const ratio = progress.next === null ? 1 : (progress.points - progress.current) / (progress.next - progress.current)
    const barY = Math.round(heartsObj.y + heartsObj.height + 4)
    bar(this, infoX, barY, infoW - 6, 7, ratio, 0xe8557a)

    const days = daysTogether(monster.caughtAt, Date.now())
    label(this, infoX, barY + 12, t('daysTogether', { n: days }), { size: 13, color: 0x5a5078 })

    // Origin card (private note, editable)
    const originTop = profileTop + profileH + 6
    const originH = 60
    panel(this, 8, originTop, WIDTH - 16, originH)
    label(this, 18, originTop + 7, t('originLabel'), { size: 12, color: 0x5a5078 })
    label(this, 18, originTop + 24, monster.origin ?? t('originEmpty'), {
      size: 13,
      color: monster.origin ? COLORS.ink : 0x8a8298,
      wrap: 234,
    })
    button(this, {
      id: 'edit-origin',
      x: 262,
      y: originTop + 7,
      w: 84,
      h: 46,
      size: 14,
      fill: COLORS.gold,
      text: monster.origin ? t('originEdit') : t('originWrite'),
      onPress: () => void this.editOrigin(monster.id, monster.origin ?? ''),
    })

    // Walk together / Rest toggle
    const buddyBtnTop = originTop + originH + 6
    const isBuddy = player.buddy === monster.id
    button(this, {
      id: 'toggle-buddy',
      x: 8,
      y: buddyBtnTop,
      w: WIDTH - 16,
      h: 48,
      size: 16,
      fill: isBuddy ? COLORS.panel : 0xd8f5d0,
      text: isBuddy ? t('buddyRest') : t('buddyWalk'),
      onPress: () => void this.toggleBuddy(monster.id, isBuddy, displayNameOf(monster)),
    })

    // Memory timeline panel with pagination (row height scales with crisp device pixel font size)
    const timelineTop = buddyBtnTop + 54
    const pagerY = BOTTOM - 54
    const timeline = memoryTimeline(monster)
    const noExtraMemories = !monster.memories || monster.memories.length === 0
    const rowH = Math.ceil((fontSize(14) + 5) * 2 + 10)
    const maxBottomWithPager = pagerY - 6
    const rawH = BOTTOM - 10 - timelineTop
    const prelimPerPage = Math.max(3, Math.floor((maxBottomWithPager - timelineTop - 36) / rowH))
    const needsPager = timeline.length > prelimPerPage
    const timelineH = needsPager ? maxBottomWithPager - timelineTop : rawH
    const perPage = Math.max(3, Math.floor((timelineH - 36) / rowH))
    const pages = Math.max(1, Math.ceil(timeline.length / perPage))
    // Keep oldest -> newest ordering across pages, but open on the latest page by default.
    const page = Math.min(Math.max(0, data.page ?? pages - 1), pages - 1)
    this.args = { ...data, page }

    panel(this, 8, timelineTop, WIDTH - 16, timelineH)
    label(this, 18, timelineTop + 8, t('timelineTitle'), { size: 14, color: 0x5a5078 })

    const slice = timeline.slice(page * perPage, (page + 1) * perPage)
    let rowY = timelineTop + 30
    const dots = this.add.graphics()
    for (const entry of slice) {
      dots.fillStyle(ENTRY_COLORS[entry.kind]).fillCircle(24, rowY + 12, 4)
      dots.lineStyle(1, COLORS.ink).strokeCircle(24, rowY + 12, 4)
      const dateStr = formatTaipeiDate(entry.at, lang)
      const dateText = label(this, 36, rowY + 2, dateStr, { size: 12, color: 0x6a6080 })
      const descText = label(this, 36, Math.round(dateText.y + dateText.height + 1), this.describe(entry), {
        size: 13,
        color: COLORS.ink,
        wrap: WIDTH - 58,
      })
      rowY = Math.max(rowY + rowH, Math.round(descText.y + descText.height + 6))
    }

    if (noExtraMemories && page === 0) {
      label(this, 24, rowY + 6, t('mem_emptyNote'), { size: 13, color: 0x6a6080, wrap: WIDTH - 48 })
    }

    if (pages > 1) {
      const turn = (by: number) => () =>
        this.scene.restart({ ...this.args, page: (page + by + pages) % pages, toastMsg: undefined })
      button(this, { id: 'prev', x: 90, y: pagerY, w: 56, h: 48, text: '‹', size: 24, onPress: turn(-1) })
      button(this, { id: 'next', x: 214, y: pagerY, w: 56, h: 48, text: '›', size: 24, onPress: turn(1) })
      label(this, WIDTH / 2, pagerY + 14, `${page + 1}/${pages}`, { color: 0xffffff, align: 'center' })
    }

    if (data.toastMsg) toast(this, data.toastMsg)
  }

  private describe(entry: TimelineEntry): string {
    switch (entry.kind) {
      case 'met':
        return t('mem_met')
      case 'evolved':
        return t('mem_evolved', { stage: entry.stage })
      case 'guardian':
        return t('mem_guardian', { name: trainerName(entry.trainer) })
      case 'maxed':
        return t('mem_maxed')
      case 'heart':
        return t('mem_heart', { n: entry.level })
    }
  }

  private async editOrigin(id: string, current: string) {
    const next = await prompt(this, t('originPromptTitle'), {
      placeholder: t('originPlaceholder'),
      maxLength: MAX_ORIGIN_LENGTH,
      value: current,
      allowEmpty: true,
    })
    if (next === null) return
    await this.runChange(
      () => app.post(`/api/monsters/${id}/origin`, { origin: next }),
      next === '' ? t('originCleared') : t('originSaved'),
    )
  }

  private toggleBuddy(id: string, isBuddy: boolean, name: string) {
    return this.runChange(
      () => app.post('/api/buddy', { id: isBuddy ? null : id }),
      isBuddy ? t('buddyRestDone') : t('buddyWalkDone', { name }),
    )
  }

  private async runChange(task: () => Promise<void>, done: string) {
    const release = this.openModal()
    try {
      await task()
      sound.play('confirm')
      this.scene.restart({ ...this.args, toastMsg: done })
    } catch (error) {
      release()
      toast(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }
}
