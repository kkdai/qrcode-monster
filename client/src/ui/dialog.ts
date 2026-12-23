import { sound } from '../audio.ts'
import { t } from '../i18n.ts'
import { BOTTOM, HEIGHT, SAFE, WIDTH, type BaseScene } from './base.ts'
import { button, label, panel } from './widgets.ts'

const BOX = { x: 8, y: BOTTOM - 150, w: WIDTH - 16, h: 142 }

/** A speech box that types out its text. A tap shows everything, the next tap continues. */
export function say(scene: BaseScene, text: string, depth = 100): Promise<void> {
  const close = scene.openModal()
  const frame = panel(scene, BOX.x, BOX.y, BOX.w, BOX.h).setDepth(depth)
  const body = label(scene, BOX.x + 16, BOX.y + 14, text, { size: 16, wrap: BOX.w - 32 }).setDepth(depth)
  // Wrap once with the full text so words do not jump between lines while typing; the
  // pieces typed out already hold those breaks, so wrapping them again changes nothing.
  const full = body.getWrappedText(text).join('\n')
  body.setText('')
  const arrow = label(scene, BOX.x + BOX.w - 26, BOX.y + BOX.h - 26, '▼', { size: 12 }).setDepth(depth).setVisible(false)
  scene.tweens.add({ targets: arrow, y: arrow.y + 4, yoyo: true, repeat: -1, duration: 350 })
  let shown = 0
  const typing = scene.time.addEvent({
    delay: 28,
    loop: true,
    callback: () => {
      shown += 1
      body.setText(full.slice(0, shown))
      if (shown % 3 === 0) sound.play('blip')
      if (shown >= full.length) reveal()
    },
  })
  const reveal = () => {
    typing.remove()
    shown = full.length
    body.setText(full)
    arrow.setVisible(true)
  }
  return new Promise((done) => {
    const zone = button(scene, {
      id: 'next',
      x: 0,
      y: 0,
      w: WIDTH,
      h: HEIGHT,
      sfx: 'blip',
      invisible: true,
      onPress: () => {
        if (shown < full.length) return reveal()
        typing.remove()
        for (const object of [frame, body, arrow]) object.destroy()
        zone.destroy()
        close()
        done()
      },
    })
    zone.container.setDepth(depth + 1)
  })
}

export interface Choice<T> {
  id: string
  text: string
  value: T
  enabled?: boolean
  fill?: number
}

/** A question with stacked answer buttons over a dimmed screen. */
export function choose<T>(scene: BaseScene, question: string, choices: Choice<T>[], depth = 100): Promise<T> {
  const close = scene.openModal()
  const shade = scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0c0820, 0.55).setOrigin(0).setDepth(depth).setInteractive()
  const step = 56
  const text = label(scene, WIDTH / 2, 0, question, { size: 16, align: 'center', wrap: WIDTH - 72 }).setDepth(depth + 1)
  const height = text.height + choices.length * step + 44
  const top = Math.round((HEIGHT - height) / 2)
  const frame = panel(scene, 20, top, WIDTH - 40, height).setDepth(depth)
  text.setY(top + 18)
  return new Promise((done) => {
    const buttons = choices.map((choice, index) => {
      const made = button(scene, {
        id: choice.id,
        x: 40,
        y: top + text.height + 32 + index * step,
        w: WIDTH - 80,
        h: 48,
        text: choice.text,
        ...(choice.enabled === undefined ? {} : { enabled: choice.enabled }),
        ...(choice.fill === undefined ? {} : { fill: choice.fill }),
        onPress: () => {
          for (const object of [shade, frame, text]) object.destroy()
          for (const other of buttons) other.destroy()
          close()
          done(choice.value)
        },
      })
      made.container.setDepth(depth + 2)
      return made
    })
  })
}

export const confirm = (scene: BaseScene, question: string) =>
  choose(scene, question, [
    { id: 'yes', text: t('yes'), value: true },
    { id: 'cancel', text: t('no'), value: false },
  ])

/** A short message that fades out by itself and does not block input. */
export function toast(scene: BaseScene, text: string) {
  const y = SAFE.top + 84
  const body = label(scene, WIDTH / 2, y, text, { size: 14, color: 0xffffff, align: 'center', wrap: WIDTH - 60 }).setDepth(201)
  const back = scene.add.rectangle(WIDTH / 2, y + body.height / 2, Math.min(WIDTH - 24, Math.max(200, body.width + 24)), body.height + 12, 0x1b1630).setDepth(200).setStrokeStyle(2, 0xf5c542)
  scene.tweens.add({ targets: [body, back], alpha: 0, delay: 2600, duration: 500, onComplete: () => [body, back].forEach((o) => o.destroy()) })
}
