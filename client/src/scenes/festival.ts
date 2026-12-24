import type { PublicFestival } from '@qrm/shared'
import { app } from '../app.ts'
import { errorText, getLanguage, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { say } from '../ui/dialog.ts'
import { startEncounter } from '../ui/encounter.ts'
import { backdrop, fadeIn, goTo, header, loading } from '../ui/screen.ts'
import { familyRow } from '../ui/silhouettes.ts'
import { COLORS, bar, button, label, panel } from '../ui/widgets.ts'

const STORY_KEY = 'qrm.festivalStory'
const day = (value: string) => value.slice(5).replace('-', '/')

/** The running festival: its story, three quests of its own, and the one they lead to. No countdowns. */
export class FestivalScene extends BaseScene {
  private busy = false

  constructor() {
    super('festival')
  }

  create() {
    fadeIn(this)
    this.busy = false
    backdrop(this, 0x6a3a2e, 0x241410)
    header(this, t('festivalTitle'), () => goTo(this, 'menu'))
    if (!app.player) {
      goTo(this, 'title', { signedIn: false })
      return
    }
    void this.fetchFestival()
  }

  private async fetchFestival() {
    const stop = loading(this)
    let festival: PublicFestival | null
    try {
      festival = await app.getFestival()
    } catch (error) {
      stop()
      if (!this.scene.isActive()) return
      await say(this, errorText(error instanceof ApiError ? error.code : 'network'))
      goTo(this, 'menu')
      return
    }
    stop()
    if (!this.scene.isActive()) return
    if (!festival) {
      const text = label(this, WIDTH / 2, SAFE.top + 90, t('festivalNone'), { size: 16, align: 'center', wrap: WIDTH - 56 }).setDepth(1)
      panel(this, 10, SAFE.top + 66, WIDTH - 20, text.height + 48, 0xfff8e6)
      return
    }
    this.draw(festival)
    // Told once per festival and year; the button brings it back.
    const seen = `${festival.id}:${festival.to}`
    if (localStorage.getItem(STORY_KEY) !== seen) {
      localStorage.setItem(STORY_KEY, seen)
      await this.tell(festival)
    }
  }

  private async tell(festival: PublicFestival) {
    for (const line of festival.story) {
      if (!this.scene.isActive()) return
      await say(this, line[getLanguage()])
    }
  }

  private draw(festival: PublicFestival) {
    const language = getLanguage()
    let y = SAFE.top + 66
    panel(this, 10, y, WIDTH - 20, 68, 0xfff8e6)
    label(this, 24, y + 10, festival.name[language], { size: 18 })
    label(this, 24, y + 40, t('festivalDates', { from: day(festival.from), to: day(festival.to) }), { size: 12, color: 0x5a5078 })
    button(this, { id: 'festival-story', x: WIDTH - 110, y: y + 8, w: 94, h: 48, size: 14, text: t('festivalStory'), onPress: () => void this.tell(festival) })
    y += 74

    for (const quest of festival.quests) {
      const done = quest.progress >= quest.target
      panel(this, 10, y, WIDTH - 20, 56, done ? 0xe6f7e0 : COLORS.panel)
      label(this, 24, y + 8, t(`quest_${quest.kind}`, { n: quest.target }), { size: 14, wrap: 250 })
      bar(this, 24, y + 34, 250, 10, quest.progress / quest.target, done ? COLORS.green : COLORS.blue)
      label(this, WIDTH - 24, y + 30, `${quest.progress}/${quest.target}`, { size: 14, align: 'right' })
      y += 60
    }

    y += 4
    y += familyRow(this, y, [festival.featured]) + 6
    const note = festival.claimed ? 'festivalMet' : !festival.unlocked ? 'festivalLocked' : festival.sure ? 'eventSure' : 'festivalReady'
    const noteLabel = label(this, WIDTH / 2, y, t(note), { size: 14, color: 0xfff3c4, align: 'center', wrap: WIDTH - 32 })
    y += noteLabel.height + 10
    if (festival.unlocked && !festival.claimed) {
      button(this, {
        id: 'festival-meet',
        x: 16,
        y,
        w: WIDTH - 32,
        h: 52,
        size: 18,
        fill: COLORS.accent,
        color: 0xffffff,
        text: t('rewardMeet'),
        onPress: () => void this.meet(),
      })
    }
  }

  private async meet() {
    if (this.busy) return
    this.busy = true
    try {
      if (!(await startEncounter(this, { type: 'bonus', bonus: 'festival' }))) this.busy = false
    } catch (error) {
      if (!this.scene.isActive()) return
      await say(this, errorText(error instanceof ApiError ? error.code : 'network'))
      this.scene.restart()
    }
  }
}
