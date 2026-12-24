import type { BattleResult, Rewards } from '@qrm/shared'
import { sound } from '../audio.ts'
import { t } from '../i18n.ts'
import { BOTTOM, HEIGHT, SAFE, WIDTH, type BaseScene } from './base.ts'
import { goTo } from './screen.ts'
import { COLORS, button, label, panel } from './widgets.ts'

/** End-of-battle modal for AI-controlled trainer card clone challenges. */
export function showCloneResults(scene: BaseScene, result: BattleResult, rewards: Rewards, forfeited = false) {
  sound.play(result === 'win' ? 'level' : 'faint')
  const extra = rewards.quests ? 48 : 0
  const height = 250 + extra
  const top = Math.round((SAFE.top + BOTTOM) / 2) - Math.round(height / 2)
  scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0c0820, 0.6).setOrigin(0).setDepth(80)
  panel(scene, 24, top, WIDTH - 48, height).setDepth(81)

  const line = (y: number, text: string, size = 14, color = COLORS.ink) =>
    label(scene, WIDTH / 2, top + y, text, { size, color, align: 'center', wrap: WIDTH - 72 }).setDepth(82)

  const verdict = result === 'win' ? 'win' : result === 'draw' ? 'draw' : 'lose'
  line(22, t(verdict), 36, verdict === 'win' ? COLORS.accent : COLORS.ink)
  line(90, rewards.coins > 0 ? t('matchCoins', { n: rewards.coins }) : t(forfeited ? 'cardForfeitNoCoins' : 'cardNoCoins'), 14, 0x8a6400)

  if (rewards.quests) {
    const questLine = rewards.quests.allDone
      ? t('pvpQuestAll', { coins: rewards.quests.coins, capsules: rewards.quests.capsules })
      : t('pvpQuestDone', { count: rewards.quests.completed.length, coins: rewards.quests.coins })
    line(124, questLine, 14, 0x2a8a3a)
  }

  const leave = button(scene, {
    id: 'leave',
    x: 60,
    y: top + 168 + extra,
    w: WIDTH - 120,
    h: 56,
    text: t('cardBackTown'),
    fill: COLORS.gold,
    onPress: () => goTo(scene, 'town'),
  })
  leave.container.setDepth(83)
}
