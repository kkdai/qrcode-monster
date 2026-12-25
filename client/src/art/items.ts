import type Phaser from 'phaser'
import type { ItemId } from '@qrm/shared'
import { blob, canvasTexture, rect } from './pixel.ts'

/** Original 20x20 pixel icons shared by the shop and battle item animations. */
export function itemTexture(scene: Phaser.Scene, item: ItemId): string {
  switch (item) {
    case 'potion':
      return canvasTexture(scene, 'item:potion', 20, 20, (ctx) => {
        blob(ctx, '#2a2240', 10, 13, 7, 7)
        blob(ctx, '#e8f4ff', 10, 13, 6, 6)
        blob(ctx, '#f0607a', 10, 14, 5, 4)
        rect(ctx, '#2a2240', 7, 2, 6, 6)
        rect(ctx, '#c89058', 8, 2, 4, 3)
        rect(ctx, '#e8f4ff', 8, 5, 4, 3)
        rect(ctx, '#ffffff', 6, 10, 2, 3)
      })
    case 'potionBig':
      return canvasTexture(scene, 'item:potionBig', 20, 20, (ctx) => {
        blob(ctx, '#2a2240', 10, 12, 8, 7)
        blob(ctx, '#fff3d0', 10, 12, 7, 6)
        blob(ctx, '#e84870', 10, 13, 6, 5)
        rect(ctx, '#2a2240', 7, 1, 6, 6)
        rect(ctx, '#f5c542', 8, 2, 4, 3)
        rect(ctx, '#ffffff', 6, 9, 2, 4)
      })
    case 'tonic':
      return canvasTexture(scene, 'item:tonic', 20, 20, (ctx) => {
        rect(ctx, '#2a2240', 5, 6, 10, 12)
        rect(ctx, '#d8fff0', 6, 7, 8, 10)
        rect(ctx, '#38c890', 6, 10, 8, 7)
        rect(ctx, '#2a2240', 7, 2, 6, 5)
        rect(ctx, '#f5c542', 8, 3, 4, 3)
        rect(ctx, '#ffffff', 7, 8, 2, 5)
      })
    case 'pebble':
      return canvasTexture(scene, 'item:pebble', 20, 20, (ctx) => {
        blob(ctx, '#2a2240', 10, 12, 8, 6)
        blob(ctx, '#7e7c90', 10, 12, 7, 5)
        blob(ctx, '#a8a6bc', 9, 10, 5, 3)
        blob(ctx, '#5a586c', 11, 14, 5, 2)
        rect(ctx, '#eceaf6', 6, 8, 3, 2)
        rect(ctx, '#ffffff', 6, 8, 2, 1)
        rect(ctx, '#5a586c', 13, 11, 2, 1)
        rect(ctx, '#5a586c', 8, 13, 1, 1)
      })
    case 'cookie':
      return canvasTexture(scene, 'item:cookie', 20, 20, (ctx) => {
        rect(ctx, '#fff3c8', 6, 1, 1, 2)
        rect(ctx, '#fff3c8', 13, 2, 1, 2)
        blob(ctx, '#2a2240', 10, 12, 8, 7)
        blob(ctx, '#c47c2e', 10, 12, 7, 6)
        blob(ctx, '#e8a84e', 10, 11, 6, 5)
        blob(ctx, '#ffd478', 8, 9, 4, 2)
        rect(ctx, '#522c14', 6, 9, 2, 2)
        rect(ctx, '#522c14', 12, 9, 2, 2)
        rect(ctx, '#522c14', 9, 12, 2, 2)
        rect(ctx, '#522c14', 13, 13, 2, 2)
        rect(ctx, '#522c14', 6, 14, 2, 1)
      })
    case 'capsule':
      return canvasTexture(scene, 'item:capsule', 20, 20, (ctx) => {
        rect(ctx, '#2a2240', 2, 2, 16, 16)
        rect(ctx, '#ffd23c', 3, 3, 14, 14)
        rect(ctx, '#2a2240', 6, 6, 8, 8)
        rect(ctx, '#58d8f4', 8, 8, 4, 4)
        for (const [x, y] of [[3, 3], [13, 3], [3, 13]] as const) {
          rect(ctx, '#2a2240', x, y, 4, 4)
          rect(ctx, '#fff4c0', x + 1, y + 1, 2, 2)
        }
      })
    case 'capsulePlus':
      return canvasTexture(scene, 'item:capsulePlus', 20, 20, (ctx) => {
        rect(ctx, '#2a2240', 2, 2, 16, 16)
        rect(ctx, '#58b8ff', 3, 3, 14, 14)
        rect(ctx, '#2a2240', 6, 6, 8, 8)
        rect(ctx, '#ffe26a', 8, 8, 4, 4)
        for (const [x, y] of [[3, 3], [13, 3], [3, 13]] as const) {
          rect(ctx, '#2a2240', x, y, 4, 4)
          rect(ctx, '#ffffff', x + 1, y + 1, 2, 2)
        }
      })
  }
}
