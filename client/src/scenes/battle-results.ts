import { monsterName, stageOf, type Growth, type Rewards, type BattleResult, type PublicPlayer } from '@qrm/shared'
import { monsterTexture } from '../art/monsters.ts'
import { sound } from '../audio.ts'
import { getLanguage, t } from '../i18n.ts'
import { EXTRA, HEIGHT, SAFE, WIDTH, type BaseScene } from '../ui/base.ts'
import { say } from '../ui/dialog.ts'
import { burst, qrTexture } from '../ui/fx.ts'
import { moveName } from '../ui/monster-info.ts'
import { button, label, panel, wait } from '../ui/widgets.ts'
import { LAYOUTS } from './battle-actor.ts'

/** Stats before and after, side by side. */
function levelPanel(scene: BaseScene, name: string, growth: Growth): Promise<void> {
  const close = scene.openModal()
  const dy = SAFE.top + Math.round(EXTRA / 2)
  const made = [panel(scene, 40, dy + 140, WIDTH - 80, 256).setDepth(90)] as Array<{ destroy(): void }>
  const add = <T extends Phaser.GameObjects.Text>(object: T) => {
    made.push(object.setDepth(91))
    return object
  }
  add(label(scene, WIDTH / 2, dy + 156, t('levelUp', { name, n: growth.to }), { size: 16, align: 'center', wrap: WIDTH - 100 }))
  add(label(scene, WIDTH / 2, dy + 200, `Lv.${growth.from} → Lv.${growth.to}`, { size: 14, color: 0x5a5078, align: 'center' }))
  ;(['hp', 'atk', 'def', 'spd'] as const).forEach((key, i) => {
    const y = dy + 232 + i * 28
    add(label(scene, 62, y, t(`stat_${key}`), { size: 14 }))
    add(label(scene, 196, y, String(growth.before[key]), { size: 14, align: 'right' }))
    add(label(scene, 214, y, '→', { size: 14 }))
    add(label(scene, 262, y, String(growth.after[key]), { size: 14, align: 'right' }))
    add(label(scene, 300, y, `+${growth.after[key] - growth.before[key]}`, { size: 14, color: 0x2a8a3a, align: 'right' }))
  })
  return new Promise((done) => {
    const ok = button(scene, {
      id: 'next',
      x: 110,
      y: dy + 340,
      w: 140,
      h: 48,
      text: t('ok'),
      onPress: () => {
        for (const object of made) object.destroy()
        ok.destroy()
        close()
        done()
      },
    })
    ok.container.setDepth(92)
  })
}

/** Silhouettes of the old and new forms alternate faster and faster, then the new one is revealed. */
async function evolution(scene: BaseScene, genome: string, growth: Growth, name: string, next: string) {
  const y = HEIGHT / 2 - 20
  const shade = scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x100a28, 1).setOrigin(0).setDepth(80)
  const old = monsterTexture(scene, genome, stageOf(growth.from))
  const fresh = monsterTexture(scene, genome, stageOf(growth.to))
  const sprite = scene.add.image(WIDTH / 2, y, old).setScale(5).setDepth(82)
  const code = scene.add.image(WIDTH / 2, y, qrTexture(scene)).setScale(2).setAlpha(0).setDepth(81)
  await say(scene, t('evolving', { name }), 85)
  sound.play('evolve')
  scene.tweens.add({ targets: code, scale: 18, angle: 180, alpha: { from: 0.5, to: 0 }, duration: 900, repeat: 2 })
  for (let i = 0, delay = 300; i < 16; i++, delay = Math.max(70, delay - 22)) {
    sprite.setTexture(i % 2 ? fresh : old).setTintFill(0xffffff)
    await wait(scene, delay)
  }
  sprite.setTexture(fresh).clearTint()
  scene.cameras.main.flash(500)
  burst(scene, WIDTH / 2, y, 'none', 83)
  burst(scene, WIDTH / 2, y, 'heal', 83)
  sound.play('level')
  scene.tweens.add({ targets: sprite, scale: 6, yoyo: true, duration: 220 })
  await say(scene, t('evolved', { name, next }), 85)
  for (const object of [shade, sprite, code]) object.destroy()
}

export async function showResults(
  scene: BaseScene,
  result: BattleResult,
  rewards: Rewards,
  player: PublicPlayer,
  tell: (text: string) => Promise<void>,
) {
  if (result === 'win') sound.play('level')
  if (result === 'win' || result === 'lose' || result === 'draw') await tell(t(result))
  if (rewards.caught) {
    const caught = player.monsters[rewards.caught]!
    const name = monsterName(caught.genome, caught.level, getLanguage())
    await tell(t('joined', { name, where: t(player.party.includes(caught.id) ? 'party' : 'storage') }))
  }
  if (rewards.coins > 0) {
    sound.play('buy')
    if (rewards.firstClear) await tell(t('firstClear'))
    await tell(t('coinsGot', { n: rewards.coins }))
  }
  for (const growth of rewards.growth) {
    const monster = player.monsters[growth.id]
    if (!monster) continue
    const named = (level: number) => monster.nickname ?? monsterName(monster.genome, level, getLanguage())
    const before = named(growth.from)
    await tell(t('expGot', { name: before, n: growth.exp }))
    if (growth.to === growth.from) continue
    sound.play('level')
    burst(scene, 100, LAYOUTS.you.sprite.y - 72, 'heal')
    await levelPanel(scene, before, growth)
    for (const move of growth.learned) await tell(t('learned', { name: before, move: moveName(move) }))
    if (growth.evolved) await evolution(scene, monster.genome, growth, before, monsterName(monster.genome, growth.to, getLanguage()))
  }
  if (rewards.whiteout !== null) await tell(t('whiteout', { n: rewards.whiteout }))
}
