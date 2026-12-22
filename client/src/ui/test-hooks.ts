import type Phaser from 'phaser'
import { BaseScene, HEIGHT, WIDTH } from './base.ts'

/**
 * With `?e2e`, lets a browser test find buttons on the canvas. It only reports where they
 * are: the test still has to click or tap them like a player.
 */
export function installTestHooks(game: Phaser.Game) {
  const active = () =>
    game.scene.getScenes(true).filter((scene): scene is BaseScene => scene instanceof BaseScene)
  Object.assign(window, {
    qrm: {
      scene: () => active().map((scene) => scene.scene.key).join(','),
      targets: () => {
        const canvas = game.canvas.getBoundingClientRect()
        const sx = canvas.width / WIDTH
        const sy = canvas.height / HEIGHT
        return active().flatMap((scene) =>
          scene.activeTargets().map((target) => ({
            id: target.id,
            x: canvas.left + target.x * sx,
            y: canvas.top + target.y * sy,
            w: target.w * sx,
            h: target.h * sy,
          })),
        )
      },
    },
  })
}
