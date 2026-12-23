import type Phaser from 'phaser'
import { stageOf, type Genome, type Stage } from '@qrm/shared'
import { drawMonster, toImageData } from '../sprites/monster.ts'
import { SIZE } from '../sprites/raster.ts'
import { canvasTexture, blob } from './pixel.ts'

export function monsterTexture(scene: Phaser.Scene, genome: Genome, stage: Stage, back = false): string {
  const key = `monster:${genome}:${stage}:${back ? 'b' : 'f'}`
  return canvasTexture(scene, key, SIZE, SIZE, (ctx) => ctx.putImageData(toImageData(drawMonster(genome, stage, back).pixels), 0, 0))
}

/** The sprite for a level, at `scale` screen pixels per art pixel, anchored at its feet. */
export function monsterImage(scene: Phaser.Scene, x: number, y: number, genome: Genome, level: number, scale: number, back = false) {
  return scene.add.image(x, y, monsterTexture(scene, genome, stageOf(level), back)).setScale(scale).setOrigin(0.5, 46 / SIZE)
}

export function shadowTexture(scene: Phaser.Scene) {
  return canvasTexture(scene, 'shadow', 40, 10, (ctx) => blob(ctx, 'rgba(20,16,40,0.35)', 20, 5, 19, 5))
}
