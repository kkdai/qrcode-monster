import Phaser from 'phaser'
import { app } from '../app.ts'
import { sound } from '../audio.ts'
import { BattleScene } from '../scenes/battle.ts'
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
      linkState: () => app.linkState,
      audio: () => sound.debugState(),
      battle: () => {
        const scene = active().find((s): s is BattleScene => s instanceof BattleScene)
        return scene?.debugBattle() ?? null
      },
      texts: () => {
        const shown = (object: Phaser.GameObjects.GameObject): string[] => {
          if ('visible' in object && !object.visible) return []
          if (object instanceof Phaser.GameObjects.Container) return object.list.flatMap(shown)
          return object instanceof Phaser.GameObjects.Text && object.text ? [object.text] : []
        }
        return game.scene.getScenes(true).flatMap((scene) => scene.children.list.flatMap(shown))
      },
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
