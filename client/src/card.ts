import QRCode from 'qrcode'
import {
  TOTAL_FAMILIES,
  dexTitleOf,
  formatCardName,
  isCardId,
  monsterName,
  seasonTierDef,
  stageOf,
  type PublicCard,
} from '@qrm/shared'
import { getLanguage, t } from './i18n.ts'
import { officialOrigins } from './origins.ts'
import { SHARE_HEIGHT, SHARE_WIDTH, shareDisplayUrl, spriteBounds } from './share-card.ts'
import { drawMonster, toImageData } from './sprites/monster.ts'
import { SIZE } from './sprites/raster.ts'
import { CARD_FRAME_STYLES } from './card-frames.ts'
import { wrapText } from './ui/wrap.ts'

export type ParsedCard = { kind: 'valid'; cardId: string } | { kind: 'broken' } | { kind: 'none' }

export const cardUrl = (cardId: string, origin = location.origin) => `${origin.replace(/\/$/, '')}/#card=${cardId}`

/**
 * The titles a card shows: at most two, the newest route first, then the season, the tower and the dex.
 * Where two do not fit on one line, callers keep only the first.
 */
export function cardTitles(card: Pick<PublicCard, 'routeTitle' | 'seasonTitle' | 'heroTitle' | 'dexCount'>): string[] {
  const lang = getLanguage()
  return [
    card.routeTitle?.[lang],
    card.seasonTitle ? seasonTierDef(card.seasonTitle).title[lang] : null,
    card.heroTitle ? t('heroTitle') : null,
    dexTitleOf(card.dexCount)?.[lang],
  ]
    .filter((title): title is string => Boolean(title))
    .slice(0, 2)
}

/** Reads `#card=...` from a URL hash. Returns null when the hash is not a trainer card link. */
export function parseCardHash(hash: string): { kind: 'valid'; cardId: string } | { kind: 'broken' } | null {
  if (!/^#card(?:=|$)/i.test(hash)) return null
  const match = /^#card=([^\s&]*)/i.exec(hash)
  const candidate = match?.[1] ?? ''
  return isCardId(candidate) ? { kind: 'valid', cardId: candidate } : { kind: 'broken' }
}

/**
 * Recognizes a scanned QR as a trainer card ONLY when it matches this site's origin.
 * Identical `#card=...` QR codes from any other domain fall through as normal wild QR codes.
 */
export function parseCardScan(raw: string, origins: string | string[] = officialOrigins()): ParsedCard {
  const text = raw.trim()
  let parsed: URL
  try {
    parsed = new URL(text)
  } catch {
    return { kind: 'none' }
  }
  if (![origins].flat().includes(parsed.origin)) return { kind: 'none' }
  if (parsed.pathname !== '/' && parsed.pathname !== '' && parsed.pathname !== '/index.html') return { kind: 'none' }
  const hash = parseCardHash(parsed.hash)
  return hash ?? { kind: 'none' }
}

function fitFontSize(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxSize: number, minSize: number, family: string): number {
  for (let size = maxSize; size >= minSize; size -= 2) {
    ctx.font = `bold ${size}px ${family}`
    if (ctx.measureText(text).width <= maxWidth) return size
  }
  return minSize
}

/**
 * Renders a 1080x1350 PNG trainer card containing ONLY public profile details:
 * filtered trainer name, titles, dex progress, party monster sprites, and `#card=<cardId>` QR.
 * Never includes player ID, coins, or private save data.
 */
export function renderTrainerCard(card: PublicCard, origin = location.origin): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = SHARE_WIDTH
  canvas.height = SHARE_HEIGHT
  const ctx = canvas.getContext('2d')!
  const lang = getLanguage()
  const family = `${lang === 'ja' ? 'QrmPixelJa' : 'QrmPixel'}, sans-serif`
  const url = cardUrl(card.cardId, origin)
  const displayUrl = shareDisplayUrl(`${origin.replace(/\/$/, '')}/`)

  const frameId = card.frame ?? 'default'
  const frameStyle = CARD_FRAME_STYLES[frameId] ?? CARD_FRAME_STYLES.default

  // Gradient backdrop themed by the trainer's earned season card frame.
  const bg = ctx.createLinearGradient(0, 0, 0, SHARE_HEIGHT)
  bg.addColorStop(0, frameStyle.bgTop)
  bg.addColorStop(0.55, frameStyle.bgMid)
  bg.addColorStop(1, frameStyle.bgBottom)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, SHARE_WIDTH, SHARE_HEIGHT)

  ctx.fillStyle = 'rgba(255,255,255,0.05)'
  for (let y = 32; y < SHARE_HEIGHT - 32; y += 40) {
    for (let x = 32; x < SHARE_WIDTH - 32; x += 40) ctx.fillRect(x, y, 5, 5)
  }

  // Double outer & inner frame colored by the earned season card frame.
  ctx.strokeStyle = '#1b1630'
  ctx.lineWidth = 10
  ctx.strokeRect(20, 20, SHARE_WIDTH - 40, SHARE_HEIGHT - 40)
  ctx.strokeStyle = frameStyle.hexOuter
  ctx.lineWidth = frameId === 'default' ? 12 : 16
  ctx.strokeRect(32, 32, SHARE_WIDTH - 64, SHARE_HEIGHT - 64)
  ctx.strokeStyle = frameStyle.hexInner
  ctx.lineWidth = frameId === 'default' ? 4 : 6
  ctx.strokeRect(48, 48, SHARE_WIDTH - 96, SHARE_HEIGHT - 96)
  if (frameId !== 'default') {
    for (const [cx, cy] of [
      [34, 34],
      [SHARE_WIDTH - 78, 34],
      [34, SHARE_HEIGHT - 78],
      [SHARE_WIDTH - 78, SHARE_HEIGHT - 78],
    ] as const) {
      ctx.fillStyle = '#1b1630'
      ctx.fillRect(cx, cy, 44, 44)
      ctx.fillStyle = frameStyle.hexOuter
      ctx.fillRect(cx + 5, cy + 5, 34, 34)
      ctx.fillStyle = frameStyle.hexInner
      ctx.fillRect(cx + 12, cy + 12, 20, 20)
      ctx.fillStyle = frameStyle.hexAccent
      ctx.fillRect(cx + 17, cy + 17, 10, 10)
    }
  }

  // Title header.
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.font = `bold 52px ${family}`
  ctx.lineWidth = 8
  ctx.strokeStyle = '#1b1630'
  ctx.strokeText('QR CODE MONSTER', SHARE_WIDTH / 2, 62)
  ctx.fillStyle = '#f5c542'
  ctx.fillText('QR CODE MONSTER', SHARE_WIDTH / 2, 62)

  ctx.font = `bold 36px ${family}`
  ctx.fillStyle = '#d8e8ff'
  ctx.fillText(t('trainerCard'), SHARE_WIDTH / 2, 128)

  // Profile header panel (name, titles, dex count).
  const headX = 76
  const headY = 186
  const headW = SHARE_WIDTH - 152
  const headH = 224
  ctx.fillStyle = '#1b1630'
  ctx.fillRect(headX - 6, headY - 6, headW + 12, headH + 12)
  ctx.fillStyle = '#fdf6e3'
  ctx.fillRect(headX, headY, headW, headH)
  ctx.fillStyle = '#e8dcc0'
  ctx.fillRect(headX, headY + headH - 12, headW, 12)

  const displayName = formatCardName(card.name, card.fallbackCode, lang)
  const nameSize = fitFontSize(ctx, displayName, headW - 48, 60, 38, family)
  ctx.fillStyle = '#1b1630'
  ctx.font = `bold ${nameSize}px ${family}`
  ctx.fillText(displayName, SHARE_WIDTH / 2, headY + 20)

  const titles = cardTitles(card)
  if (titles.length > 0) {
    let titleStr = titles.join(' ・ ')
    let titleSize = fitFontSize(ctx, titleStr, headW - 48, 38, 26, family)
    ctx.font = `bold ${titleSize}px ${family}`
    if (ctx.measureText(titleStr).width > headW - 48) {
      titleStr = titles[0]!
      titleSize = fitFontSize(ctx, titleStr, headW - 48, 38, 26, family)
    }
    ctx.fillStyle = '#8a6400'
    ctx.font = `bold ${titleSize}px ${family}`
    ctx.fillText(titleStr, SHARE_WIDTH / 2, headY + 96, headW - 48)
  }

  ctx.fillStyle = '#3f5f8a'
  ctx.font = `bold 38px ${family}`
  ctx.fillText(t('cardDexLine', { n: card.dexCount, total: TOTAL_FAMILIES }), SHARE_WIDTH / 2, headY + 150)

  // Party showcase stage (1 to 3 monsters).
  const stageX = 76
  const stageY = 438
  const stageW = SHARE_WIDTH - 152
  const stageH = 448
  ctx.fillStyle = '#1b1630'
  ctx.fillRect(stageX - 6, stageY - 6, stageW + 12, stageH + 12)
  ctx.fillStyle = '#182442'
  ctx.fillRect(stageX, stageY, stageW, stageH)
  ctx.strokeStyle = '#f5c542'
  ctx.lineWidth = 4
  ctx.strokeRect(stageX, stageY, stageW, stageH)

  const count = Math.max(1, card.party.length)
  const slotW = Math.floor(stageW / count)
  card.party.forEach((member, index) => {
    const cx = stageX + slotW * index + Math.floor(slotW / 2)
    const pixels = drawMonster(member.genome, stageOf(member.level), false).pixels
    const imageData = toImageData(pixels)
    const bounds = spriteBounds(imageData.data, SIZE)
    const spriteCanvas = document.createElement('canvas')
    spriteCanvas.width = SIZE
    spriteCanvas.height = SIZE
    spriteCanvas.getContext('2d')!.putImageData(imageData, 0, 0)

    const maxW = Math.min(280, slotW - 36)
    const maxH = 260
    const scale = Math.max(1, Math.floor(Math.min(maxW / bounds.w, maxH / bounds.h)))
    const drawW = bounds.w * scale
    const drawH = bounds.h * scale
    const floorY = stageY + 340
    const drawX = Math.round(cx - drawW / 2)
    const drawY = floorY - drawH

    ctx.fillStyle = 'rgba(10, 8, 24, 0.45)'
    ctx.beginPath()
    ctx.ellipse(cx, floorY - 4, Math.min(120, Math.max(60, Math.round(drawW * 0.45))), 20, 0, 0, Math.PI * 2)
    ctx.fill()

    ctx.imageSmoothingEnabled = false
    ctx.drawImage(spriteCanvas, bounds.x, bounds.y, bounds.w, bounds.h, drawX, drawY, drawW, drawH)

    const speciesLabel = monsterName(member.genome, member.level, lang)
    const capSize = fitFontSize(ctx, speciesLabel, slotW - 24, 36, 24, family)
    ctx.fillStyle = '#ffffff'
    ctx.font = `bold ${capSize}px ${family}`
    ctx.fillText(speciesLabel, cx, stageY + 362)
  })

  // Footer with card QR code (>= 4 modules white quiet zone).
  const footerY = 924
  const qrBoxSize = 336
  const qrBoxX = SHARE_WIDTH - 76 - qrBoxSize
  const qrBoxY = footerY

  const textX = 84
  const textMaxW = qrBoxX - textX - 28
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'

  ctx.fillStyle = '#f5c542'
  ctx.font = `bold 40px ${family}`
  const tagLines = wrapText(t('cardTagline'), textMaxW, (line) => ctx.measureText(line).width)
  tagLines.slice(0, 3).forEach((line, index) => ctx.fillText(line, textX, footerY + 18 + index * 52))

  ctx.fillStyle = '#cfe4ff'
  ctx.font = `36px ${family}`
  const ruleLines = wrapText(t('cardCloneRules'), textMaxW, (line) => ctx.measureText(line).width)
  const ruleY = footerY + 18 + Math.min(3, tagLines.length) * 52 + 16
  ruleLines.slice(0, 2).forEach((line, index) => ctx.fillText(line, textX, ruleY + index * 44))

  ctx.fillStyle = '#9ec5ff'
  ctx.font = `34px ${family}`
  ctx.fillText(displayUrl, textX, footerY + qrBoxSize - 44, textMaxW)

  ctx.fillStyle = '#1b1630'
  ctx.fillRect(qrBoxX - 6, qrBoxY - 6, qrBoxSize + 12, qrBoxSize + 12)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize)

  const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' })
  const quiet = 4
  const cell = Math.floor(qrBoxSize / (modules.size + quiet * 2))
  const qrPixels = cell * modules.size
  const qrX = qrBoxX + Math.floor((qrBoxSize - qrPixels) / 2)
  const qrY = qrBoxY + Math.floor((qrBoxSize - qrPixels) / 2)
  ctx.fillStyle = '#000000'
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col)) ctx.fillRect(qrX + col * cell, qrY + row * cell, cell, cell)
    }
  }

  return canvas
}
