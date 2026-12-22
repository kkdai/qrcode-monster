import Phaser from 'phaser'

class TitleScene extends Phaser.Scene {
  create() {
    this.add
      .text(this.scale.width / 2, this.scale.height / 2, 'QR Code Monster', { fontSize: '24px', color: '#ffffff' })
      .setOrigin(0.5)
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 360,
  height: 640,
  pixelArt: true,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [TitleScene],
})
