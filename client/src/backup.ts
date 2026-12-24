import QRCode from 'qrcode'
import { dayOf, monsterName, stageOf, type PublicPlayer } from '@qrm/shared'
import { getLanguage, t } from './i18n.ts'
import { officialOrigins, originsListed } from './origins.ts'
import { drawMonster, toImageData } from './sprites/monster.ts'
import { SIZE } from './sprites/raster.ts'
import { wrapText } from './ui/wrap.ts'

const CARD_PATTERN = /^[0-9a-f]{32}\.[A-Za-z0-9_-]{43}$/
const SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/

export type ParsedBackup = { kind: 'valid'; card: string } | { kind: 'broken' } | { kind: 'none' }

export const isBackupCard = (value: string) => CARD_PATTERN.test(value)
export const isBackupSecret = (value: string) => SECRET_PATTERN.test(value)

export const backupUrl = (card: string) => `${location.origin}/#backup=${card}`

/**
 * Classifies scanned or typed text so backup cards are never hashed as wild monsters.
 * With `origins` given, a backup link from anywhere else is turned down.
 */
export function parseBackupInput(raw: string, origins: string[] | null = originsListed() ? officialOrigins() : null): ParsedBackup {
  const text = raw.trim()
  if (origins && /^https?:/i.test(text) && /#backup=/i.test(text) && !origins.includes(URL.parse(text)?.origin ?? '')) return { kind: 'broken' }
  const hashMatch = /#backup=([^\s&]*)/i.exec(text)
  if (hashMatch) {
    const candidate = hashMatch[1]!
    return isBackupCard(candidate) ? { kind: 'valid', card: candidate } : { kind: 'broken' }
  }
  if (isBackupCard(text)) return { kind: 'valid', card: text }
  return { kind: 'none' }
}

/** Reads `#backup=...` from a URL hash. Returns null when the hash is not a backup link. */
export function parseBackupHash(hash: string): { kind: 'valid'; card: string } | { kind: 'broken' } | null {
  if (!/^#backup(?:=|$)/i.test(hash)) return null
  const match = /^#backup=([^\s&]*)/i.exec(hash)
  const candidate = match?.[1] ?? ''
  return isBackupCard(candidate) ? { kind: 'valid', card: candidate } : { kind: 'broken' }
}

/** 32 random bytes encoded as 43-character unpadded base64url. */
export function randomSecret(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Renders a printable, scannable 600x900 PNG backup card with generous QR quiet zone. */
export function renderBackupCard(player: PublicPlayer, card: string, now = Date.now()): HTMLCanvasElement {
  const width = 600
  const height = 900
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  const family = `${getLanguage() === 'ja' ? 'QrmPixelJa' : 'QrmPixel'}, sans-serif`

  // Deep starry-night card backdrop.
  const bg = ctx.createLinearGradient(0, 0, 0, height)
  bg.addColorStop(0, '#362a68')
  bg.addColorStop(1, '#16112b')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  // Subtle pixel grid.
  ctx.fillStyle = 'rgba(255,255,255,0.06)'
  for (let y = 16; y < height; y += 32) {
    for (let x = 16; x < width; x += 32) ctx.fillRect(x, y, 4, 4)
  }

  // Outer gold frame.
  ctx.strokeStyle = '#f5c542'
  ctx.lineWidth = 8
  ctx.strokeRect(16, 16, width - 32, height - 32)
  ctx.strokeStyle = '#1b1630'
  ctx.lineWidth = 4
  ctx.strokeRect(24, 24, width - 48, height - 48)

  // Corner QR-style accent squares.
  for (const [cx, cy] of [[32, 32], [width - 56, 32], [32, height - 56], [width - 56, height - 56]] as const) {
    ctx.fillStyle = '#f5c542'
    ctx.fillRect(cx, cy, 24, 24)
    ctx.fillStyle = '#1b1630'
    ctx.fillRect(cx + 5, cy + 5, 14, 14)
    ctx.fillStyle = '#fdf6e3'
    ctx.fillRect(cx + 9, cy + 9, 6, 6)
  }

  // Title header.
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.font = `bold 34px ${family}`
  ctx.lineWidth = 6
  ctx.strokeStyle = '#1b1630'
  ctx.strokeText('QR CODE MONSTER', width / 2, 44)
  ctx.fillStyle = '#f5c542'
  ctx.fillText('QR CODE MONSTER', width / 2, 44)

  ctx.font = `22px ${family}`
  ctx.fillStyle = '#fdf6e3'
  ctx.fillText(t('backupCard'), width / 2, 88)

  // Player & lead monster panel.
  const infoX = 48
  const infoY = 128
  const infoW = width - 96
  const infoH = 168
  ctx.fillStyle = '#1b1630'
  ctx.fillRect(infoX - 4, infoY - 4, infoW + 8, infoH + 8)
  ctx.fillStyle = '#fdf6e3'
  ctx.fillRect(infoX, infoY, infoW, infoH)
  ctx.fillStyle = '#e8dcc0'
  ctx.fillRect(infoX, infoY + infoH - 10, infoW, 10)

  const lead = player.monsters[player.party[0]!]
  if (lead) {
    const spriteCanvas = document.createElement('canvas')
    spriteCanvas.width = SIZE
    spriteCanvas.height = SIZE
    spriteCanvas.getContext('2d')!.putImageData(toImageData(drawMonster(lead.genome, stageOf(lead.level), false).pixels), 0, 0)
    // Soft oval shadow under the monster.
    ctx.fillStyle = 'rgba(27, 22, 48, 0.22)'
    ctx.beginPath()
    ctx.ellipse(infoX + 84, infoY + 144, 46, 12, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(spriteCanvas, infoX + 12, infoY + 8, SIZE * 3, SIZE * 3)
  }

  const textX = infoX + 174
  ctx.textAlign = 'left'
  ctx.fillStyle = '#1b1630'
  ctx.font = `bold 30px ${family}`
  ctx.fillText(player.name, textX, infoY + 22, infoW - 190)

  if (lead) {
    const leadName = lead.nickname || monsterName(lead.genome, lead.level, getLanguage())
    ctx.font = `20px ${family}`
    ctx.fillStyle = '#4a3a86'
    ctx.fillText(`${leadName}  Lv.${lead.level}`, textX, infoY + 68, infoW - 190)
  }

  ctx.font = `18px ${family}`
  ctx.fillStyle = '#5a5078'
  const count = Object.keys(player.monsters).length
  ctx.fillText(t('monsterCount', { n: count }), textX, infoY + 104, infoW - 190)
  ctx.fillText(dayOf(now), textX, infoY + 132, infoW - 190)

  // QR code block with generous pure-white quiet zone (>= 4 modules on all sides).
  const boxSize = 428
  const boxX = Math.round((width - boxSize) / 2)
  const boxY = 314
  ctx.fillStyle = '#1b1630'
  ctx.fillRect(boxX - 6, boxY - 6, boxSize + 12, boxSize + 12)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(boxX, boxY, boxSize, boxSize)

  const { modules } = QRCode.create(backupUrl(card), { errorCorrectionLevel: 'M' })
  const quietModules = 4
  const cell = Math.floor(boxSize / (modules.size + quietModules * 2))
  const qrPixels = cell * modules.size
  const qrX = boxX + Math.floor((boxSize - qrPixels) / 2)
  const qrY = boxY + Math.floor((boxSize - qrPixels) / 2)
  ctx.fillStyle = '#000000'
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col)) ctx.fillRect(qrX + col * cell, qrY + row * cell, cell, cell)
    }
  }

  // Bottom warning box, clear of the corner accents.
  const warnX = 68
  const warnY = 766
  const warnW = width - 136
  const warnH = 78
  ctx.fillStyle = '#b83a4e'
  ctx.fillRect(warnX, warnY, warnW, warnH)
  ctx.strokeStyle = '#f5c542'
  ctx.lineWidth = 3
  ctx.strokeRect(warnX, warnY, warnW, warnH)

  ctx.textAlign = 'center'
  ctx.fillStyle = '#ffffff'
  ctx.font = `18px ${family}`
  const lines = wrapText(t('backupCardWarning'), warnW - 24, (line) => ctx.measureText(line).width)
  const lineHeight = 25
  const startY = warnY + Math.round((warnH - lines.length * lineHeight) / 2) + 3
  lines.forEach((line, index) => ctx.fillText(line, width / 2, startY + index * lineHeight))

  return canvas
}
