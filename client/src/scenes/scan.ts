import jsQR from 'jsqr'
import { GENOME_PREFIX, type Genome } from '@qrm/shared'
import { app } from '../app.ts'
import { sound } from '../audio.ts'
import { parseBackupInput } from '../backup.ts'
import { parseCardScan } from '../card.ts'
import { parseEventScan } from '../event.ts'
import { errorText, t } from '../i18n.ts'
import { ApiError } from '../net.ts'
import { BOTTOM, BaseScene, SAFE, WIDTH } from '../ui/base.ts'
import { overlay, removeOverlay } from '../ui/dom.ts'
import { say } from '../ui/dialog.ts'
import { encounterTransition } from '../ui/fx.ts'
import { prompt } from '../ui/input.ts'
import { runRestoreFlow } from '../ui/restore.ts'
import { backdrop, fadeIn, goTo, header, loading } from '../ui/screen.ts'
import { COLORS, button, label, panel, squeeze } from '../ui/widgets.ts'

const BUTTONS = BOTTOM - 200
const SAMPLE_ROW = BOTTOM - 100
// The viewfinder sits midway between the header and the buttons.
const VIEW = { x: 36, y: SAFE.top + 82 + Math.round((BUTTONS - SAFE.top - 440) / 2) + 14, w: 288, h: 288 }
const SAMPLES = ['https://example.com/qr-code-monster/1', 'https://example.com/qr-code-monster/2', 'https://example.com/qr-code-monster/3']

/** The QR text never leaves the browser: only this hash is sent. */
async function genomeOf(text: string): Promise<Genome> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(GENOME_PREFIX + text))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Reads a QR code from any drawable, scaled down to keep decoding quick. */
function decode(source: CanvasImageSource, width: number, height: number, canvas: HTMLCanvasElement): string | null {
  const scale = Math.min(1, 800 / Math.max(width, height))
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
  return jsQR(data, canvas.width, canvas.height)?.data || null
}

export class ScanScene extends BaseScene {
  private busy = false
  private mode: 'battle' | 'restore' = 'battle'
  private video: HTMLVideoElement | null = null
  /** The last code the server turned down. The camera still sees it, so it must not retry by itself. */
  private refused: string | null = null

  constructor() {
    super('scan')
  }

  create(data?: { mode?: 'battle' | 'restore' }) {
    fadeIn(this)
    this.busy = false
    this.mode = data?.mode === 'restore' ? 'restore' : 'battle'
    this.video = null
    this.refused = null
    backdrop(this)
    header(this, t(this.mode === 'restore' ? 'restoreTitle' : 'scanTitle'), () => goTo(this, this.mode === 'restore' ? 'title' : 'town'))
    this.frame()
    void this.startCamera()
    this.imagePicker()
    button(this, { id: 'type', x: 184, y: BUTTONS, w: 160, h: 56, text: t('typeText'), onPress: () => void this.typeText() })
    if (this.mode === 'battle') {
      const sampleHint = label(this, WIDTH / 2, BUTTONS + 56 + 22, t('sampleHint'), {
        size: 12,
        color: 0xcfc6ff,
        align: 'center',
      }).setOrigin(0.5)
      if (sampleHint.width > WIDTH - 32) squeeze(sampleHint, WIDTH - 32)
      SAMPLES.forEach((text, index) => {
        button(this, { id: `sample-${index + 1}`, x: 16 + index * 112, y: SAMPLE_ROW, w: 104, h: 52, size: 12, text: t('sample', { n: index + 1 }), onPress: () => void this.submit(text) })
      })
    }
  }

  private frame() {
    panel(this, VIEW.x - 12, VIEW.y - 12, VIEW.w + 24, VIEW.h + 24, 0x14102a, COLORS.ink)
    const g = this.add.graphics()
    const arm = 30
    g.fillStyle(COLORS.gold)
    for (const [cx, cy, dx, dy] of [
      [VIEW.x - 8, VIEW.y - 8, 1, 1],
      [VIEW.x + VIEW.w + 8, VIEW.y - 8, -1, 1],
      [VIEW.x - 8, VIEW.y + VIEW.h + 8, 1, -1],
      [VIEW.x + VIEW.w + 8, VIEW.y + VIEW.h + 8, -1, -1],
    ] as const) {
      g.fillRect(Math.min(cx, cx + dx * arm), Math.min(cy, cy + dy * 6), arm, 6)
      g.fillRect(Math.min(cx, cx + dx * 6), Math.min(cy, cy + dy * arm), 6, arm)
    }
    this.tweens.add({ targets: g, alpha: 0.45, yoyo: true, repeat: -1, duration: 600 })
    label(this, WIDTH / 2, VIEW.y + VIEW.h + 18, t(this.mode === 'restore' ? 'restoreHint' : 'scanHint'), { size: 12, color: 0xcfc6ff, align: 'center' })
  }

  private async startCamera() {
    const status = label(this, WIDTH / 2, VIEW.y + VIEW.h / 2, t('cameraStarting'), { size: 14, color: 0xffffff, align: 'center', wrap: VIEW.w - 30 }).setOrigin(0.5)
    let stream: MediaStream | null = null
    let closed = false
    let timer: number | undefined
    this.onShutdown(() => {
      closed = true
      window.clearInterval(timer)
      for (const track of stream?.getTracks() ?? []) track.stop()
    })
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
    } catch {
      if (!closed) status.setText(t('cameraDenied'))
      return
    }
    if (closed) {
      for (const track of stream.getTracks()) track.stop()
      return
    }
    status.destroy()
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.className = 'camera'
    video.srcObject = stream
    this.video = overlay(this, video, VIEW.x, VIEW.y, VIEW.w, VIEW.h)
    await video.play().catch(() => {})
    const canvas = document.createElement('canvas')
    timer = window.setInterval(() => {
      if (this.busy || !video.videoWidth) return
      const text = decode(video, video.videoWidth, video.videoHeight, canvas)
      if (text && text !== this.refused) void this.submit(text)
    }, 250)
  }

  /** The real file input lies invisibly over the drawn button, so a tap opens the picker everywhere. */
  private imagePicker() {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.className = 'picker'
    input.setAttribute('aria-label', t('pickImage'))
    button(this, { id: 'image', x: 16, y: BUTTONS, w: 160, h: 56, text: t('pickImage'), onPress: () => input.click() })
    const place = () => overlay(this, input, 16, BUTTONS, 160, 56)
    place()
    input.addEventListener('change', async () => {
      const file = input.files?.[0]
      input.value = ''
      if (!file) return
      let text: string | null = null
      try {
        const image = await createImageBitmap(file)
        text = decode(image, image.width, image.height, document.createElement('canvas'))
        image.close()
      } catch {
        text = null
      }
      if (text) await this.submit(text)
      else await this.withoutDom(() => say(this, t('noQrInImage')))
    })
  }

  /** DOM elements sit above the canvas, so hide them while the canvas shows a popup. */
  private async withoutDom<T>(task: () => Promise<T>): Promise<T> {
    const root = document.getElementById('overlay')!
    const wasBusy = this.busy
    this.busy = true
    for (const element of root.querySelectorAll<HTMLElement>('.camera, .picker')) element.style.visibility = 'hidden'
    try {
      return await task()
    } finally {
      this.busy = wasBusy
      for (const element of root.querySelectorAll<HTMLElement>('.camera, .picker')) element.style.visibility = ''
    }
  }

  private async typeText() {
    const text = await this.withoutDom(() => prompt(this, t('typeText'), { placeholder: t('manualPlaceholder'), maxLength: 2000 }))
    if (text) await this.submit(text)
  }

  private async submit(text: string) {
    if (this.busy) return
    const backup = parseBackupInput(text)
    if (backup.kind === 'valid') {
      this.busy = true
      let restored = false
      try {
        restored = await this.withoutDom(() => runRestoreFlow(this, backup.card))
        if (!restored) this.refused = text
      } finally {
        if (restored) {
          if (this.video) removeOverlay(this.video)
          for (const element of document.querySelectorAll('.picker')) removeOverlay(element as HTMLElement)
        }
        this.busy = false
      }
      return
    }
    if (backup.kind === 'broken' || this.mode === 'restore' || !app.player) {
      this.refused = text
      await this.withoutDom(() => say(this, t('backupBroken')))
      return
    }
    const event = parseEventScan(text)
    if (event.kind !== 'none') {
      if (event.kind === 'broken') {
        this.refused = text
        await this.withoutDom(() => say(this, t('e_event_invalid')))
        return
      }
      app.setEvent(event)
      if (this.video) removeOverlay(this.video)
      for (const element of document.querySelectorAll('.picker')) removeOverlay(element as HTMLElement)
      goTo(this, 'event')
      return
    }
    const card = parseCardScan(text)
    if (card.kind === 'valid') {
      if (this.video) removeOverlay(this.video)
      for (const element of document.querySelectorAll('.picker')) removeOverlay(element as HTMLElement)
      goTo(this, 'card-view', { cardId: card.cardId, from: 'scan' })
      return
    }
    if (card.kind === 'broken') {
      this.refused = text
      await this.withoutDom(() => say(this, t('e_card_unavailable')))
      return
    }
    this.busy = true
    const close = this.openModal()
    const stop = loading(this, t('summoning'))
    sound.play('confirm')
    try {
      if (!crypto.subtle) {
        stop()
        close()
        await this.withoutDom(() => say(this, t('hashUnavailable')))
        return
      }
      await app.startBattle({ type: 'scan', genome: await genomeOf(text) })
      stop()
      if (this.video) removeOverlay(this.video)
      for (const element of document.querySelectorAll('.picker')) removeOverlay(element as HTMLElement)
      await encounterTransition(this)
      this.scene.start('battle')
    } catch (error) {
      this.refused = text
      stop()
      close()
      await this.withoutDom(() => say(this, errorText(error instanceof ApiError ? error.code : 'network')))
    } finally {
      this.busy = false
    }
  }
}
