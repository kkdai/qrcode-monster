import Phaser from 'phaser'
import { app } from '../app.ts'
import { t } from '../i18n.ts'
import { SAFE, WIDTH, ZOOM } from '../ui/base.ts'
import { label } from '../ui/widgets.ts'

/** Sits above every scene and reports the connection. */
export class OverlayScene extends Phaser.Scene {
  private banner!: Phaser.GameObjects.Container
  private text!: Phaser.GameObjects.Text

  constructor() {
    super('overlay')
  }

  create() {
    this.cameras.main.setOrigin(0, 0).setZoom(ZOOM)
    const back = this.add.rectangle(0, 0, WIDTH, SAFE.top + 30, 0xb83a4e).setOrigin(0)
    this.text = label(this, WIDTH / 2, SAFE.top + 15, '', { size: 12, color: 0xffffff, align: 'center' }).setOrigin(0.5)
    this.banner = this.add.container(0, 0, [back, this.text]).setVisible(false)
  }

  update() {
    const state = app.linkState
    this.banner.setVisible(state !== 'online')
    if (state !== 'online') {
      this.text.setText(t(state === 'replaced' ? 'replaced' : 'connecting'))
      this.scene.bringToTop()
    }
  }
}
