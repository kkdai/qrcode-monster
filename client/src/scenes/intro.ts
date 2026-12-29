import { STARTERS, STARTER_LEVEL, monsterName, movesOf, speciesOf, statsOf, type StarterId } from '@qrm/shared'
import { app } from '../app.ts'
import { monsterImage, shadowTexture } from '../art/monsters.ts'
import { personTexture } from '../art/people.ts'
import { getLanguage, errorText, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BaseScene, EXTRA, SAFE, WIDTH } from '../ui/base.ts'
import { choose, say } from '../ui/dialog.ts'
import { prompt } from '../ui/input.ts'
import { elementChip, moveName, statLine } from '../ui/monster-info.ts'
import { finishRestoredUi } from '../ui/restore.ts'
import { backdrop, fadeIn, goTo, loading } from '../ui/screen.ts'
import { sound } from '../audio.ts'
import { button, label, panel } from '../ui/widgets.ts'

export class IntroScene extends BaseScene {
  constructor() {
    super('intro')
  }

  async create() {
    fadeIn(this)
    backdrop(this, 0x2f6a8a, 0x14263a)
    shadowTexture(this)
    const floor = SAFE.top + 372 + Math.round(EXTRA / 2)
    this.add.image(WIDTH / 2, floor, 'shadow').setScale(4)
    const professor = this.add.sprite(WIDTH / 2, floor, personTexture(this, 'professor'), 'down:0').setOrigin(0.5, 1).setScale(8)
    this.tweens.add({ targets: professor, y: floor - 4, yoyo: true, repeat: -1, duration: 900 })
    await say(this, t('prof1'))
    await say(this, t('prof2'))
    let name: string | null = null
    while (!name) name = await prompt(this, t('askName'), { placeholder: t('namePlaceholder'), maxLength: 12, value: t('defaultName') })
    this.tweens.add({ targets: professor, alpha: 0, duration: 200 })
    this.pickStarter(name)
  }

  private pickStarter(name: string) {
    this.children.removeAll(true)
    this.tweens.killAll()
    backdrop(this, 0x2f6a8a, 0x14263a)
    const slack = EXTRA / 4
    label(this, WIDTH / 2, SAFE.top + Math.round(16 + slack), t('askStarter', { name }), { size: 16, color: 0xffffff, align: 'center', wrap: WIDTH - 20 })
    const ids = Object.keys(STARTERS) as StarterId[]
    ids.forEach((id, index) => {
      const genome = STARTERS[id]
      const y = SAFE.top + Math.round(58 + slack * 1.6 + index * (192 + slack))
      panel(this, 8, y, WIDTH - 16, 184)
      this.add.image(70, y + 122, 'shadow').setScale(2.2)
      const monster = monsterImage(this, 70, y + 122, genome, STARTER_LEVEL, 3)
      this.tweens.add({ targets: monster, scaleY: 2.92, yoyo: true, repeat: -1, duration: 700 + index * 90 })
      label(this, 136, y + 10, monsterName(genome, STARTER_LEVEL, getLanguage()), { size: 18 })
      elementChip(this, 136, y + 38, genome)
      const stats = statLine(statsOf(genome, STARTER_LEVEL))
      label(this, 136, y + 62, `${stats[0]}　${stats[1]}\n${stats[2]}　${stats[3]}`, { size: 12 })
      const moves = movesOf(genome, STARTER_LEVEL).map(moveName).join(' / ')
      label(this, 136, y + 100, moves, { size: 12, color: 0x5a5078, wrap: 200 })
      button(this, {
        id: `starter-${speciesOf(genome).element}`,
        x: 136,
        y: y + 128,
        w: 200,
        h: 48,
        text: t('ok'),
        onPress: () => void this.confirm(name, id),
      })
    })
  }

  private async confirm(name: string, starter: StarterId) {
    const sure = await choose(this, t('confirmStarter', { monster: monsterName(STARTERS[starter], STARTER_LEVEL, getLanguage()) }), [
      { id: 'yes', text: t('yes'), value: true },
      { id: 'cancel', text: t('no'), value: false },
    ])
    if (!sure) return
    const close = this.openModal()
    const stop = loading(this)
    try {
      const outcome = await app.register(name, starter)
      if (outcome === 'restored') {
        stop()
        close()
        sound.play('heal')
        await finishRestoredUi(this)
        return
      }
      goTo(this, app.invite ? 'lobby' : app.hasEvent() ? 'event' : app.hasIncomingCard() ? 'card-view' : 'town')
    } catch (error) {
      stop()
      close()
      await say(this, errorText(error instanceof ApiError ? error.code : 'network'))
    }
  }
}
