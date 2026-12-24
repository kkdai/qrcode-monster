import type Phaser from 'phaser'
import { stageOf, type Genome, type Stage } from '@qrm/shared'
import { drawMonster, toImageData } from '../sprites/monster.ts'
import { SIZE } from '../sprites/raster.ts'
import { canvasTexture, blob } from './pixel.ts'

export function monsterTexture(scene: Phaser.Scene, genome: Genome, stage: Stage, back = false): string {
  const key = `monster:${genome}:${stage}:${back ? 'b' : 'f'}`
  return canvasTexture(scene, key, SIZE, SIZE, (ctx) => ctx.putImageData(toImageData(drawMonster(genome, stage, back).pixels), 0, 0))
}

/** Existing family stage-3 sprite overlaid with a deterministic pixel-art "noise" glitch effect for weekly raid titans. */
export function raidBossTexture(scene: Phaser.Scene, genome: Genome): string {
  const key = `raid-boss:${genome}`
  return canvasTexture(scene, key, SIZE, SIZE, (ctx) => {
    const base = toImageData(drawMonster(genome, 3, false).pixels)
    const data = base.data
    // Subtle chromatic glitch shift on 3 deterministic scanline bands + violet/cyan noise sparks around the silhouette.
    const glitchRows = [12, 13, 24, 25, 34]
    const copy = new Uint8ClampedArray(data)
    for (const row of glitchRows) {
      const shift = row % 2 === 0 ? 1 : -1
      for (let x = 0; x < SIZE; x++) {
        const sx = Math.max(0, Math.min(SIZE - 1, x - shift))
        const dst = (row * SIZE + x) * 4
        const src = (row * SIZE + sx) * 4
        if (copy[src + 3]! > 0) {
          data[dst] = Math.min(255, copy[src]! + (shift > 0 ? 48 : 0))
          data[dst + 1] = copy[src + 1]!
          data[dst + 2] = Math.min(255, copy[src + 2]! + (shift < 0 ? 64 : 36))
          data[dst + 3] = copy[src + 3]!
        }
      }
    }
    ctx.putImageData(base, 0, 0)
    // Pixel noise aura flecks around the boss silhouette.
    const flecks: ReadonlyArray<[number, number, number, string]> = [
      [5, 8, 2, '#ff4fd8'],
      [41, 10, 2, '#48f0ff'],
      [3, 22, 3, '#c468ff'],
      [42, 26, 2, '#ff4fd8'],
      [7, 36, 2, '#48f0ff'],
      [39, 38, 3, '#c468ff'],
      [22, 2, 2, '#ff4fd8'],
      [30, 4, 2, '#48f0ff'],
    ]
    for (const [x, y, w, color] of flecks) {
      ctx.fillStyle = color
      ctx.fillRect(x, y, w, 1)
    }
  })
}

/** The sprite for a level, at `scale` screen pixels per art pixel, anchored at its feet. */
export function monsterImage(scene: Phaser.Scene, x: number, y: number, genome: Genome, level: number, scale: number, back = false) {
  return scene.add.image(x, y, monsterTexture(scene, genome, stageOf(level), back)).setScale(scale).setOrigin(0.5, 46 / SIZE)
}

/** Enlarged weekly raid titan sprite reusing an existing family's stage-3 form with noise effect. */
export function raidBossImage(scene: Phaser.Scene, x: number, y: number, genome: Genome, scale: number) {
  return scene.add.image(x, y, raidBossTexture(scene, genome)).setScale(scale).setOrigin(0.5, 46 / SIZE)
}

export function shadowTexture(scene: Phaser.Scene) {
  return canvasTexture(scene, 'shadow', 40, 10, (ctx) => blob(ctx, 'rgba(20,16,40,0.35)', 20, 5, 19, 5))
}
