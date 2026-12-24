import { describe, expect, it } from 'vitest'
import { shareDisplayUrl, shareHomeUrl, spriteBounds } from '../src/share-card.ts'

describe('share card helpers', () => {
  it('formats homepage URL with trailing slash and strips protocol/slash for display', () => {
    expect(shareHomeUrl('https://qrm.example.com')).toBe('https://qrm.example.com/')
    expect(shareHomeUrl('https://qrm.example.com/')).toBe('https://qrm.example.com/')
    expect(shareHomeUrl('http://localhost:8080')).toBe('http://localhost:8080/')
    expect(shareDisplayUrl('https://qrm.example.com/')).toBe('qrm.example.com')
    expect(shareDisplayUrl('http://localhost:8080/')).toBe('localhost:8080')
  })

  it('finds the tight bounding box of opaque pixels in a sprite', () => {
    const size = 8
    const pixels = new Uint8ClampedArray(size * size * 4)
    const setOpaque = (x: number, y: number) => {
      pixels[(y * size + x) * 4 + 3] = 255
    }
    setOpaque(2, 3)
    setOpaque(5, 6)
    expect(spriteBounds(pixels, size)).toEqual({ x: 2, y: 3, w: 4, h: 4 })
  })
})
