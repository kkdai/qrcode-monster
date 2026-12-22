import type { BaseScene } from './base.ts'
import { HEIGHT, WIDTH } from './base.ts'

/**
 * HTML placed over the canvas at logical coordinates, for what the canvas cannot do:
 * text entry, the file picker and the camera preview. Removed when the scene shuts down.
 */
export function overlay<T extends HTMLElement>(scene: BaseScene, element: T, x: number, y: number, w: number, h: number): T {
  const root = document.getElementById('overlay')!
  const layout = () => {
    const canvas = scene.game.canvas.getBoundingClientRect()
    const sx = canvas.width / WIDTH
    const sy = canvas.height / HEIGHT
    Object.assign(element.style, {
      left: `${canvas.left + x * sx}px`,
      top: `${canvas.top + y * sy}px`,
      width: `${w * sx}px`,
      height: `${h * sy}px`,
    })
  }
  root.append(element)
  layout()
  window.addEventListener('resize', layout)
  const remove = () => {
    window.removeEventListener('resize', layout)
    element.remove()
  }
  scene.onShutdown(remove)
  element.addEventListener('overlay-remove', remove, { once: true })
  return element
}

export const removeOverlay = (element: HTMLElement) => element.dispatchEvent(new Event('overlay-remove'))
