import type { BaseScene } from './base.ts'
import { overlay, removeOverlay } from './dom.ts'

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((done, fail) => {
    canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('canvas export failed'))), 'image/png')
  })
}

/** Shares the image via the system sheet when file sharing is supported, otherwise downloads it. */
export async function saveImage(
  blob: Blob,
  filename: string,
  options?: { title?: string; text?: string },
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], filename, { type: blob.type || 'image/png' })
  const data: ShareData = {
    files: [file],
    ...(options?.title ? { title: options.title } : {}),
    ...(options?.text ? { text: options.text } : {}),
  }
  if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function') {
    let canShare = false
    try {
      canShare = navigator.canShare(data)
    } catch {
      canShare = false
    }
    if (canShare) {
      try {
        await navigator.share(data)
        return 'shared'
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
      }
    }
  }
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return 'downloaded'
}

/** Displays a PNG as a real <img> over the canvas so mobile browsers allow long-press saving. */
export function showImageOverlay(
  scene: BaseScene,
  blob: Blob,
  rect: { x: number; y: number; w: number; h: number },
  alt: string,
) {
  const url = URL.createObjectURL(blob)
  const img = document.createElement('img')
  img.src = url
  img.alt = alt
  img.className = 'saved-image'
  Object.assign(img.style, {
    objectFit: 'contain',
    display: 'block',
    borderRadius: '8px',
    userSelect: 'none',
    webkitUserSelect: 'none',
    webkitTouchCallout: 'default',
  })
  overlay(scene, img, rect.x, rect.y, rect.w, rect.h)
  let revoked = false
  const revoke = () => {
    if (revoked) return
    revoked = true
    URL.revokeObjectURL(url)
  }
  scene.onShutdown(revoke)
  return {
    img,
    destroy() {
      removeOverlay(img)
      revoke()
    },
  }
}
