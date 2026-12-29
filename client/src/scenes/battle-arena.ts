import type Phaser from 'phaser'
import type { BattleKind, RegionId } from '@qrm/shared'
import { blob, canvasTexture, rect } from '../art/pixel.ts'
import { HEIGHT, type BaseScene } from '../ui/base.ts'
import { LAYOUTS } from './battle-actor.ts'

const SKIES: Record<BattleKind, [string, string, string, string]> = {
  wild: ['#8fd4ff', '#d8f4ff', '#7ec85a', '#62ae4c'],
  trainer: ['#f4a878', '#ffe0b0', '#b8a078', '#9c845e'],
  pvp: ['#4a3a8a', '#a888d8', '#6a5a9a', '#54467e'],
  raid: ['#180a30', '#5c2478', '#3c2a54', '#281a3c'],
}

const MOUNTAIN_SKY: [string, string, string, string] = ['#88b8c8', '#e8f4ec', '#5a8a4a', '#47703c']
const NIGHT_SKIES: Record<'arcade' | 'tower', [string, string, string, string]> = {
  arcade: ['#141834', '#4a3c8c', '#3a4258', '#2a3044'],
  tower: ['#100820', '#5a2a60', '#3c3050', '#2a2038'],
}

/** Half-res overscan margin (12 -> 24 logical px per edge) so battlefield shakes never expose the backdrop. */
const PAD = 12

/** Sky, hills and two platforms, painted at half resolution and themed by region when applicable. */
export function arena(
  scene: BaseScene,
  kind: BattleKind,
  region: RegionId | null = null,
  stage?: Phaser.GameObjects.Container,
) {
  const theme = kind === 'pvp' || kind === 'raid' ? kind : (region ?? kind)
  // Painted around the two sprites, so the ground follows them on taller screens.
  const h = Math.ceil(HEIGHT / 2)
  const fullW = 180 + PAD * 2
  const fullH = h + PAD * 2
  const [foe, you] = [LAYOUTS.foe.sprite.y / 2, LAYOUTS.you.sprite.y / 2]
  const horizon = foe - 14
  const key = canvasTexture(scene, `arena:${theme}`, fullW, fullH, (ctx) => {
    ctx.save()
    ctx.translate(PAD, PAD)
    if (theme === 'market') {
      const sky = ctx.createLinearGradient(0, -PAD, 0, horizon + 6)
      sky.addColorStop(0, '#2a1844')
      sky.addColorStop(0.65, '#7c3664')
      sky.addColorStop(1, '#e87854')
      ctx.fillStyle = sky
      ctx.fillRect(-PAD, -PAD, fullW, horizon + 6 + PAD)
      // Distant night-market rooflines and warm hanging lanterns.
      rect(ctx, '#241432', -PAD, horizon - 14, 48 + PAD, 16)
      rect(ctx, '#2c183c', 56, horizon - 18, 62, 20)
      rect(ctx, '#241432', 128, horizon - 12, 52 + PAD, 14)
      for (let x = -12; x < 180 + PAD; x += 22) {
        rect(ctx, '#ff6848', x, horizon - 20 + (((x % 3) + 3) % 3), 5, 6)
        rect(ctx, '#fff0a8', x + 1, horizon - 19 + (((x % 3) + 3) % 3), 3, 4)
      }
      rect(ctx, '#4e3b56', -PAD, horizon, fullW, h - horizon + PAD)
      for (let y = horizon + 5; y < h + PAD; y += 8) {
        rect(ctx, '#3a2a42', -PAD, y, fullW, 1)
        for (let x = ((y * 5) % 18) - 18; x < 180 + PAD; x += 18) rect(ctx, '#665070', x, y + 2, 7, 2)
      }
      for (const [x, y, rx] of [[130, foe + 1, 46], [50, you + 1, 62]] as const) {
        blob(ctx, 'rgba(0,0,0,0.28)', x, y + 3, rx, rx * 0.24)
        blob(ctx, '#886878', x, y, rx, rx * 0.22)
        blob(ctx, '#b8949e', x, y - 2, rx - 6, rx * 0.16)
      }
      ctx.restore()
      return
    }

    if (theme === 'harbor') {
      const sky = ctx.createLinearGradient(0, -PAD, 0, horizon + 6)
      sky.addColorStop(0, '#4488cc')
      sky.addColorStop(1, '#c8ecff')
      ctx.fillStyle = sky
      ctx.fillRect(-PAD, -PAD, fullW, horizon + 6 + PAD)
      for (const [x, y, r] of [[34, 24, 11], [48, 26, 9], [122, 18, 10]] as const) blob(ctx, 'rgba(255,255,255,0.85)', x, y + (horizon - 104) / 2, r, r * 0.5)
      // Distant sea band and lighthouse silhouette.
      rect(ctx, '#2f72b4', -PAD, horizon - 12, fullW, 14)
      for (let x = -12; x < 180 + PAD; x += 26) rect(ctx, '#9ad8ff', x, horizon - 7, 10, 1)
      rect(ctx, '#e8e4dc', 148, horizon - 30, 8, 20)
      rect(ctx, '#d9485b', 148, horizon - 26, 8, 4)
      rect(ctx, '#ffd850', 150, horizon - 34, 4, 4)
      // Harbor timber pier floor.
      rect(ctx, '#866a50', -PAD, horizon, fullW, h - horizon + PAD)
      for (let y = horizon + 6; y < h + PAD; y += 8) rect(ctx, '#68503c', -PAD, y, fullW, 1)
      for (const [x, y, rx] of [[130, foe + 1, 46], [50, you + 1, 62]] as const) {
        blob(ctx, 'rgba(0,0,0,0.22)', x, y + 3, rx, rx * 0.24)
        blob(ctx, '#b89a78', x, y, rx, rx * 0.22)
        blob(ctx, '#d4b894', x, y - 2, rx - 6, rx * 0.16)
      }
      ctx.restore()
      return
    }

    const night = theme === 'arcade' || theme === 'tower'
    const [top, low, ground, shade] = theme === 'mountain' ? MOUNTAIN_SKY : night ? NIGHT_SKIES[theme] : SKIES[kind]
    const sky = ctx.createLinearGradient(0, -PAD, 0, horizon + 6)
    sky.addColorStop(0, top)
    sky.addColorStop(1, low)
    ctx.fillStyle = sky
    ctx.fillRect(-PAD, -PAD, fullW, horizon + 6 + PAD)
    if (theme === 'raid') {
      for (let i = 0; i < 12; i++) {
        rect(ctx, i % 2 === 0 ? '#ff52d0' : '#48e8ff', (i * 29) % 166, 8 + ((i * 17) % Math.max(20, horizon - 16)), 10 + (i % 3) * 4, 2)
      }
    } else if (!night) for (const [x, y, r] of [[28, 30, 10], [40, 32, 8], [130, 18, 8], [140, 20, 11]] as const) blob(ctx, 'rgba(255,255,255,0.8)', x, y + (horizon - 104) / 2, r, r * 0.55)
    blob(ctx, shade, 30, horizon + 8, 74, 26)
    blob(ctx, shade, 160, horizon + 10, 84, 32)
    if (theme === 'arcade') {
      for (let x = -18, i = 0; x < 180 + PAD; x += 24, i++) {
        rect(ctx, '#20243a', x, horizon - 26 - (i % 3) * 6, 18, 40)
        rect(ctx, ['#48d8ff', '#ff78b8', '#ffd448'][i % 3]!, x + 3, horizon - 22 - (i % 3) * 6, 12, 7)
      }
    } else if (theme === 'mountain') {
      for (let x = -9; x < 180 + PAD; x += 13) rect(ctx, '#3a6a3a', x, horizon - 22 - (((x % 5) + 5) % 5) * 3, 3, 30)
      rect(ctx, 'rgba(255,255,255,0.35)', -PAD, horizon - 8, fullW, 6)
    } else if (theme === 'tower') {
      rect(ctx, '#20162c', 78, -PAD, 24, horizon + PAD)
      for (let y = 6; y < horizon; y += 12) rect(ctx, '#ff5ac8', 82, y, 16, 2)
    }
    rect(ctx, ground, -PAD, horizon, fullW, h - horizon + PAD)
    for (let y = horizon + 4; y < h + PAD; y += 9) {
      for (let x = ((y * 7) % 23) - 23; x < 180 + PAD; x += 23) rect(ctx, shade, x, y, 3, 1)
    }
    for (const [x, y, rx] of [[130, foe + 1, 46], [50, you + 1, 62]] as const) {
      blob(ctx, 'rgba(0,0,0,0.18)', x, y + 3, rx, rx * 0.24)
      blob(ctx, '#e8d8a0', x, y, rx, rx * 0.22)
      blob(ctx, '#f6ecc0', x, y - 2, rx - 6, rx * 0.16)
    }
    ctx.restore()
  })
  const image = scene.add.image(-PAD * 2, -PAD * 2, key).setOrigin(0).setScale(2)
  if (stage) stage.add(image)
  return image
}
