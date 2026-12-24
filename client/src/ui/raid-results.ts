import type { Rewards } from '@qrm/shared'
import { sound } from '../audio.ts'
import { t } from '../i18n.ts'
import { BOTTOM, HEIGHT, SAFE, WIDTH, type BaseScene } from './base.ts'
import { goTo } from './screen.ts'
import { COLORS, button, label, panel } from './widgets.ts'

/** End-of-battle modal for weekly raid titan attempts. */
export function showRaidResults(scene: BaseScene, raid: NonNullable<Rewards['raid']>, quests: Rewards['quests']) {
  sound.play(raid.defeated ? 'level' : 'confirm')
  const extra = quests ? 44 : 0
  const height = 278 + extra
  const top = Math.round((SAFE.top + BOTTOM) / 2) - Math.round(height / 2)
  scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0c0820, 0.6).setOrigin(0).setDepth(80)
  panel(scene, 20, top, WIDTH - 40, height).setDepth(81)

  const line = (y: number, text: string, size = 14, color = COLORS.ink) =>
    label(scene, WIDTH / 2, top + y, text, { size, color, align: 'center', wrap: WIDTH - 64 }).setDepth(82)

  line(20, t(raid.defeated ? 'raidResultDefeated' : 'raidResultDone'), 24, raid.defeated ? COLORS.accent : COLORS.ink)
  line(68, t('raidDealtLine', { n: raid.damage }), 18, 0x8a6400)
  line(106, raid.defeated ? t('raidDefeatedNote') : t('raidHpLeftLine', { hp: raid.hp, max: raid.maxHp }), 14, 0x4a4262)

  if (quests) {
    const questLine = quests.allDone
      ? t('pvpQuestAll', { coins: quests.coins, capsules: quests.capsules })
      : t('pvpQuestDone', { count: quests.completed.length, coins: quests.coins })
    line(146, questLine, 14, 0x2a8a3a)
  }

  const leave = button(scene, {
    id: 'leave',
    x: 48,
    y: top + 196 + extra,
    w: WIDTH - 96,
    h: 54,
    size: 16,
    text: t('raidBackBtn'),
    fill: COLORS.gold,
    onPress: () => goTo(scene, 'raid'),
  })
  leave.container.setDepth(83)
}
