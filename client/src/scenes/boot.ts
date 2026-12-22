import { app } from '../app.ts'
import { makeTiles } from '../art/tiles.ts'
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
    makeTiles(this)
    this.scene.launch('overlay')
    const stop = loading(this)
    try {
      const signedIn = await app.resume()
      // A running battle replaces this scene from the socket's ready message.
      if (!this.scene.isActive() || app.inBattle) return
      if (signedIn && app.invite) this.scene.start('lobby')
      else this.scene.start('title', { signedIn })
    } catch {
      stop()
      label(this, WIDTH / 2, HEIGHT / 2 - 60, t('networkError'), { color: 0xffffff, align: 'center', wrap: WIDTH - 40 })
      button(this, { id: 'retry', x: 90, y: HEIGHT / 2, w: 180, h: 52, text: t('ok'), onPress: () => this.scene.restart() })
    }
  }
}
