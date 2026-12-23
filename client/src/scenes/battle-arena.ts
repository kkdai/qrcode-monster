import type { BattleKind } from '@qrm/shared'
import { blob, canvasTexture, rect } from '../art/pixel.ts'
import { HEIGHT, type BaseScene } from '../ui/base.ts'
import { LAYOUTS } from './battle-actor.ts'

const SKIES: Record<BattleKind, [string, string, string, string]> = {
  wild: ['#8fd4ff', '#d8f4ff', '#7ec85a', '#62ae4c'],
  trainer: ['#f4a878', '#ffe0b0', '#b8a078', '#9c845e'],
  pvp: ['#4a3a8a', '#a888d8', '#6a5a9a', '#54467e'],
}

/** Sky, hills and two platforms, painted at half resolution. */
export function arena(scene: BaseScene, kind: BattleKind) {
  const [top, low, ground, shade] = SKIES[kind]
  // Painted around the two sprites, so the ground follows them on taller screens.
  const h = Math.ceil(HEIGHT / 2)
  const [foe, you] = [LAYOUTS.foe.sprite.y / 2, LAYOUTS.you.sprite.y / 2]
  const horizon = foe - 14
  const key = canvasTexture(scene, `arena:${kind}`, 180, h, (ctx) => {
    const sky = ctx.createLinearGradient(0, 0, 0, horizon + 6)
    sky.addColorStop(0, top)
    sky.addColorStop(1, low)
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, 180, horizon + 6)
    for (const [x, y, r] of [[28, 30, 10], [40, 32, 8], [130, 18, 8], [140, 20, 11]] as const) blob(ctx, 'rgba(255,255,255,0.8)', x, y + (horizon - 104) / 2, r, r * 0.55)
    blob(ctx, shade, 30, horizon + 8, 70, 26)
    blob(ctx, shade, 160, horizon + 10, 80, 32)
    rect(ctx, ground, 0, horizon, 180, h - horizon)
    for (let y = horizon + 4; y < h; y += 9) {
      for (let x = (y * 7) % 23; x < 180; x += 23) rect(ctx, shade, x, y, 3, 1)
    }
    for (const [x, y, rx] of [[130, foe + 1, 46], [50, you + 1, 62]] as const) {
      blob(ctx, 'rgba(0,0,0,0.18)', x, y + 3, rx, rx * 0.24)
      blob(ctx, '#e8d8a0', x, y, rx, rx * 0.22)
      blob(ctx, '#f6ecc0', x, y - 2, rx - 6, rx * 0.16)
    }
  })
  scene.add.image(0, 0, key).setOrigin(0).setScale(2)
}
