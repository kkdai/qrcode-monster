import Phaser from 'phaser'
import type { FestivalId } from '@qrm/shared'
import type { Building } from './map.ts'
import { TILE } from './tiles.ts'

/** Small original pixel ornaments, drawn from letter grids. */
const PALETTE: Record<string, number> = {
  k: 0x3a2618, r: 0xd8433a, o: 0xf08a3c, y: 0xf8d858, g: 0x3f9a5a, b: 0x4a8ad8, p: 0xe88ab0, w: 0xfff6dc,
}

const ART: Record<string, readonly string[]> = {
  redLantern: ['...k...', '.yyyyy.', '.rrrrr.', 'rroyorr', 'rroyorr', '.rrrrr.', '.yyyyy.', '...y...', '..y.y..'],
  couplet: ['yyyyy', 'rrrrr', 'rryrr', 'ryyyr', 'rryrr', 'rrrrr', 'ryyyr', 'rrrrr', 'yyyyy'],
  lotusLamp: ['...y...', '..yoy..', '..ywy..', 'p..w..p', 'pp.w.pp', 'pppwppp', '.ppppp.', '..ggg..'],
  moonLantern: ['...k...', '.ooooo.', 'oyyyyyo', 'oywwyyo', 'oywyyyo', 'oyyyyyo', '.ooooo.', '...o...'],
  pomelo: ['...g...', '..gg...', '..yyy..', '.yyyyy.', 'ywyyyyy', 'yyyyyyy', '.yyyyy.'],
  bulbRed: ['.k.', 'rrr', 'rwr', '.r.'],
  bulbBlue: ['.k.', 'bbb', 'bwb', '.b.'],
  bulbYellow: ['.k.', 'yyy', 'ywy', '.y.'],
  wreath: ['..ggg..', '.gg.gg.', 'gr...rg', 'gg...gg', '.gg.gg.', '..grg..', '..r.r..'],
}

/** What hangs along an eave, repeating, and whether it swings. */
const EAVES: Record<FestivalId, { pieces: string[]; gap: number; sway: boolean }> = {
  newyear: { pieces: ['redLantern', 'redLantern', 'couplet'], gap: 14, sway: true },
  ghost: { pieces: ['lotusLamp'], gap: 20, sway: false },
  midautumn: { pieces: ['moonLantern', 'pomelo'], gap: 16, sway: true },
  christmas: { pieces: ['bulbRed', 'bulbYellow', 'bulbBlue', 'wreath'], gap: 11, sway: false },
}

function texture(scene: Phaser.Scene, name: string): string {
  const key = `decor:${name}`
  if (scene.textures.exists(key)) return key
  const rows = ART[name]!
  const g = scene.make.graphics({ x: 0, y: 0 }, false)
  rows.forEach((row, y) => {
    ;[...row].forEach((letter, x) => {
      if (letter !== '.') g.fillStyle(PALETTE[letter]!).fillRect(x, y, 1, 1)
    })
  })
  g.generateTexture(key, rows[0]!.length, rows.length)
  g.destroy()
  return key
}

/** Dresses the eaves of each building. Purely to look at: nothing here blocks a tile. */
export function festivalDecor(scene: Phaser.Scene, festival: FestivalId, buildings: readonly Building[], scale: number): Phaser.GameObjects.Image[] {
  const { pieces, gap, sway } = EAVES[festival]
  return buildings.flatMap((building) => {
    const width = building.w * TILE
    const count = Math.max(1, Math.floor(width / gap))
    const left = building.x * TILE + (width - (count - 1) * gap) / 2
    // Hung from the eaves: every building's wall is about this tall.
    const y = (building.y + building.h - 1.7) * TILE
    // Sorts just over its own building, so anyone standing below it still passes in front.
    const sortY = (building.y + building.h) * TILE * scale + 3 * scale + 1
    return Array.from({ length: count }, (_, index) => {
      const image = scene.add
        .image((left + index * gap) * scale, y * scale, texture(scene, pieces[index % pieces.length]!))
        .setOrigin(0.5, 0)
        .setScale(scale)
        .setData('sortY', sortY)
      if (sway) scene.tweens.add({ targets: image, angle: { from: -4, to: 4 }, yoyo: true, repeat: -1, duration: 1100, delay: (index % 5) * 180, ease: 'Sine.inOut' })
      return image
    })
  })
}
