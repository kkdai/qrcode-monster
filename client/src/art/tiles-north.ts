/** Painters for Electric Arcade and Back Mountain. Sizes are in art pixels, 16 to a tile. */
import { createRng } from '@qrm/shared'
import { SWITCH_CIRCUITS } from './map.ts'
import { blob, rect, stamp } from './pixel.ts'

type Painter = (ctx: CanvasRenderingContext2D) => void

const INK = '#1b1630'

function arcadeFloor(ctx: CanvasRenderingContext2D, seed: number) {
  rect(ctx, '#3a4258', 0, 0, 16, 16)
  rect(ctx, '#2e3448', 0, 15, 16, 1)
  rect(ctx, '#2e3448', 15, 0, 1, 16)
  const rng = createRng(seed)
  for (let i = 0; i < 4; i++) rect(ctx, rng() < 0.5 ? '#465070' : '#333a50', Math.floor(rng() * 13), Math.floor(rng() * 13), 2, 2)
}

function screenWall(ctx: CanvasRenderingContext2D, frame: 0 | 1) {
  rect(ctx, '#181c2c', 0, 0, 16, 16)
  rect(ctx, '#5a6484', 0, 0, 16, 1)
  for (const [x, y, color] of [[1, 2, '#48d8ff'], [9, 2, '#ff78b8'], [1, 9, '#80f0a0'], [9, 9, '#ffd448']] as const) {
    rect(ctx, color, x, y, 6, 5)
    rect(ctx, 'rgba(255,255,255,0.7)', x, y + (frame === 0 ? 1 : 3), 6, 1)
  }
}

// Three shapes, so circuits never depend on telling colours apart.
const SYMBOLS: ReadonlyArray<readonly string[]> = [
  ['..a..', '..a..', '.aaa.', '.aaa.', 'aaaaa'],
  ['.aaa.', 'a...a', 'a...a', 'a...a', '.aaa.'],
  ['aaaaa', 'aaaaa', 'aaaaa', 'aaaaa', 'aaaaa'],
]
const symbol = (ctx: CanvasRenderingContext2D, circuit: number, x: number, y: number, color: string) => stamp(ctx, SYMBOLS[circuit]!, { a: color }, x, y)

function shutter(ctx: CanvasRenderingContext2D, circuit: number, open: boolean) {
  arcadeFloor(ctx, 5)
  rect(ctx, INK, 0, 0, 2, 16)
  rect(ctx, INK, 14, 0, 2, 16)
  if (open) {
    rect(ctx, '#80f0a0', 0, 2, 2, 2)
    rect(ctx, '#80f0a0', 14, 2, 2, 2)
    symbol(ctx, circuit, 6, 6, 'rgba(255,255,255,0.45)')
    return
  }
  for (let x = 2; x < 14; x += 3) rect(ctx, '#8c94b0', x, 0, 2, 16)
  rect(ctx, INK, 3, 3, 10, 10)
  rect(ctx, '#fff4d0', 4, 4, 8, 8)
  symbol(ctx, circuit, 5, 5, INK)
}

/** A wall switch showing the shapes of the circuits it flips, its number as pips, and the lever. */
export function switchSprite(ctx: CanvasRenderingContext2D, index: number, on: boolean) {
  const circuits = [0, 1, 2].filter((circuit) => SWITCH_CIRCUITS[index]! & (1 << circuit))
  rect(ctx, INK, 2, 0, 12, 16)
  rect(ctx, '#fff4d0', 3, 1, 10, 14)
  circuits.forEach((circuit, row) => symbol(ctx, circuit, 6, circuits.length === 1 ? 6 : 2 + row * 7, INK))
  rect(ctx, INK, 3, 16, 10, 8)
  rect(ctx, '#8c94b0', 4, 17, 8, 6)
  rect(ctx, on ? '#80f0a0' : '#4a5270', 7, on ? 17 : 20, 2, 3)
  rect(ctx, on ? '#ffffff' : '#c8cce0', 5, on ? 17 : 21, 6, 2)
  for (let i = 0; i <= index; i++) rect(ctx, '#ffd448', 1, 2 + i * 3, 1, 2)
}

function panelBox(ctx: CanvasRenderingContext2D, body: string) {
  arcadeFloor(ctx, 9)
  rect(ctx, INK, 2, 2, 12, 13)
  rect(ctx, body, 3, 3, 10, 11)
}

export const ARCADE_PAINTERS: Record<string, Painter> = {
  floor: (ctx) => arcadeFloor(ctx, 1),
  floor2: (ctx) => arcadeFloor(ctx, 3),
  path: (ctx) => {
    arcadeFloor(ctx, 7)
    rect(ctx, '#5a6484', 0, 2, 16, 12)
    rect(ctx, '#ffd448', 2, 7, 5, 2)
    rect(ctx, '#ffd448', 11, 7, 3, 2)
  },
  wall: (ctx) => {
    rect(ctx, '#20243a', 0, 0, 16, 16)
    rect(ctx, '#343a58', 1, 1, 6, 14)
    rect(ctx, '#343a58', 9, 1, 6, 14)
    rect(ctx, INK, 0, 10, 16, 2)
    rect(ctx, '#c84858', 0, 11, 16, 1)
    rect(ctx, '#48d8ff', 3, 3, 2, 2)
  },
  screen: (ctx) => screenWall(ctx, 0),
  screen2: (ctx) => screenWall(ctx, 1),
  cabinet: (ctx) => {
    arcadeFloor(ctx, 11)
    rect(ctx, INK, 2, 0, 12, 16)
    rect(ctx, '#7a4ab8', 3, 1, 10, 14)
    rect(ctx, '#80f0ff', 4, 3, 8, 5)
    rect(ctx, '#181c2c', 5, 4, 3, 2)
    rect(ctx, '#ffd448', 4, 10, 8, 2)
    rect(ctx, '#ff5a4a', 5, 9, 2, 2)
  },
  sign: (ctx) => {
    arcadeFloor(ctx, 13)
    rect(ctx, INK, 7, 9, 2, 6)
    rect(ctx, INK, 1, 2, 14, 9)
    rect(ctx, '#48d8ff', 2, 3, 12, 7)
    rect(ctx, '#fffbe4', 4, 5, 8, 1)
    rect(ctx, '#fffbe4', 4, 7, 6, 1)
  },
  // Loose cables lying flat on the floor: clearly underfoot, nothing to press.
  encounter: (ctx) => {
    arcadeFloor(ctx, 17)
    rect(ctx, 'rgba(255,228,90,0.16)', 0, 0, 16, 16)
    const strand = (color: string, points: ReadonlyArray<readonly [number, number]>) => {
      for (const [x, y] of points) rect(ctx, color, x, y, 2, 2)
    }
    strand(INK, [[0, 3], [2, 4], [4, 5], [6, 5], [8, 4], [10, 3], [12, 4], [14, 6], [13, 8], [11, 9], [9, 11], [7, 12], [5, 12], [3, 11], [1, 9]])
    strand('#c84858', [[1, 13], [3, 14], [5, 9], [6, 7], [8, 8], [10, 7], [12, 13], [14, 12]])
    strand('#ffe45a', [[0, 4], [15, 6]])
  },
  secret: (ctx) => {
    panelBox(ctx, '#d85878')
    rect(ctx, '#80f0ff', 4, 4, 8, 5)
    rect(ctx, '#fffbe4', 6, 11, 4, 2)
  },
  reset: (ctx) => {
    panelBox(ctx, '#fff4d0')
    for (const [x, y, w, h] of [[5, 5, 6, 2], [5, 5, 2, 7], [5, 10, 6, 2], [9, 8, 2, 4]] as const) rect(ctx, INK, x, y, w, h)
    rect(ctx, INK, 8, 8, 4, 1)
  },
  breaker: (ctx) => {
    panelBox(ctx, '#ffd448')
    for (const [x, y, w] of [[8, 4, 3], [7, 6, 3], [6, 8, 5], [7, 10, 3], [6, 12, 2]] as const) rect(ctx, INK, x, y, w, 2)
  },
  ...Object.fromEntries(
    [0, 1, 2].flatMap((circuit) => [
      [`shutter${circuit}:0`, (ctx: CanvasRenderingContext2D) => shutter(ctx, circuit, false)],
      [`shutter${circuit}:1`, (ctx: CanvasRenderingContext2D) => shutter(ctx, circuit, true)],
    ]),
  ),
}

export function sparkSprite(ctx: CanvasRenderingContext2D) {
  for (const [x, y] of [[4, 5], [11, 9]] as const) {
    rect(ctx, '#ffe45a', x, y - 3, 1, 7)
    rect(ctx, '#ffe45a', x - 3, y, 7, 1)
    rect(ctx, '#ffffff', x - 1, y - 1, 3, 3)
  }
}

function hill(ctx: CanvasRenderingContext2D, seed: number) {
  rect(ctx, '#5a8a4a', 0, 0, 16, 16)
  const rng = createRng(seed)
  for (let i = 0; i < 9; i++) rect(ctx, rng() < 0.5 ? '#6a9c56' : '#4c7a40', Math.floor(rng() * 15), Math.floor(rng() * 15), 1, 2)
}

function trail(ctx: CanvasRenderingContext2D) {
  rect(ctx, '#c0a074', 0, 0, 16, 16)
  for (const [x, y] of [[2, 3], [9, 2], [5, 9], [12, 11], [3, 13]] as const) rect(ctx, '#a0825a', x, y, 3, 2)
}

function waterfall(ctx: CanvasRenderingContext2D, frame: 0 | 1) {
  rect(ctx, '#4898c8', 0, 0, 16, 16)
  for (const [x, y] of [[1, 0], [5, 6], [9, 2], [13, 9]] as const) {
    rect(ctx, '#c8ecff', x, (y + frame * 5) % 16, 2, 6)
    rect(ctx, '#ffffff', x, (y + frame * 5 + 5) % 16, 2, 2)
  }
}

// Uneven spots: a level pair with dark rims reads as a pair of eyes.
const SPOTS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [[7, 7]],
  [[4, 4], [10, 10]],
  [[3, 10], [7, 3], [11, 9]],
]
const spots = (ctx: CanvasRenderingContext2D, arrangement: number) => {
  for (const [x, y] of SPOTS[arrangement]!) rect(ctx, '#ffffff', x, y, 3, 3)
}

function vineClosed(ctx: CanvasRenderingContext2D, arrangement: number) {
  trail(ctx)
  blob(ctx, '#1e4a2c', 8, 8, 8, 7)
  for (const [x, y] of [[3, 4], [11, 3], [4, 11], [12, 11], [8, 7]] as const) {
    blob(ctx, '#3a8a44', x, y, 3, 2)
    rect(ctx, '#78c060', x - 1, y - 1, 2, 1)
  }
  // The number of spots names the arrangement that moves this vine out of the way.
  spots(ctx, arrangement)
}

export function knotSprite(ctx: CanvasRenderingContext2D, arrangement: number) {
  rect(ctx, 'rgba(0,0,0,0.3)', 3, 21, 10, 2)
  rect(ctx, INK, 5, 9, 6, 13)
  rect(ctx, '#8a6038', 6, 10, 4, 11)
  blob(ctx, INK, 8, 7, 8, 7)
  blob(ctx, '#48a050', 8, 7, 7, 6)
  blob(ctx, '#78c060', 6, 5, 3, 2)
  spots(ctx, arrangement)
}

export const MOUNTAIN_PAINTERS: Record<string, Painter> = {
  floor: (ctx) => hill(ctx, 21),
  floor2: (ctx) => hill(ctx, 23),
  path: trail,
  bamboo: (ctx) => {
    hill(ctx, 25)
    for (const x of [1, 6, 11]) {
      rect(ctx, '#1e3a24', x, 0, 4, 16)
      rect(ctx, '#88b858', x + 1, 0, 2, 16)
      for (const y of [3, 10]) rect(ctx, '#1e3a24', x, y + (x % 3), 4, 1)
    }
  },
  fall: (ctx) => waterfall(ctx, 0),
  fall2: (ctx) => waterfall(ctx, 1),
  tea: (ctx) => {
    hill(ctx, 27)
    blob(ctx, '#1e4a2c', 8, 9, 8, 6)
    blob(ctx, '#2f7a48', 8, 8, 7, 5)
    for (const [x, y] of [[4, 6], [9, 5], [7, 9], [12, 8]] as const) rect(ctx, '#a8d870', x, y, 2, 1)
  },
  sign: (ctx) => {
    hill(ctx, 29)
    rect(ctx, INK, 7, 9, 2, 6)
    rect(ctx, INK, 1, 2, 14, 9)
    rect(ctx, '#c89a64', 2, 3, 12, 7)
    rect(ctx, '#5a3a24', 4, 5, 8, 1)
    rect(ctx, '#5a3a24', 4, 7, 6, 1)
  },
  encounter: (ctx) => {
    hill(ctx, 31)
    rect(ctx, 'rgba(20,60,30,0.45)', 0, 0, 16, 16)
    for (const [x, y] of [[3, 14], [11, 13]] as const) {
      for (let i = 0; i < 9; i++) {
        rect(ctx, '#2a6a34', x + Math.round(i / 3), y - i, 1, 2)
        if (i % 2 === 0) rect(ctx, '#a0d860', x - 2 + Math.round(i / 3), y - i, 6 - Math.round(i / 2), 1)
      }
    }
  },
  secret: (ctx) => {
    hill(ctx, 33)
    rect(ctx, INK, 3, 5, 10, 10)
    rect(ctx, '#a8a8b0', 4, 6, 8, 8)
    rect(ctx, INK, 6, 9, 4, 5)
    rect(ctx, INK, 1, 2, 14, 4)
    rect(ctx, '#b85848', 2, 3, 12, 2)
  },
  ...Object.fromEntries(
    [0, 1, 2].flatMap((arrangement) => [
      [`vine${arrangement}:0`, (ctx: CanvasRenderingContext2D) => vineClosed(ctx, arrangement)],
      [
        `vine${arrangement}:1`,
        (ctx: CanvasRenderingContext2D) => {
          trail(ctx)
          for (const x of [0, 13]) blob(ctx, '#2f7a48', x + 1, 8, 3, 6)
        },
      ],
    ]),
  ),
}

/** The door the four marks open in front of the old tower. */
export function towerDoor(ctx: CanvasRenderingContext2D) {
  rect(ctx, INK, 0, 0, 20, 22)
  rect(ctx, '#ffe45a', 1, 1, 18, 21)
  rect(ctx, '#2a1844', 3, 3, 14, 19)
  for (const [x, y, color] of [[4, 5, '#f2734a'], [11, 5, '#3f8fe0'], [4, 13, '#f5c542'], [11, 13, '#4aa85a']] as const) {
    rect(ctx, color, x, y, 5, 5)
    rect(ctx, '#ffffff', x + 2, y + 2, 1, 1)
  }
}

/** The arcade's shopfront made of screens, `w`×`h` tiles. */
export function screenBlock(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const width = w * 16
  const height = h * 16
  rect(ctx, 'rgba(10,6,20,0.4)', 3, height - 3, width - 3, 5)
  rect(ctx, INK, 1, 1, width - 2, height - 2)
  const colors = ['#48d8ff', '#ff78b8', '#80f0a0', '#ffd448']
  for (let y = 4, i = 0; y < height - 8; y += 12) {
    for (let x = 4; x < width - 10; x += 14, i++) {
      rect(ctx, colors[i % colors.length]!, x, y, 11, 9)
      rect(ctx, 'rgba(255,255,255,0.7)', x, y + 2 + (i % 4), 11, 1)
    }
  }
}
