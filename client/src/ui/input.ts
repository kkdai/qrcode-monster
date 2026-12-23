import { HEIGHT, SAFE, WIDTH, type BaseScene } from './base.ts'
import { overlay, removeOverlay } from './dom.ts'
import { t } from '../i18n.ts'
import { COLORS, button, label, panel } from './widgets.ts'

/** A text prompt: a DOM input, so the system keyboard and IME work. Resolves null on cancel. */
export function prompt(scene: BaseScene, question: string, options: { placeholder: string; maxLength: number; value?: string; allowEmpty?: boolean }) {
  const close = scene.openModal()
  const top = SAFE.top + 150
  const shade = scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0c0820, 0.6).setOrigin(0).setDepth(100).setInteractive()
  const frame = panel(scene, 20, top, WIDTH - 40, 196).setDepth(100)
  const title = label(scene, WIDTH / 2, top + 18, question, { size: 16, align: 'center', wrap: WIDTH - 72 }).setDepth(101)
  const input = document.createElement('input')
  input.type = 'text'
  input.maxLength = options.maxLength
  input.placeholder = options.placeholder
  input.value = options.value ?? ''
  input.autocomplete = 'off'
  input.setAttribute('aria-label', question)
  overlay(scene, input, 40, top + 72, WIDTH - 80, 48)
  input.focus()
  return new Promise<string | null>((done) => {
    const finish = (value: string | null) => {
      for (const object of [shade, frame, title]) object.destroy()
      for (const made of buttons) made.destroy()
      removeOverlay(input)
      close()
      done(value)
    }
    const submit = () => {
      const value = input.value.trim()
      if (value || options.allowEmpty) finish(value)
      else input.focus()
    }
    input.addEventListener('keydown', (event) => {
      if (event.isComposing) return
      if (event.key === 'Enter') submit()
      if (event.key === 'Escape') finish(null)
    })
    const buttons = [
      button(scene, { id: 'ok', x: 184, y: top + 132, w: 136, h: 48, text: t('ok'), fill: COLORS.accent, color: 0xffffff, onPress: submit }),
      button(scene, { id: 'cancel', x: 40, y: top + 132, w: 136, h: 48, text: t('cancel'), sfx: 'cancel', onPress: () => finish(null) }),
    ]
    for (const made of buttons) made.container.setDepth(102)
  })
}
