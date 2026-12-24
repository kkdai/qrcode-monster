import type Phaser from 'phaser'
import type { EmoteId } from '@qrm/shared'
import { canvasTexture } from './pixel.ts'

const PALETTE: Record<string, string> = {
  '.': '',
  k: '#1b1630', // dark pixel outline
  w: '#ffffff', // white highlight
  y: '#ffd447', // warm yellow
  o: '#ff8a2a', // bright orange
  r: '#e84545', // red
  p: '#ff70a6', // pink
  b: '#52c8ff', // sky cyan
  d: '#2878c8', // deep blue
  g: '#52c86a', // green
  c: '#ffe4b5', // skin/cream
  s: '#c8c0d8', // soft grey
  v: '#a078e8', // violet
}

/** Eight original 16x16 pixel stickers for live PvP battles. */
const GRIDS: Record<EmoteId, readonly string[]> = {
  // 0: Hi / Wave (smiling face + waving hand)
  0: [
    '....kkkkkk......',
    '..kkyyyyyykk..kk',
    '.kyyyyyyyyyykkyk',
    '.kyykyyyykyykyyk',
    'kyyykyyyykyykyyk',
    'kyyyyyyyyyyykyyk',
    'kyypyyyyyypykyk.',
    'kyyykwwwwkyyyk..',
    '.kyyykkkkkyyk...',
    '.kyyyyyyyyyyk...',
    '..kkyyyyyykk....',
    '....kkkkkk......',
    '................',
    '................',
    '................',
    '................',
  ],
  // 1: Nice / Thumbs up
  1: [
    '.......kkk......',
    '......kyyyk.....',
    '......kywyk.....',
    '......kyyyk.....',
    '.....kyyyyk.....',
    '..kkkkyyyyykkk..',
    '.kbbkkyyyyyyyyk.',
    '.kbbkkyyyyyyyyk.',
    '.kbbkkyyyyyyyk..',
    '.kbbkkyyyyyyyyk.',
    '.kbbkkyyyyyyyyk.',
    '.kbbkkyyyyyyyk..',
    '.kbbkkyyyyyyk...',
    '..kkk.kkkkkk....',
    '................',
    '................',
  ],
  // 2: Hype / Fire
  2: [
    '.......kk.......',
    '......krok......',
    '.....kroork.....',
    '.....kroork.....',
    '....krroorrk....',
    '...krrooyorrk...',
    '..krrooyyyorrk..',
    '..kroooyyyoork..',
    '.krrooyywyoorrk.',
    '.krrooyywyoorrk.',
    '.krrooyyyyyorrk.',
    '..krrooyyyorrk..',
    '...krrooooorrk..',
    '....krrrrrrrk...',
    '.....kkkkkkk....',
    '................',
  ],
  // 3: Sweat / Nervous
  3: [
    '....kkkkkk...k..',
    '..kkyyyyyyk.kbk.',
    '.kyyyyyyyyykbbk.',
    '.kyykkyykkykbbk.',
    'kyyykyyykyykbwk.',
    'kyyyyyyyyyykbbk.',
    'kyyyyyyyyyy.kk..',
    'kyyykkyykkyk....',
    'kyyyykkyyyyk....',
    '.kyyyyyyyyyk....',
    '..kkyyyyyykk....',
    '....kkkkkk......',
    '................',
    '................',
    '................',
    '................',
  ],
  // 4: Wow / Shock
  4: [
    '....kkkkkk...kk.',
    '..kkyyyyyyk.krrk',
    '.kyywwyywwyk.krr',
    '.kywkkywkkyk.krk',
    'kyywkkywkkyk.krk',
    'kyyywwyywwyk..k.',
    'kyyyyyyyyyyk....',
    'kyyyykkkkkyk.kk.',
    'kyyykrrrrkyk.krk',
    '.kyyykkkkkyk..k.',
    '..kkyyyyyykk....',
    '....kkkkkk......',
    '................',
    '................',
    '................',
    '................',
  ],
  // 5: Heart / Thanks
  5: [
    '................',
    '..kkkk....kkkk..',
    '.kppppk..kppppk.',
    'kppwwppkkppppppk',
    'kppwpppppppppppk',
    'kppppppppppppppk',
    'kprppppppppppprk',
    '.kprppppppppprk.',
    '..kprppppppprk..',
    '...kprppppprk...',
    '....kprppprk....',
    '.....kprprk.....',
    '......kprk......',
    '.......kk.......',
    '................',
    '................',
  ],
  // 6: Thinking / ?
  6: [
    '....kkkkkk..kkk.',
    '..kkyyyyyykkyyyk',
    '.kyyyyyyyyyk.kyk',
    '.kyykkkyykk..kyk',
    'kyyykyyykyy.kyk.',
    'kyyyyyyyyyyk.k..',
    'kyyyyyyyyyyk....',
    'kyyyykkkkkyk.kk.',
    'kyyyyyyyyyyk.kyk',
    '.kyyyyyyyyk...k.',
    '..kkyyyyyyk.....',
    '....kkkkkk......',
    '................',
    '................',
    '................',
    '................',
  ],
  // 7: GG / Star Crown
  7: [
    '.......kk.......',
    '......kyyk......',
    '......kywk......',
    '.....kyyyyk.....',
    '.kkkkyyyyyykkkk.',
    'kyyyyyyyyyyyyyyk',
    '.kyyyywyywyyyyk.',
    '..kyyyyyyyyyyk..',
    '...kyyyyyyyyk...',
    '...kyyooyyyyk...',
    '..kyyyykkyyyyk..',
    '..kyyyk..kyyyk..',
    '.kyyyk....kyyyk.',
    '.kkkk......kkkk.',
    '................',
    '................',
  ],
}

const ICON_GRIDS: Record<'bubble' | 'muted' | 'unmuted', readonly string[]> = {
  bubble: [
    '................',
    '..kkkkkkkkkkkk..',
    '.kwwwwwwwwwwwwk.',
    'kwwwwwwwwwwwwwwk',
    'kwwwkwwwwwkwwwwk',
    'kwwwkwwwwwkwwwwk',
    'kwwwwwwwwwwwwwwk',
    'kwwwkwwwwwkwwwwk',
    'kwwwwkkkkkwwwwwk',
    '.kwwwwwwwwwwwwk.',
    '..kkkkkwwwwkkk..',
    '.....kwwwkk.....',
    '....kwwkk.......',
    '....kkk.........',
    '................',
    '................',
  ],
  unmuted: [
    '................',
    '.......kk.......',
    '......kbbk......',
    '.....kbbbk..kk..',
    '..kkkbbbbk...kk.',
    '.kbbbbbbbk.k..kk',
    '.kbbbbbbbk..k.kk',
    '.kbbbbbbbk..k.kk',
    '.kbbbbbbbk.k..kk',
    '..kkkbbbbk...kk.',
    '.....kbbbk..kk..',
    '......kbbk......',
    '.......kk.......',
    '................',
    '................',
    '................',
  ],
  muted: [
    '................',
    '.......kk.......',
    '......kssk......',
    '.....ksssk.kk.kk',
    '..kkkssssk.krrrk',
    '.ksssssssk..krk.',
    '.ksssssssk.krrrk',
    '.ksssssssk.krkrk',
    '.ksssssssk..krk.',
    '..kkkssssk.krrrk',
    '.....ksssk.kk.kk',
    '......kssk......',
    '.......kk.......',
    '................',
    '................',
    '................',
  ],
}

function paintGrid(ctx: CanvasRenderingContext2D, rows: readonly string[]) {
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y]!
    for (let x = 0; x < row.length; x++) {
      const color = PALETTE[row[x]!]
      if (!color) continue
      ctx.fillStyle = color
      ctx.fillRect(x, y, 1, 1)
    }
  }
}

export function emoteTexture(scene: Phaser.Scene, emote: EmoteId): string {
  return canvasTexture(scene, `emote:${emote}`, 16, 16, (ctx) => paintGrid(ctx, GRIDS[emote]))
}

export function emoteIconTexture(scene: Phaser.Scene, icon: 'bubble' | 'muted' | 'unmuted'): string {
  return canvasTexture(scene, `emote-icon:${icon}`, 16, 16, (ctx) => paintGrid(ctx, ICON_GRIDS[icon]))
}
