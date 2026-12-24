import Phaser from 'phaser'
import { sound } from '../audio.ts'

export const WIDTH = 360

/**
 * Width is fixed; height follows the screen's shape between 640 and 800 so a phone is filled
 * without bars. Read once at load: a keyboard or toolbar resizing the window must not relayout.
 */
export const HEIGHT = Math.round(Math.min(800, Math.max(640, (WIDTH * window.innerHeight) / window.innerWidth)))

/** Logical height covered by the notch and the home indicator. Layouts keep controls out of it. */
export const SAFE = (() => {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:var(--safe-top,env(safe-area-inset-top));padding-bottom:var(--safe-bottom,env(safe-area-inset-bottom))'
  document.body.append(probe)
  const style = getComputedStyle(probe)
  const logical = HEIGHT / Math.min(window.innerHeight, (window.innerWidth * HEIGHT) / WIDTH)
  const inset = { top: Math.ceil(parseFloat(style.paddingTop) * logical) || 0, bottom: Math.ceil(parseFloat(style.paddingBottom) * logical) || 0 }
  probe.remove()
  return inset
})()

/** The lowest y that controls may reach. */
export const BOTTOM = HEIGHT - SAFE.bottom
/** Height gained over the shortest layout, after the insets take their share. */
export const EXTRA = Math.max(0, HEIGHT - 640 - SAFE.top - SAFE.bottom)

/** Physical canvas pixels per logical pixel. An integer keeps pixel art and the pixel font even. */
export const ZOOM = (() => {
  const fit = Math.min(window.innerWidth / WIDTH, window.innerHeight / HEIGHT)
  return Math.min(4, Math.max(2, Math.ceil(fit * window.devicePixelRatio - 0.15)))
})()

export interface Target {
  id: string
  /** Logical screen rectangle. */
  x: number
  y: number
  w: number
  h: number
  press(): void
  focus?(on: boolean): void
  enabled(): boolean
}

export type Pad = 'up' | 'down' | 'left' | 'right'

const KEYS: Record<string, Pad | 'ok' | 'back'> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  w: 'up', s: 'down', a: 'left', d: 'right', Enter: 'ok', z: 'ok', ' ': 'ok', Escape: 'back', x: 'back',
}

/** Shared by all scenes: logical 360-wide camera, buttons usable by touch or keyboard, and cleanup. */
export class BaseScene extends Phaser.Scene {
  private targets: Target[] = []
  private focused: Target | null = null
  private cleanups: Array<() => void> = []
  /** While set, only these targets respond, so a popup blocks what is under it. */
  private modal: Target[] | null = null

  init(_data?: object) {
    this.targets = []
    this.focused = null
    this.modal = null
    this.cameras.main.setOrigin(0, 0).setZoom(ZOOM)
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement) return
      const key = KEYS[event.key.length === 1 ? event.key.toLowerCase() : event.key]
      if (!key || !this.scene.isActive()) return
      event.preventDefault()
      sound.unlock()
      this.onKey(key)
    }
    window.addEventListener('keydown', onKey)
    this.onShutdown(() => window.removeEventListener('keydown', onKey))
    this.events.once('shutdown', () => {
      for (const cleanup of this.cleanups.splice(0)) cleanup()
    })
  }

  onShutdown(cleanup: () => void) {
    this.cleanups.push(cleanup)
  }

  /** Adds a touch area and returns a function that removes it. */
  addTarget(target: Target): () => void {
    ;(this.modal ?? this.targets).push(target)
    return () => {
      for (const list of [this.targets, this.modal ?? []]) {
        const at = list.indexOf(target)
        if (at >= 0) list.splice(at, 1)
      }
      if (this.focused === target) this.focused = null
    }
  }

  /** Targets added until the returned function runs replace the existing ones. */
  openModal(): () => void {
    const previous = this.modal
    this.focused?.focus?.(false)
    this.focused = null
    this.modal = []
    return () => {
      this.modal = previous
      this.focused = null
    }
  }

  activeTargets(): Target[] {
    return (this.modal ?? this.targets).filter((target) => target.enabled())
  }

  isBlocked(target: Target) {
    return !this.activeTargets().includes(target)
  }

  /** Arrows move the focus to the nearest button in that direction; OK presses it. */
  onKey(key: Pad | 'ok' | 'back') {
    const list = this.activeTargets()
    if (key === 'back') {
      list.find((target) => target.id === 'back' || target.id === 'cancel' || target.id === 'skip')?.press()
      return
    }
    const current = this.focused && list.includes(this.focused) ? this.focused : null
    if (key === 'ok') {
      const target = current ?? list[0]
      target?.press()
      return
    }
    let next = list[0] ?? null
    if (current) {
      const centre = (t: Target) => [t.x + t.w / 2, t.y + t.h / 2] as const
      const [cx, cy] = centre(current)
      let best = Infinity
      next = current
      for (const target of list) {
        const [x, y] = centre(target)
        const [ahead, aside] = key === 'up' ? [cy - y, x - cx] : key === 'down' ? [y - cy, x - cx] : key === 'left' ? [cx - x, y - cy] : [x - cx, y - cy]
        if (ahead <= 1) continue
        const cost = ahead + Math.abs(aside) * 2
        if (cost < best) [best, next] = [cost, target]
      }
    }
    this.focused?.focus?.(false)
    this.focused = next
    next?.focus?.(true)
    sound.play('blip')
  }
}
