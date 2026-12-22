import { genomeByte, type Element, type Genome, type Rarity } from '@qrm/shared'
import type { Ramp } from './raster.ts'

export function mix(a: number, b: number, t: number): number {
  const channel = (shift: number) => Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t)
  return (channel(16) << 16) | (channel(8) << 8) | channel(0)
}

export const ramp = (base: number): Ramp => ({
  light: mix(base, 0xfff6dc, 0.38),
  base,
  dark: mix(base, 0x2b1650, 0.32),
  line: mix(base, 0x120a22, 0.72),
})

export interface Palette {
  main: Ramp
  belly: Ramp
  accent: Ramp
  /** Shells, horns, rock and bark. */
  hard: Ramp
  glow: Ramp
  iris: number
}

type Scheme = [main: number, belly: number, accent: number, hard: number, glow: number, iris: number]

const SCHEMES: Record<Element, Scheme[]> = {
  fire: [
    [0xe8553a, 0xffe2b0, 0xffb02e, 0x7a4a48, 0xffe45c, 0x8a1f1f],
    [0xf5862c, 0xfff0c8, 0xe23d3d, 0x6e4a5c, 0xffe45c, 0x7a2a10],
    [0xcf3f57, 0xffd6c2, 0xff8a2a, 0x4d3a55, 0xffd23c, 0x5e1030],
    [0xb9572f, 0xf6dcae, 0xff6a2a, 0x57504e, 0xffd23c, 0x5a2408],
  ],
  water: [
    [0x3f8fe0, 0xdcf4ff, 0x67d4f5, 0xc9a86a, 0xc8fbff, 0x10306e],
    [0x2fb0bd, 0xe2fbf2, 0xf2a7c0, 0x8d9ab0, 0xc8fbff, 0x0b4a55],
    [0x6173d6, 0xe4e6ff, 0x5fd8d0, 0xb58fb8, 0xd8f4ff, 0x23206a],
    [0x56aee8, 0xffffff, 0x3566c4, 0xd7bd8b, 0xd8ffff, 0x123a80],
  ],
  electric: [
    [0xf7c928, 0xfff6c4, 0x4a4668, 0x8c7a48, 0x7cf0ff, 0x2a2350],
    [0xf5a524, 0xfff0bd, 0x3d3a5c, 0x6f6390, 0x8ff6ff, 0x301c50],
    [0xf2e24a, 0xfffbe0, 0x7a55c8, 0x5c5a7a, 0x9dfcff, 0x2c1a68],
    [0xe9b83a, 0xfdf3d0, 0x2f7fb8, 0x6a5540, 0xfff77a, 0x143a60],
  ],
  wood: [
    [0x5cb85a, 0xeef6c0, 0xf0719b, 0x8a5c38, 0xd8ff7a, 0x1c4a1c],
    [0x8fbc3c, 0xfaf3cc, 0xe8523f, 0x76502f, 0xf0ff8a, 0x35480e],
    [0x3a9d74, 0xdcf5d6, 0xffc23c, 0x6d5a46, 0xc8ffb0, 0x0d4436],
    [0x7fa25a, 0xf4ecc4, 0xc86ad8, 0x9a6a40, 0xe4ff90, 0x2f4420],
  ],
}

export function paletteFor(genome: Genome, element: Element, rarity: Rarity): Palette {
  const schemes = SCHEMES[element]
  let [main, belly, accent, hard, glow, iris] = schemes[genomeByte(genome, 10) % schemes.length]!
  // A small per-genome tint keeps two of a family apart even with the same scheme.
  const tint = (genomeByte(genome, 15) % 5) - 2
  main = mix(main, tint < 0 ? 0x3a1060 : 0xfff0b0, Math.abs(tint) * 0.05)
  if (rarity === 'legendary') {
    belly = mix(belly, 0xffe27a, 0.45)
    hard = 0xf0c04a
  }
  return { main: ramp(main), belly: ramp(belly), accent: ramp(accent), hard: ramp(hard), glow: ramp(glow), iris }
}
