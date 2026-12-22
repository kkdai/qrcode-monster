import type { BattleKind } from '@qrm/shared'
import { blob, canvasTexture, rect } from '../art/pixel.ts'
import type { BaseScene } from '../ui/base.ts'

const SKIES: Record<BattleKind, [string, string, string, string]> = {
  wild: ['#8fd4ff', '#d8f4ff', '#7ec85a', '#62ae4c'],
  trainer: ['#f4a878', '#ffe0b0', '#b8a078', '#9c845e'],
  pvp: ['#4a3a8a', '#a888d8', '#6a5a9a', '#54467e'],
}

/** Sky, hills and two platforms, painted at half resolution. */
export function arena(scene: BaseScene, kind: BattleKind) {
  const [top, low, ground, shade] = SKIES[kind]
  const key = canvasTexture(scene, `arena:${kind}`, 180, 320, (ctx) => {
    const sky = ctx.createLinearGradient(0, 0, 0, 110)
    sky.addColorStop(0, top)
    sky.addColorStop(1, low)
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, 180, 110)
    for (const [x, y, r] of [[28, 30, 10], [40, 32, 8], [130, 18, 8], [140, 20, 11]] as const) blob(ctx, 'rgba(255,255,255,0.8)', x, y, r, r * 0.55)
    blob(ctx, shade, 30, 112, 70, 26)
    blob(ctx, shade, 160, 114, 80, 32)
    rect(ctx, ground, 0, 104, 180, 216)
    for (let y = 108; y < 230; y += 9) {
      for (let x = (y * 7) % 23; x < 180; x += 23) rect(ctx, shade, x, y, 3, 1)
    }
    for (const [x, y, rx] of [[130, 119, 46], [50, 217, 62]] as const) {
      blob(ctx, 'rgba(0,0,0,0.18)', x, y + 3, rx, rx * 0.24)
      blob(ctx, '#e8d8a0', x, y, rx, rx * 0.22)
      blob(ctx, '#f6ecc0', x, y - 2, rx - 6, rx * 0.16)
    }
  })
  scene.add.image(0, 0, key).setOrigin(0).setScale(2)
}
