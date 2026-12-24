import type Phaser from 'phaser'
import { createRng } from '@qrm/shared'
import { isPassageOpen, type Building, type MapDef, type Mechanisms } from './map.ts'
import { blob, canvasTexture, rect, stamp } from './pixel.ts'
import { ARCADE_PAINTERS, MOUNTAIN_PAINTERS, knotSprite, screenBlock, sparkSprite, switchSprite, towerDoor } from './tiles-north.ts'

/** Map tiles are 16 art pixels, shown at twice that size. */
export const TILE = 16

const INK = '#22303a'

function grassBase(ctx: CanvasRenderingContext2D, seed: number) {
  rect(ctx, '#78c254', 0, 0, TILE, TILE)
  const rng = createRng(seed)
  for (let i = 0; i < 10; i++) rect(ctx, rng() < 0.5 ? '#8ad262' : '#68b048', Math.floor(rng() * 15), Math.floor(rng() * 15), 1, 2)
}

const TOWN_PAINTERS: Record<string, (ctx: CanvasRenderingContext2D) => void> = {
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

function marketStone(ctx: CanvasRenderingContext2D, seed: number) {
  rect(ctx, '#382a44', 0, 0, TILE, TILE)
  const rng = createRng(seed)
  for (let y = 0; y < 16; y += 8) {
    rect(ctx, '#2a1e34', 0, y + 7, 16, 1)
    const offset = y === 0 ? 0 : 8
    rect(ctx, '#2a1e34', offset, y, 1, 8)
    rect(ctx, rng() < 0.5 ? '#463554' : '#3f2f4d', offset + 2, y + 1, 5, 5)
  }
}

const MARKET_PAINTERS: Record<string, (ctx: CanvasRenderingContext2D) => void> = {
  floor: (ctx) => marketStone(ctx, 31),
  floor2: (ctx) => marketStone(ctx, 37),
  path: (ctx) => {
    rect(ctx, '#68506a', 0, 0, TILE, TILE)
    rect(ctx, '#543e58', 0, 7, 16, 1)
    rect(ctx, '#543e58', 0, 15, 16, 1)
    rect(ctx, '#543e58', 7, 0, 1, 8)
    rect(ctx, '#543e58', 15, 8, 1, 8)
    rect(ctx, '#7c627e', 1, 1, 5, 2)
    rect(ctx, '#7c627e', 9, 9, 5, 2)
  },
  wall: (ctx) => {
    rect(ctx, '#201528', 0, 0, TILE, TILE)
    for (let y = 1; y < 15; y += 5) {
      rect(ctx, '#3a243e', 1, y, 6, 4)
      rect(ctx, '#462c4a', 8, y, 7, 4)
    }
    rect(ctx, '#56365a', 1, 1, 14, 1)
  },
  fence: (ctx) => {
    marketStone(ctx, 41)
    rect(ctx, '#1b1428', 2, 2, 12, 12)
    rect(ctx, '#c86838', 3, 3, 10, 10)
    rect(ctx, '#f29a4a', 4, 4, 8, 2)
    rect(ctx, '#8c4224', 3, 7, 10, 2)
    rect(ctx, '#f2c868', 6, 4, 4, 8)
  },
  sign: (ctx) => {
    marketStone(ctx, 43)
    rect(ctx, '#1b1428', 7, 10, 2, 5)
    rect(ctx, '#1b1428', 1, 2, 14, 9)
    rect(ctx, '#f5c542', 2, 3, 12, 7)
    rect(ctx, '#b83848', 3, 4, 10, 5)
    rect(ctx, '#fff2c0', 4, 6, 8, 1)
  },
  // A stack of bamboo steamers: round lid and woven bands, so it cannot be read as a chest.
  encounter: (ctx) => {
    marketStone(ctx, 47)
    rect(ctx, 'rgba(255,200,140,0.22)', 0, 0, TILE, TILE)
    for (const top of [10, 6]) {
      blob(ctx, '#3a2418', 8, top + 3, 7, 3)
      rect(ctx, '#3a2418', 1, top, 14, 3)
      rect(ctx, '#c8954e', 2, top, 12, 3)
      rect(ctx, '#e8c080', 2, top + 1, 12, 1)
      for (const x of [3, 6, 9, 12]) rect(ctx, '#8c6030', x, top, 1, 3)
      blob(ctx, '#c8954e', 8, top + 2, 6, 2)
    }
    blob(ctx, '#3a2418', 8, 6, 7, 4)
    blob(ctx, '#e8c080', 8, 6, 6, 3)
    blob(ctx, '#f8dca0', 8, 5, 4, 2)
    for (const [x, y] of [[5, 5], [9, 4], [7, 7], [11, 6]] as const) rect(ctx, '#b88848', x, y, 2, 1)
  },
  shutterClosed: (ctx) => {
    rect(ctx, '#1c1828', 0, 0, TILE, TILE)
    for (let y = 1; y < 15; y += 3) {
      rect(ctx, '#68647a', 1, y, 14, 2)
      rect(ctx, '#8c88a0', 1, y, 14, 1)
    }
    rect(ctx, '#e84858', 5, 6, 6, 4)
    rect(ctx, '#ffd850', 7, 7, 2, 2)
  },
  secret: (ctx) => {
    marketStone(ctx, 53)
    // Cozy steaming alley pot & lucky cat silhouette.
    blob(ctx, '#1b1428', 8, 11, 6, 4)
    blob(ctx, '#c84848', 8, 10, 5, 3)
    rect(ctx, '#ffd868', 5, 8, 6, 2)
    rect(ctx, '#ffffff', 6, 4, 2, 3)
    rect(ctx, '#ffffff', 9, 3, 2, 4)
  },
}

function harborQuay(ctx: CanvasRenderingContext2D, seed: number) {
  rect(ctx, '#9aa4b2', 0, 0, TILE, TILE)
  const rng = createRng(seed)
  rect(ctx, '#7e8898', 0, 15, 16, 1)
  rect(ctx, '#7e8898', 15, 0, 1, 16)
  for (let i = 0; i < 6; i++) {
    rect(ctx, rng() < 0.5 ? '#aeb8c6' : '#8994a4', Math.floor(rng() * 13), Math.floor(rng() * 13), 2, 2)
  }
}

const HARBOR_PAINTERS: Record<string, (ctx: CanvasRenderingContext2D) => void> = {
  quay: (ctx) => harborQuay(ctx, 61),
  quay2: (ctx) => harborQuay(ctx, 67),
  plank: (ctx) => {
    rect(ctx, '#b88e60', 0, 0, TILE, TILE)
    for (let y = 0; y < 16; y += 4) {
      rect(ctx, '#8c6640', 0, y + 3, 16, 1)
      rect(ctx, '#cca474', 1, y, 14, 1)
    }
    rect(ctx, '#5a4028', 2, 1, 1, 1)
    rect(ctx, '#5a4028', 13, 9, 1, 1)
  },
  sea: (ctx) => {
    rect(ctx, '#286ea8', 0, 0, TILE, TILE)
    rect(ctx, '#72c2f0', 2, 4, 5, 1)
    rect(ctx, '#a8e4ff', 9, 11, 5, 1)
  },
  sea2: (ctx) => {
    rect(ctx, '#286ea8', 0, 0, TILE, TILE)
    rect(ctx, '#a8e4ff', 5, 5, 5, 1)
    rect(ctx, '#72c2f0', 1, 12, 5, 1)
  },
  sandbar: (ctx) => {
    rect(ctx, '#d4c08c', 0, 0, TILE, TILE)
    rect(ctx, '#bca674', 2, 3, 5, 2)
    rect(ctx, '#e8d8a8', 9, 9, 5, 2)
    rect(ctx, '#4890c4', 0, 0, 16, 1)
    rect(ctx, '#4890c4', 0, 15, 16, 1)
  },
  pontoon: (ctx) => {
    rect(ctx, '#387eb8', 0, 0, TILE, TILE)
    rect(ctx, '#5a3a24', 0, 2, 16, 12)
    rect(ctx, '#c89a64', 1, 3, 14, 10)
    for (let x = 4; x < 14; x += 4) rect(ctx, '#8a6038', x, 3, 1, 10)
    rect(ctx, '#f5c542', 2, 4, 2, 2)
    rect(ctx, '#f5c542', 12, 10, 2, 2)
  },
  sign: (ctx) => {
    harborQuay(ctx, 71)
    rect(ctx, '#1b1630', 7, 9, 2, 6)
    rect(ctx, '#1b1630', 1, 2, 14, 9)
    rect(ctx, '#4aa8e0', 2, 3, 12, 7)
    rect(ctx, '#ffffff', 4, 5, 8, 1)
    rect(ctx, '#ffe280', 4, 7, 6, 1)
  },
  seaweed: (ctx) => {
    harborQuay(ctx, 73)
    rect(ctx, 'rgba(30, 130, 110, 0.35)', 0, 0, TILE, TILE)
    blob(ctx, '#266b64', 8, 10, 6, 4)
  },
}

function kelpOverlay(ctx: CanvasRenderingContext2D) {
  for (const [x, base, h] of [[4, 15, 9], [9, 14, 11], [13, 15, 8]] as const) {
    for (let i = 0; i < h; i++) {
      rect(ctx, i % 2 === 0 ? '#248870' : '#46b898', x + (i % 3 === 0 ? -1 : 0), base - i, 2, 1)
    }
  }
  rect(ctx, '#9af0d4', 9, 4, 2, 2)
}

function leverSprite(ctx: CanvasRenderingContext2D, on: boolean) {
  rect(ctx, 'rgba(0,0,0,0.35)', 3, 13, 10, 2)
  rect(ctx, '#1b1630', 3, 9, 10, 5)
  rect(ctx, '#6a7488', 4, 10, 8, 3)
  // Lever stick leans left when off, right when on.
  const tipX = on ? 11 : 3
  rect(ctx, '#1b1630', on ? 8 : 5, 4, 3, 6)
  rect(ctx, '#d8e0ea', on ? 9 : 6, 5, 1, 5)
  blob(ctx, '#1b1630', tipX + 1, 4, 3, 3)
  blob(ctx, on ? '#58e078' : '#f25858', tipX + 1, 4, 2, 2)
}

function gullSprite(ctx: CanvasRenderingContext2D, flap: boolean) {
  rect(ctx, '#ffffff', 4, flap ? 4 : 6, 8, 2)
  rect(ctx, '#ffffff', 1, flap ? 2 : 7, 4, 2)
  rect(ctx, '#ffffff', 11, flap ? 2 : 7, 4, 2)
  rect(ctx, '#f5c542', 7, flap ? 6 : 8, 2, 1)
}

function containerArt(ctx: CanvasRenderingContext2D, w: number, h: number, body: string, shade: string, light: string) {
  const width = w * TILE
  const height = h * TILE
  rect(ctx, 'rgba(10,20,36,0.38)', 3, height - 3, width - 3, 5)
  rect(ctx, INK, 1, 2, width - 2, height - 4)
  rect(ctx, body, 2, 3, width - 4, height - 6)
  rect(ctx, light, 2, 3, width - 4, 4)
  for (let x = 6; x < width - 6; x += 6) rect(ctx, shade, x, 7, 2, height - 11)
  rect(ctx, shade, 2, height - 6, width - 4, 3)
}

function lighthouseArt(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const width = w * TILE
  const height = h * TILE
  const cx = Math.round(width / 2)
  rect(ctx, 'rgba(10,20,36,0.35)', 6, height - 4, width - 12, 6)
  // Striped tower body.
  for (let y = 18; y < height - 2; y++) {
    const t = (y - 18) / (height - 20)
    const half = Math.round(9 + t * 8)
    const stripe = Math.floor((y - 18) / 10) % 2 === 0 ? '#f4f0e8' : '#d9485b'
    rect(ctx, INK, cx - half - 1, y, half * 2 + 2, 1)
    rect(ctx, stripe, cx - half, y, half * 2, 1)
    rect(ctx, 'rgba(0,0,0,0.16)', cx + Math.round(half * 0.4), y, Math.round(half * 0.6), 1)
  }
  // Lantern room & cap.
  rect(ctx, INK, cx - 10, 7, 20, 12)
  rect(ctx, '#ffe878', cx - 8, 9, 16, 8)
  rect(ctx, '#ffffff', cx - 5, 10, 10, 6)
  rect(ctx, INK, cx - 12, 4, 24, 4)
  rect(ctx, '#d9485b', cx - 10, 5, 20, 2)
  rect(ctx, INK, cx - 2, 1, 4, 4)
  // Door.
  rect(ctx, INK, cx - 5, height - 14, 10, 12)
  rect(ctx, '#5a3a28', cx - 4, height - 13, 8, 11)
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

/** Rising steam wisps over night market crates so wild encounter spots read clearly at a glance. */
function steamOverlay(ctx: CanvasRenderingContext2D) {
  // Two curling wisps; flat puffs looked like part of the lid.
  for (const [x, top] of [[4, 0], [10, 1]] as const) {
    for (let i = 0; i < 7; i++) rect(ctx, 'rgba(255,255,255,0.92)', x + ([0, 1, 2, 1][i % 4] as number), top + i, 2, 1)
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

function barrierSprite(ctx: CanvasRenderingContext2D) {
  rect(ctx, 'rgba(0,0,0,0.35)', 1, 13, 14, 2)
  rect(ctx, '#1b1630', 1, 3, 14, 10)
  rect(ctx, '#f5c542', 2, 4, 12, 6)
  for (let x = 2; x < 14; x += 4) rect(ctx, '#d9485b', x, 4, 2, 6)
  rect(ctx, '#7a5840', 3, 10, 2, 4)
  rect(ctx, '#7a5840', 11, 10, 2, 4)
}

// Each puzzle sign has its own picture so the order never depends on telling colours apart:
// meat skewer, candied fruit, marble, tea cup.
const NEON_ICONS: ReadonlyArray<readonly string[]> = [
  ['.........s', '......aas.', '.....aaaa.', '......aa..', '....s.....', '..aas.....', '.aaaa.....', '..aa......', '.s........', 's.........'],
  ['....ss....', '...aaaa...', '...awaa...', '....aa....', '...aaaa...', '...awaa...', '....aa....', '...aaaa...', '....aa....', '....ss....'],
  ['...aaaa...', '..awwaaa..', '.awwaaaaa.', '.awaassaa.', '.aaassaaa.', '.aassaaaa.', '..aaaaaa..', '...aaaa...', '..........', 'aa..aa..aa'],
  ['...s..s...', '..s..s....', '...s..s...', 'aaaaaaaa..', 'awwwwwwaaa', 'aaaaaaaa.a', 'aaaaaaaaaa', '.aaaaaa...', '..aaaa....', 'ssssssssss'],
]
const NEON_HEIGHT = 22
const NEON_COLORS = ['#d8301c', '#d82c7c', '#1874c8', '#a86400'] as const

function stallIcon(ctx: CanvasRenderingContext2D, index: number, x: number, y: number, lit: boolean) {
  const colors = lit ? { a: NEON_COLORS[index]!, s: '#5a3418', w: '#ffffff' } : { a: '#6a6484', s: '#4a4464', w: '#8a84a4' }
  stamp(ctx, NEON_ICONS[index]!, colors, x, y)
}

function neonSignSprite(ctx: CanvasRenderingContext2D, index: number, lit: boolean) {
  rect(ctx, 'rgba(0,0,0,0.4)', 3, 20, 10, 2)
  rect(ctx, INK, 6, 14, 4, 7)
  if (lit) rect(ctx, 'rgba(255,240,140,0.55)', 0, 0, 16, 17)
  rect(ctx, INK, 1, 1, 14, 15)
  rect(ctx, lit ? '#ffe660' : '#4a4464', 2, 2, 12, 13)
  rect(ctx, lit ? '#fffbe4' : '#1f1a30', 3, 3, 10, 11)
  stallIcon(ctx, index, 3, 3, lit)
  if (lit) for (const [x, y] of [[0, 0], [14, 0], [0, 15], [14, 15]] as const) rect(ctx, '#ffffff', x, y, 2, 2)
}

export interface HouseStyle {
  roof: string
  roofLight: string
  wall: string
  emblem: 'cross' | 'bag' | 'tower' | 'none'
}

const TOWN_HOUSES: Record<'tower' | 'heal' | 'shop', HouseStyle> = {
  tower: { roof: '#6a4aa8', roofLight: '#8a6ac8', wall: '#d8d0ec', emblem: 'tower' },
  heal: { roof: '#e0506a', roofLight: '#f47a8c', wall: '#fff0e0', emblem: 'cross' },
  shop: { roof: '#3f86c8', roofLight: '#68a8e0', wall: '#fff4d0', emblem: 'bag' },
}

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

interface StallStyle {
  stripeA: string
  stripeB: string
  neon: string
  counter: string
  cross?: boolean
  icon?: number
}

const STALLS: Record<'stallGrill' | 'stallSweets' | 'stallGames' | 'stallTea' | 'marketHeal', StallStyle> = {
  stallGrill: { stripeA: '#d9483b', stripeB: '#fff0d8', neon: '#ff5a4a', counter: '#6b3e28', icon: 0 },
  stallSweets: { stripeA: '#e86898', stripeB: '#fff4f8', neon: '#ff78b8', counter: '#7c4858', icon: 1 },
  stallGames: { stripeA: '#2a86c8', stripeB: '#e8f8ff', neon: '#48d8ff', counter: '#364668', icon: 2 },
  stallTea: { stripeA: '#d49a28', stripeB: '#fff8dc', neon: '#ffd448', counter: '#5a4428', icon: 3 },
  marketHeal: { stripeA: '#e0506a', stripeB: '#ffffff', neon: '#ff7a8c', counter: '#d8ccd8', cross: true },
}

function marketStall(ctx: CanvasRenderingContext2D, w: number, h: number, style: StallStyle) {
  const width = w * TILE
  const height = h * TILE
  rect(ctx, 'rgba(10,6,20,0.45)', 3, height - 3, width - 4, 5)
  // Stall interior shadow & back wall.
  rect(ctx, '#1b1428', 2, 12, width - 4, height - 13)
  rect(ctx, '#34243c', 4, 14, width - 8, height - 24)
  // Warm interior counter glow.
  rect(ctx, '#ffe29c', 6, 18, width - 12, 10)
  rect(ctx, style.counter, 4, height - 16, width - 8, 12)
  rect(ctx, 'rgba(255,255,255,0.2)', 5, height - 15, width - 10, 2)

  // Striped night-market canopy.
  rect(ctx, '#1b1428', 0, 2, width, 18)
  for (let x = 2, i = 0; x < width - 2; x += 8, i++) {
    rect(ctx, i % 2 === 0 ? style.stripeA : style.stripeB, x, 4, Math.min(8, width - 2 - x), 13)
  }
  // Scalloped bottom trim + glowing lanterns.
  rect(ctx, '#1b1428', 0, 17, width, 2)
  for (const lx of [6, width - 12]) {
    rect(ctx, '#1b1428', lx, 18, 6, 7)
    rect(ctx, '#ff6848', lx + 1, 19, 4, 5)
    rect(ctx, '#fff2b0', lx + 2, 20, 2, 3)
  }

  // Top neon signboard.
  const sx = Math.round(width / 2) - 16
  rect(ctx, '#1b1428', sx, 0, 32, 9)
  rect(ctx, style.neon, sx + 1, 1, 30, 7)
  rect(ctx, '#ffffff', sx + 4, 3, 24, 3)
  if (style.icon !== undefined) {
    rect(ctx, INK, Math.round(width / 2) - 7, 18, 14, 13)
    rect(ctx, '#fffbe4', Math.round(width / 2) - 6, 19, 12, 11)
    stallIcon(ctx, style.icon, Math.round(width / 2) - 5, 19, true)
  }
  if (style.cross) {
    const cx = Math.round(width / 2)
    blob(ctx, '#1b1428', cx, 29, 7, 7)
    blob(ctx, '#ffffff', cx, 29, 6, 6)
    rect(ctx, '#e8455a', cx - 1, 25, 2, 8)
    rect(ctx, '#e8455a', cx - 4, 28, 8, 2)
  }
}

export interface MapAssets {
  key(name: string): string
  buildingKey(building: Building): string
  release(): void
}

/**
 * Creates ONLY the textures required by `map` and returns a `release()` callback that removes them
 * when leaving the map, preventing texture accumulation on mobile devices.
 */
export function buildMapAssets(scene: Phaser.Scene, map: MapDef): MapAssets {
  const prefix = `map:${map.id}:`
  const owned: string[] = []
  const reg = (name: string, w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) => {
    const full = prefix + name
    if (!scene.textures.exists(full)) {
      canvasTexture(scene, full, w, h, paint)
      owned.push(full)
    }
    return full
  }

  reg('barrier', TILE, TILE, barrierSprite)

  if (map.theme === 'town') {
    for (const [name, painter] of Object.entries(TOWN_PAINTERS)) reg(`tile:${name}`, TILE, TILE, painter)
    reg('tuft', TILE, TILE, tuft)
    reg('tree', 32, 42, tree)
    reg('towerDoor', 20, 22, towerDoor)
  } else if (map.theme === 'market') {
    for (const [name, painter] of Object.entries(MARKET_PAINTERS)) reg(`tile:${name}`, TILE, TILE, painter)
    reg('steam', TILE, TILE, steamOverlay)
    for (let i = 0; i < 4; i++) {
      reg(`neon:${i}:0`, TILE, NEON_HEIGHT, (ctx) => neonSignSprite(ctx, i, false))
      reg(`neon:${i}:1`, TILE, NEON_HEIGHT, (ctx) => neonSignSprite(ctx, i, true))
    }
  } else if (map.theme === 'arcade') {
    for (const [name, painter] of Object.entries(ARCADE_PAINTERS)) reg(`tile:${name}`, TILE, TILE, painter)
    reg('spark', TILE, TILE, sparkSprite)
    for (let i = 0; i < 3; i++) {
      for (const on of [0, 1]) reg(`switch:${i}:${on}`, TILE, 24, (ctx) => switchSprite(ctx, i, on === 1))
    }
  } else if (map.theme === 'tower') {
    for (const [name, painter] of Object.entries(ARCADE_PAINTERS)) reg(`tile:${name}`, TILE, TILE, painter)
  } else if (map.theme === 'mountain') {
    for (const [name, painter] of Object.entries(MOUNTAIN_PAINTERS)) reg(`tile:${name}`, TILE, TILE, painter)
    reg('tuft', TILE, TILE, tuft)
    for (let i = 0; i < 3; i++) reg(`knot:${i}`, TILE, 23, (ctx) => knotSprite(ctx, i))
  } else if (map.theme === 'harbor') {
    for (const [name, painter] of Object.entries(HARBOR_PAINTERS)) reg(`tile:${name}`, TILE, TILE, painter)
    reg('kelp', TILE, TILE, kelpOverlay)
    reg('lever:0', TILE, TILE, (ctx) => leverSprite(ctx, false))
    reg('lever:1', TILE, TILE, (ctx) => leverSprite(ctx, true))
    reg('gull:0', TILE, 12, (ctx) => gullSprite(ctx, false))
    reg('gull:1', TILE, 12, (ctx) => gullSprite(ctx, true))
  }

  for (const building of map.buildings) {
    const name = `building:${building.id}`
    if (building.style === 'tower' || building.style === 'heal' || building.style === 'shop') {
      const style = TOWN_HOUSES[building.style]
      reg(name, building.w * TILE, building.h * TILE + 3, (ctx) => house(ctx, building.w, building.h, style))
    } else if (building.style === 'harborHeal') {
      const style: HouseStyle = { roof: '#2f72b4', roofLight: '#5a9ee0', wall: '#f4f6fa', emblem: 'cross' }
      reg(name, building.w * TILE, building.h * TILE + 3, (ctx) => house(ctx, building.w, building.h, style))
    } else if (building.style === 'arcadeHeal' || building.style === 'mountainHeal' || building.style === 'teaHouse') {
      const style: HouseStyle =
        building.style === 'arcadeHeal'
          ? { roof: '#5a48b8', roofLight: '#8a78e0', wall: '#e8e4f8', emblem: 'cross' }
          : building.style === 'mountainHeal'
            ? { roof: '#b85848', roofLight: '#e08070', wall: '#f4ecd8', emblem: 'cross' }
            : { roof: '#2f6a48', roofLight: '#58a070', wall: '#e8d8a8', emblem: 'none' }
      reg(name, building.w * TILE, building.h * TILE + 3, (ctx) => house(ctx, building.w, building.h, style))
    } else if (building.style === 'screenWall') {
      reg(name, building.w * TILE, building.h * TILE + 3, (ctx) => screenBlock(ctx, building.w, building.h))
    } else if (building.style === 'containerRed') {
      reg(name, building.w * TILE, building.h * TILE + 3, (ctx) => containerArt(ctx, building.w, building.h, '#d64848', '#9e2e30', '#f07468'))
    } else if (building.style === 'containerBlue') {
      reg(name, building.w * TILE, building.h * TILE + 3, (ctx) => containerArt(ctx, building.w, building.h, '#3474b8', '#224f84', '#60a4e0'))
    } else if (building.style === 'lighthouse') {
      reg(name, building.w * TILE, building.h * TILE + 3, (ctx) => lighthouseArt(ctx, building.w, building.h))
    } else if (
      building.style === 'stallGrill' ||
      building.style === 'stallSweets' ||
      building.style === 'stallGames' ||
      building.style === 'stallTea' ||
      building.style === 'marketHeal'
    ) {
      const style = STALLS[building.style]
      reg(name, building.w * TILE, building.h * TILE + 3, (ctx) => marketStall(ctx, building.w, building.h, style))
    }
  }

  return {
    key: (name: string) => prefix + name,
    buildingKey: (building: Building) => `${prefix}building:${building.id}`,
    release() {
      for (const full of owned.splice(0)) {
        if (scene.textures.exists(full)) scene.textures.remove(full)
      }
      for (const suffix of ['ground', 'ground2']) {
        const full = prefix + suffix
        if (scene.textures.exists(full)) scene.textures.remove(full)
      }
    },
  }
}

export function paintGround(
  scene: Phaser.Scene,
  assets: MapAssets,
  map: MapDef,
  name: 'ground' | 'ground2',
  frame: 0 | 1,
  options: Partial<Mechanisms> = {},
) {
  const full = assets.key(name)
  if (scene.textures.exists(full)) scene.textures.remove(full)
  return canvasTexture(scene, full, map.width * TILE, map.height * TILE, (ctx) => {
    map.grid.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const tile = row[x]!
        const kind = tileKind(map.theme, tile, x, y, frame, options)
        const source = scene.textures.get(assets.key(`tile:${kind}`)).getSourceImage() as HTMLCanvasElement
        ctx.drawImage(source, x * TILE, y * TILE)
        if ((map.theme === 'town' || map.theme === 'harbor') && kind === (map.theme === 'town' ? (frame === 0 ? 'water' : 'water2') : (frame === 0 ? 'sea' : 'sea2'))) {
          ctx.fillStyle = map.theme === 'town' ? '#2f6fa8' : '#1b4f7c'
          const isWater = (nx: number, ny: number) => {
            const other = map.grid[ny]?.[nx]
            if (!other) return true
            if (other === '~') return true
            if (map.theme === 'harbor' && other === 'X' && ((options.harborTide ?? 0) & 1) === 0) return true
            if (map.theme === 'harbor' && other === 'Y' && ((options.harborTide ?? 0) & 2) === 0) return true
            return false
          }
          if (!isWater(x, y - 1)) ctx.fillRect(x * TILE, y * TILE, TILE, 3)
          if (!isWater(x - 1, y)) ctx.fillRect(x * TILE, y * TILE, 2, TILE)
          if (!isWater(x + 1, y)) ctx.fillRect(x * TILE + TILE - 2, y * TILE, 2, TILE)
          if (!isWater(x, y + 1)) ctx.fillRect(x * TILE, y * TILE + TILE - 2, TILE, 2)
        }
      }
    })
  })
}

function tileKind(
  theme: MapDef['theme'],
  tile: string,
  x: number,
  y: number,
  frame: 0 | 1,
  options: Partial<Mechanisms>,
): string {
  if (theme === 'town') {
    if (tile === '=') return 'path'
    if (tile === ',') return 'flower'
    if (tile === '~') return frame === 0 ? 'water' : 'water2'
    if (tile === '#') return 'fence'
    if (tile === 'S') return 'sign'
    if (tile === '"') return 'tall'
    return (x * 7 + y * 3) % 5 ? 'grass' : 'grass2'
  }
  if (theme === 'harbor') {
    const sea = frame === 0 ? 'sea' : 'sea2'
    if (tile === '~') return sea
    if (tile === '=') return 'plank'
    if (tile === 'S') return 'sign'
    if (tile === '"') return 'seaweed'
    if (tile === 'X') return ((options.harborTide ?? 0) & 1) === 1 ? 'sandbar' : sea
    if (tile === 'Y') return ((options.harborTide ?? 0) & 2) === 2 ? 'pontoon' : sea
    return (x * 5 + y * 7) % 4 ? 'quay' : 'quay2'
  }
  if (theme === 'arcade' || theme === 'tower') {
    if (tile === '=') return 'path'
    if (tile === 'W') return 'wall'
    if (tile === 'V') return frame === 0 ? 'screen' : 'screen2'
    if (tile === 'm') return 'cabinet'
    if (tile === 'S') return 'sign'
    if (tile === '"') return 'encounter'
    if (tile === 'K') return 'secret'
    if (tile === 'R') return 'reset'
    if (tile === 'M') return 'breaker'
    const circuit = 'ijk'.indexOf(tile)
    if (circuit >= 0) return `shutter${circuit}:${isPassageOpen(tile, options) ? 1 : 0}`
    return (x * 5 + y * 3) % 4 ? 'floor' : 'floor2'
  }
  if (theme === 'mountain') {
    if (tile === '=') return 'path'
    if (tile === 'W' || tile === '#') return 'bamboo'
    if (tile === '~') return frame === 0 ? 'fall' : 'fall2'
    if (tile === 'e') return 'tea'
    if (tile === 'S') return 'sign'
    if (tile === '"') return 'encounter'
    if (tile === 'K') return 'secret'
    const arrangement = 'xyz'.indexOf(tile)
    if (arrangement >= 0) return `vine${arrangement}:${isPassageOpen(tile, options) ? 1 : 0}`
    return (x * 7 + y * 3) % 5 ? 'floor' : 'floor2'
  }
  // market
  if (tile === '=') return 'path'
  if (tile === 'W') return 'wall'
  if (tile === '#') return 'fence'
  if (tile === 'S') return 'sign'
  if (tile === '"') return 'encounter'
  if (tile === 'K') return 'secret'
  if (tile === 'G') return options.marketPuzzle ? 'path' : 'shutterClosed'
  return (x * 5 + y * 3) % 4 ? 'floor' : 'floor2'
}
