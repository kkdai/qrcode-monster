import type Phaser from 'phaser'

/** Registers a texture painted once on a 2D canvas. */
export function canvasTexture(scene: Phaser.Scene, key: string, w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  if (scene.textures.exists(key)) return key
  const texture = scene.textures.createCanvas(key, w, h)!
  paint(texture.getContext())
  texture.refresh()
  return key
}

export const rect = (ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number) => {
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, h)
}

/** Paints a sprite written as rows of palette keys. A dot is transparent. */
export function stamp(ctx: CanvasRenderingContext2D, rows: readonly string[], palette: Record<string, string>, x = 0, y = 0, flip = false) {
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const color = palette[row[flip ? row.length - 1 - dx : dx]!]
      if (color) rect(ctx, color, x + dx, y + dy, 1, 1)
    }
  })
}

/** A filled ellipse on whole pixels, without the smoothing that arc() applies. */
export function blob(ctx: CanvasRenderingContext2D, color: string, cx: number, cy: number, rx: number, ry: number) {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - ((y + 0.5 - cy) / ry) ** 2)))
    if (half > 0) rect(ctx, color, Math.round(cx - half), y, half * 2, 1)
  }
}
