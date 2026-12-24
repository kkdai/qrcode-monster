import {
  QUEST_ALL_CAPSULES,
  QUEST_ALL_COINS,
  QUEST_COINS,
  QUEST_COUNT,
  TAIPEI_OFFSET_MS,
  dayOf,
  questStatuses,
  type QuestKind,
} from '@qrm/shared'
import { app } from '../app.ts'
import { t } from '../i18n.ts'
import { BaseScene, EXTRA, SAFE, WIDTH } from '../ui/base.ts'
import { backdrop, fadeIn, goTo, header } from '../ui/screen.ts'
import { COLORS, bar, label, panel } from '../ui/widgets.ts'

const DAY_MS = 86_400_000

const questLabel = (kind: QuestKind, target: number) => t(`quest_${kind}`, { n: target })

function formatUntilMidnight(now: number): string {
  const remaining = Math.max(0, DAY_MS - ((now + TAIPEI_OFFSET_MS) % DAY_MS))
  const totalSeconds = Math.floor(remaining / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':')
}

/** Daily quests: three cards, all-clear bonus, and countdown to Taipei midnight. */
export class QuestsScene extends BaseScene {
  constructor() {
    super('quests')
  }

  create() {
    fadeIn(this)
    backdrop(this, 0x2e4a5e, 0x13202e)
    header(this, t('questsTitle'), () => goTo(this, 'town'))

    const now = Date.now()
    const currentDay = dayOf(now)
    const quests = questStatuses(app.player!, currentDay)
    const doneCount = quests.filter((quest) => quest.done).length
    const allDone = doneCount >= QUEST_COUNT

    const spread = Math.min(18, Math.round(EXTRA / 5))
    const startY = SAFE.top + 72 + Math.round(spread * 0.6)
    const cardStep = 112 + Math.round(spread * 0.6)

    quests.forEach((quest, index) => {
      const y = startY + index * cardStep
      panel(this, 12, y, WIDTH - 24, 102, quest.done ? 0xe6f7e0 : COLORS.panel)
      label(this, 26, y + 12, questLabel(quest.kind, quest.target), { size: 14, wrap: 204 })
      label(this, WIDTH - 26, y + 12, quest.done ? t('questComplete') : t('questRewardCoins', { n: QUEST_COINS }), {
        size: 14,
        color: quest.done ? 0x2a8a3a : 0x8a6400,
        align: 'right',
      })
      bar(this, 26, y + 66, 224, 16, quest.progress / quest.target, quest.done ? COLORS.green : COLORS.blue)
      label(this, WIDTH - 26, y + 64, `${quest.progress}/${quest.target}`, { size: 14, align: 'right' })
    })

    const bonusY = startY + 3 * cardStep + 6
    const bonusH = 112
    panel(this, 12, bonusY, WIDTH - 24, bonusH, allDone ? 0xfff3c4 : COLORS.panel)
    label(this, 26, bonusY + 14, t('questAllTitle'), { size: 16 })
    label(this, WIDTH - 26, bonusY + 16, allDone ? t('questComplete') : `${doneCount}/${QUEST_COUNT}`, {
      size: 14,
      color: allDone ? 0x2a8a3a : 0x5a5078,
      align: 'right',
    })
    label(this, 26, bonusY + 44, t('questAllReward', { coins: QUEST_ALL_COINS, capsules: QUEST_ALL_CAPSULES }), {
      size: 14,
      color: 0x8a6400,
      wrap: WIDTH - 52,
    })
    label(this, 26, bonusY + 72, t('questAutoHint'), { size: 14, color: 0x5a5078, wrap: WIDTH - 52 })

    const countdown = label(
      this,
      WIDTH / 2,
      bonusY + bonusH + 16 + Math.round(spread * 0.6),
      t('questResetIn', { time: formatUntilMidnight(now) }),
      {
        size: 14,
        color: 0xd8eefc,
        align: 'center',
        wrap: WIDTH - 32,
      },
    )
    const timer = this.time.addEvent({
      delay: 1000,
      loop: true,
      callback: () => {
        const tick = Date.now()
        if (dayOf(tick) !== currentDay) {
          this.scene.restart()
          return
        }
        countdown.setText(t('questResetIn', { time: formatUntilMidnight(tick) }))
      },
    })
    this.onShutdown(() => timer.remove())
  }
}
