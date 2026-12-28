import { afterEach, describe, expect, it, vi } from 'vitest'
import { STARTERS, type MonsterSave, type PublicPlayer } from '@qrm/shared'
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

describe('share modal toggle privacy', () => {
  afterEach(() => {
    vi.resetModules()
    vi.restoreAllMocks()
  })

  it('destroys stale preview and save button synchronously before re-encoding on toggle', async () => {
    const resolvers: Array<(blob: Blob) => void> = []
    const destroyedPreviews: number[] = []
    const destroyedButtons: string[] = []
    const renderedOptions: Array<boolean> = []
    const handlers = new Map<string, () => void>()
    let previewSeq = 0

    vi.doMock('../src/share-card.ts', () => ({
      renderShareCard: (_p: unknown, _m: unknown, opts?: { includeOrigin?: boolean }) => {
        renderedOptions.push(Boolean(opts?.includeOrigin))
        return {} as HTMLCanvasElement
      },
    }))
    vi.doMock('../src/ui/save-image.ts', () => ({
      canvasToBlob: () => new Promise<Blob>((resolve) => resolvers.push(resolve)),
      saveImage: vi.fn(),
      showImageOverlay: () => {
        const id = ++previewSeq
        return { img: {} as HTMLImageElement, destroy: () => destroyedPreviews.push(id) }
      },
    }))
    vi.doMock('../src/ui/base.ts', () => ({ BOTTOM: 640, HEIGHT: 640, SAFE: { top: 0, bottom: 0 }, WIDTH: 360 }))
    vi.doMock('../src/ui/dialog.ts', () => ({ toast: vi.fn() }))
    vi.doMock('../src/ui/widgets.ts', () => ({
      COLORS: { night: 0, gold: 0, panel: 0 },
      panel: () => ({ setDepth: () => ({ destroy: vi.fn() }) }),
      label: () => ({ height: 20, setDepth: () => ({ height: 20, setY: vi.fn(), setText: () => ({ setColor: vi.fn() }), destroy: vi.fn() }) }),
      button: (_scene: unknown, opts: { id: string; onPress: () => void }) => {
        handlers.set(opts.id, opts.onPress)
        return {
          container: { setDepth: vi.fn() },
          label: { setText: vi.fn() },
          destroy: () => destroyedButtons.push(opts.id),
        }
      },
    }))

    const { openShareModal } = await import('../src/ui/share-modal.ts')
    const scene = {
      openModal: () => vi.fn(),
      onShutdown: vi.fn(),
      scene: { isActive: () => true },
      add: {
        rectangle: () => ({
          setOrigin: () => ({ setDepth: () => ({ setInteractive: () => ({ destroy: vi.fn() }) }) }),
        }),
      },
    }
    const monster: MonsterSave = { id: 'm1', genome: STARTERS.fire, level: 5, exp: 0, hp: 20, caughtAt: 1, origin: '巷口早餐店' }
    const player = { name: 'Mei' } as PublicPlayer

    const modalPromise = openShareModal(scene as never, player, monster)
    // Initial render defaults OFF
    expect(renderedOptions).toEqual([false])
    resolvers[0]!(new Blob(['off-1']))
    await Promise.resolve()
    await Promise.resolve()
    expect(previewSeq).toBe(1)

    // Toggle ON -> synchronously destroys old preview (1) and old share-save button BEFORE blob 2 resolves
    handlers.get('share-origin-toggle')!()
    expect(renderedOptions).toEqual([false, true])
    expect(destroyedPreviews).toEqual([1])
    expect(destroyedButtons).toEqual(['share-save'])

    resolvers[1]!(new Blob(['on-2']))
    await Promise.resolve()
    await Promise.resolve()
    expect(previewSeq).toBe(2)

    // Toggle OFF -> synchronously destroys ON preview (2) and ON share-save button BEFORE blob 3 resolves
    handlers.get('share-origin-toggle')!()
    expect(renderedOptions).toEqual([false, true, false])
    expect(destroyedPreviews).toEqual([1, 2])
    expect(destroyedButtons).toEqual(['share-save', 'share-save'])

    // Close modal cleanly
    handlers.get('back')!()
    await modalPromise
  })
})
