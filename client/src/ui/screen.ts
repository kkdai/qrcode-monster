import { sound } from '../audio.ts'
import { t } from '../i18n.ts'
import { HEIGHT, SAFE, WIDTH, type BaseScene } from './base.ts'
import { COLORS, button, label, panel } from './widgets.ts'

export function goTo(scene: BaseScene, key: string, data?: object) {
  const camera = scene.cameras.main
  // A transparent modal swallows input while the screen fades.
  scene.openModal()
  camera.fadeOut(140, 12, 8, 32)
  // Without data Phaser hands a scene what it got last time, which would reopen an old popup.
  camera.once('camerafadeoutcomplete', () => scene.scene.start(key, data ?? {}))
}

export const fadeIn = (scene: BaseScene) => scene.cameras.main.fadeIn(160, 12, 8, 32)

/** Dark backdrop with a drifting pixel grid, shared by the menu screens. */
export function backdrop(scene: BaseScene, top = 0x3a2f6b, bottom = 0x171230) {
  const g = scene.add.graphics()
  g.fillGradientStyle(top, top, bottom, bottom, 1).fillRect(0, 0, WIDTH, HEIGHT)
  const dots = scene.add.graphics()
  dots.fillStyle(0xffffff, 0.07)
  for (let y = -32; y < HEIGHT; y += 32) {
    for (let x = -32; x < WIDTH; x += 32) dots.fillRect(x + ((y / 32) % 2 ? 16 : 0), y, 4, 4)
  }
  scene.tweens.add({ targets: dots, x: 32, y: 32, duration: 6000, repeat: -1 })
}

export function header(scene: BaseScene, title: string, back: () => void) {
  const y = SAFE.top + 10
  panel(scene, 68, y, WIDTH - 76, 48, COLORS.accent)
  label(scene, 68 + (WIDTH - 76) / 2, y + 24, title, { size: 18, color: 0xffffff, align: 'center', stroke: COLORS.ink }).setOrigin(0.5)
  button(scene, { id: 'back', x: 8, y, w: 52, h: 48, text: '‹', size: 24, sfx: 'cancel', onPress: back })
}

export function muteButton(scene: BaseScene, x: number, y: number) {
  const made = button(scene, {
    id: 'mute',
    x,
    y,
    w: 48,
    h: 48,
    text: sound.muted ? '×' : '♪',
    onPress: () => {
      sound.toggleMute()
      made.label!.setText(sound.muted ? '×' : '♪')
    },
  })
  return made
}

export const loading = (scene: BaseScene, text = t('loading')) => {
  const box = panel(scene, WIDTH / 2 - 90, HEIGHT / 2 - 26, 180, 52).setDepth(150)
  const body = label(scene, WIDTH / 2, HEIGHT / 2, text, { align: 'center' }).setOrigin(0.5).setDepth(151)
  scene.tweens.add({ targets: body, alpha: 0.35, yoyo: true, repeat: -1, duration: 450 })
  return () => {
    box.destroy()
    body.destroy()
  }
}
