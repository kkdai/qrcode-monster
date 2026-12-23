import type Phaser from 'phaser'
import { createRng } from '@qrm/shared'
import { blob, canvasTexture, rect } from './pixel.ts'

/** Map tiles are 16 art pixels, shown at twice that size. */
export const TILE = 16

const INK = '#22303a'

function grassBase(ctx: CanvasRenderingContext2D, seed: number) {
  rect(ctx, '#78c254', 0, 0, TILE, TILE)
  const rng = createRng(seed)
  for (let i = 0; i < 10; i++) rect(ctx, rng() < 0.5 ? '#8ad262' : '#68b048', Math.floor(rng() * 15), Math.floor(rng() * 15), 1, 2)
}

const PAINTERS: Record<string, (ctx: CanvasRenderingContext2D) => void> = {
  grass: (ctx) => grassBase(ctx, 1),
  grass2: (ctx) => grassBase(ctx, 7),
  path: (ctx) => {
    rect(ctx, '#e6cf94', 0, 0, TILE, TILE)
    const rng = createRng(3)
    for (let i = 0; i < 9; i++) rect(ctx, rng() < 0.5 ? '#f3e0ac' : '#cfb478', Math.floor(rng() * 14), Math.floor(rng() * 15), 2, 1)
  },
  flower: (ctx) => {
    grassBase(ctx, 5)
    for (const [x, y, petal] of [[2, 3, '#ff7a9c'], [10, 8, '#fff2a0'], [4, 11, '#ffffff']] as const) {
      rect(ctx, petal, x, y + 1, 4, 2)
      rect(ctx, petal, x + 1, y, 2, 4)
      rect(ctx, '#e8a030', x + 1, y + 1, 2, 2)
      rect(ctx, '#3f8a3a', x + 1, y + 4, 2, 1)
    }
  },
  water: (ctx) => {
    rect(ctx, '#4aa8e0', 0, 0, TILE, TILE)
    for (const [x, y] of [[2, 4], [9, 11]] as const) {
      rect(ctx, '#a8e4ff', x, y, 4, 1)
      rect(ctx, '#7acdf4', x + 2, y + 1, 4, 1)
    }
  },
  water2: (ctx) => {
    rect(ctx, '#4aa8e0', 0, 0, TILE, TILE)
    for (const [x, y] of [[4, 5], [7, 12]] as const) {
      rect(ctx, '#a8e4ff', x, y, 4, 1)
      rect(ctx, '#7acdf4', x + 2, y + 1, 4, 1)
    }
  },
  fence: (ctx) => {
    grassBase(ctx, 9)
    rect(ctx, 'rgba(20,50,20,0.3)', 0, 13, 16, 2)
    for (const y of [5, 9]) rect(ctx, '#c89058', 0, y, 16, 2)
    for (const x of [1, 10]) {
      rect(ctx, '#5a3a28', x, 2, 5, 12)
      rect(ctx, '#e0a868', x + 1, 3, 3, 10)
      rect(ctx, '#f4c888', x + 1, 3, 1, 10)
    }
  },
  sign: (ctx) => {
    grassBase(ctx, 11)
    rect(ctx, '#5a3a28', 7, 9, 2, 6)
    rect(ctx, '#5a3a28', 1, 2, 14, 9)
    rect(ctx, '#e8b470', 2, 3, 12, 7)
    for (const y of [5, 7]) rect(ctx, '#7a5030', 4, y, 8, 1)
  },
  tall: (ctx) => {
    grassBase(ctx, 13)
    rect(ctx, 'rgba(30,100,40,0.28)', 0, 0, TILE, TILE)
  },
}

/** A tuft drawn over the player's feet so walking through tall grass looks buried. */
function tuft(ctx: CanvasRenderingContext2D) {
  const blade = (x: number, base: number, height: number, lean: number, color: string) => {
    for (let i = 0; i < height; i++) {
      const width = i > height * 0.6 ? 1 : i > height * 0.25 ? 2 : 3
      rect(ctx, color, x + Math.round((lean * i * i) / (height * height)), base - i, width, 1)
    }
  }
  for (const [x, base] of [[3, 15], [10, 13]] as const) {
    blade(x - 3, base, 7, -2, '#2f7a3a')
    blade(x + 3, base, 8, 2, '#2f7a3a')
    blade(x - 1, base, 10, -1, '#469c44')
    blade(x + 1, base, 11, 1, '#5cb850')
    blade(x, base, 8, 0, '#8ad262')
  }
}

function tree(ctx: CanvasRenderingContext2D) {
  blob(ctx, 'rgba(20,50,20,0.35)', 16, 36, 14, 4)
  rect(ctx, INK, 12, 26, 8, 12)
  rect(ctx, '#8a5a38', 13, 26, 6, 11)
  rect(ctx, '#b07c4c', 13, 26, 2, 11)
  blob(ctx, INK, 16, 17, 16, 16)
  blob(ctx, '#2f7f42', 16, 17, 15, 15)
  blob(ctx, '#45a24c', 14, 14, 12, 11)
  blob(ctx, '#66c25a', 12, 10, 7, 6)
  const rng = createRng(21)
  for (let i = 0; i < 24; i++) rect(ctx, rng() < 0.5 ? '#2f7f42' : '#8ad262', 5 + Math.floor(rng() * 21), 5 + Math.floor(rng() * 22), 2, 1)
}

export interface HouseStyle {
  roof: string
  roofLight: string
  wall: string
  emblem: 'cross' | 'bag' | 'tower' | 'none'
}

/** A building `w`×`h` tiles with a gabled roof, windows, a door and a drop shadow. */
function house(ctx: CanvasRenderingContext2D, w: number, h: number, style: HouseStyle) {
  const width = w * TILE
  const height = h * TILE
  const eaves = Math.round(height * 0.52)
  rect(ctx, 'rgba(20,40,30,0.3)', 4, height - 4, width - 4, 6)
  rect(ctx, INK, 2, eaves - 2, width - 4, height - eaves)
  rect(ctx, style.wall, 3, eaves - 1, width - 6, height - eaves - 2)
  rect(ctx, 'rgba(0,0,0,0.18)', 3, eaves + 3, width - 6, 3)
  rect(ctx, 'rgba(0,0,0,0.14)', 3, height - 7, width - 6, 4)
  for (let y = 0; y < eaves + 3; y++) {
    const inset = Math.max(0, Math.round((10 - y) * 0.9))
    rect(ctx, INK, inset, y, width - inset * 2, 1)
    if (y > 0 && y < eaves + 2) rect(ctx, y % 5 < 1 ? 'rgba(0,0,0,0.25)' : style.roof, inset + 1, y, width - inset * 2 - 2, 1)
    if (y % 5 === 1) rect(ctx, style.roofLight, inset + 2, y, width - inset * 2 - 4, 1)
  }
  const door = Math.round(width / 2) - 7
  rect(ctx, INK, door, height - 18, 14, 16)
  rect(ctx, '#8a5236', door + 1, height - 17, 12, 15)
  rect(ctx, '#ac7048', door + 2, height - 16, 4, 14)
  rect(ctx, '#f5c542', door + 9, height - 10, 2, 2)
  for (const x of [8, width - 20]) {
    rect(ctx, INK, x, eaves + 6, 12, 11)
    rect(ctx, '#8fdcff', x + 1, eaves + 7, 10, 9)
    rect(ctx, '#ffffff', x + 2, eaves + 8, 3, 3)
    rect(ctx, INK, x + 5, eaves + 7, 1, 9)
    rect(ctx, '#c89058', x - 1, eaves + 17, 14, 2)
  }
  const cx = Math.round(width / 2)
  const cy = Math.round(eaves / 2) + 2
  if (style.emblem === 'none') return
  blob(ctx, INK, cx, cy, 10, 10)
  blob(ctx, '#fff6e0', cx, cy, 9, 9)
  if (style.emblem === 'cross') {
    rect(ctx, '#e8455a', cx - 2, cy - 6, 4, 12)
    rect(ctx, '#e8455a', cx - 6, cy - 2, 12, 4)
  } else if (style.emblem === 'bag') {
    rect(ctx, '#3a7a50', cx - 5, cy - 2, 10, 8)
    rect(ctx, '#3a7a50', cx - 3, cy - 6, 6, 2)
    rect(ctx, '#3a7a50', cx - 3, cy - 5, 1, 4)
    rect(ctx, '#3a7a50', cx + 2, cy - 5, 1, 4)
    rect(ctx, '#f5c542', cx - 1, cy + 1, 2, 2)
  } else {
    for (const [x, y] of [[-5, -5], [1, -5], [-5, 1]] as const) {
      rect(ctx, '#38304a', cx + x, cy + y, 5, 5)
      rect(ctx, '#fff6e0', cx + x + 2, cy + y + 2, 1, 1)
    }
    rect(ctx, '#38304a', cx + 2, cy + 2, 2, 2)
    rect(ctx, '#38304a', cx + 4, cy + 4, 2, 2)
  }
}

export function makeTiles(scene: Phaser.Scene) {
  for (const [name, painter] of Object.entries(PAINTERS)) canvasTexture(scene, `tile:${name}`, TILE, TILE, painter)
  canvasTexture(scene, 'tuft', TILE, TILE, tuft)
  canvasTexture(scene, 'tree', 32, 42, tree)
}

export function houseTexture(scene: Phaser.Scene, key: string, w: number, h: number, style: HouseStyle) {
  return canvasTexture(scene, `house:${key}`, w * TILE, h * TILE + 3, (ctx) => house(ctx, w, h, style))
}
