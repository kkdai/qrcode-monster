import { app } from '../app.ts'
import { t } from '../i18n.ts'
import { BaseScene, HEIGHT, WIDTH } from '../ui/base.ts'
import { loading } from '../ui/screen.ts'
import { button, label } from '../ui/widgets.ts'

/** Loads the save, if there is one, before the title screen offers to start or continue. */
export class BootScene extends BaseScene {
  constructor() {
    super('boot')
  }

  async create() {
    this.scene.launch('overlay')
    const stop = loading(this)
    try {
      // Only auto-retry an unfinished restore when this device has no other local token to overwrite.
      if (!app.token && app.hasPendingRestore()) {
        const pending = await app.finishPendingRestore()
        if (!this.scene.isActive() || app.inBattle) return
        if (pending === 'restored') {
          app.justRestored = true
          this.scene.start('town')
          return
        }
        if (pending === 'invalid') app.pendingRestoreFailed = true
      }
      const signedIn = await app.resume()
      // A running battle replaces this scene from the socket's ready message.
      if (!this.scene.isActive() || app.inBattle) return
      // If the stored token turned out to be invalid, there is no local save left to protect.
      if (!signedIn && app.hasPendingRestore()) {
        const pending = await app.finishPendingRestore()
        if (!this.scene.isActive() || app.inBattle) return
        if (pending === 'restored') {
          app.justRestored = true
          this.scene.start('town')
          return
        }
        if (pending === 'invalid') app.pendingRestoreFailed = true
      }
      if (signedIn && app.invite && !app.incomingBackup && !app.hasPendingRestore()) this.scene.start('lobby')
      else if (signedIn && app.hasEvent() && !app.incomingBackup && !app.hasPendingRestore()) this.scene.start('event')
      else if (signedIn && app.hasIncomingCard() && !app.incomingBackup && !app.hasPendingRestore()) this.scene.start('card-view')
      else this.scene.start('title', { signedIn })
    } catch {
      stop()
      label(this, WIDTH / 2, HEIGHT / 2 - 60, t('networkError'), { color: 0xffffff, align: 'center', wrap: WIDTH - 40 })
      button(this, { id: 'retry', x: 90, y: HEIGHT / 2, w: 180, h: 52, text: t('ok'), onPress: () => this.scene.restart() })
    }
  }
}
