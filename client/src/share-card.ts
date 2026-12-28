import QRCode from 'qrcode'
import { MAX_LEVEL, isPublicNameAllowed, monsterName, speciesOf, stageOf, type Element, type MonsterSave, type PublicPlayer, type Rarity } from '@qrm/shared'
import { getLanguage, t } from './i18n.ts'
import { drawMonster, toImageData } from './sprites/monster.ts'
import { SIZE } from './sprites/raster.ts'
import { wrapText } from './ui/wrap.ts'

export const SHARE_WIDTH = 1080
export const SHARE_HEIGHT = 1350

interface RarityTheme {
  bgTop: string
  bgMid: string
  bgBottom: string
  frameOuter: string
  frameInner: string
  frameAccent: string
  stageBg: string
  stageGlow: string
  badgeFill: string
  badgeBorder: string
  badgeText: string
  labelColor: string
  urlColor: string
  ribbon: string
}

const THEMES: Record<Rarity, RarityTheme> = {
  common: {
    bgTop: '#2e3148',
    bgMid: '#24263b',
    bgBottom: '#181928',
    frameOuter: '#d9d3c3',
    frameInner: '#969bb0',
    frameAccent: '#fdf6e3',
    stageBg: '#222438',
    stageGlow: 'rgba(230, 224, 206, 0.24)',
    badgeFill: '#6a6280',
    badgeBorder: '#d9d3c3',
    badgeText: '#ffffff',
    labelColor: '#c4c8de',
    urlColor: '#f5d26a',
    ribbon: '',
  },
  rare: {
    bgTop: '#163b72',
    bgMid: '#122c58',
    bgBottom: '#0b1936',
    frameOuter: '#4ea4f5',
    frameInner: '#b5e3ff',
    frameAccent: '#ffffff',
    stageBg: '#0e2448',
    stageGlow: 'rgba(84, 184, 255, 0.38)',
    badgeFill: '#2474d6',
    badgeBorder: '#b5e3ff',
    badgeText: '#ffffff',
    labelColor: '#a8d8ff',
    urlColor: '#8ae0ff',
    ribbon: '◆',
  },
  epic: {
    bgTop: '#4e1d80',
    bgMid: '#311258',
    bgBottom: '#1a0a33',
    frameOuter: '#c77dff',
    frameInner: '#f5c542',
    frameAccent: '#ff85d0',
    stageBg: '#240f42',
    stageGlow: 'rgba(208, 122, 255, 0.44)',
    badgeFill: '#8438d4',
    badgeBorder: '#f5c542',
    badgeText: '#ffffff',
    labelColor: '#e6c2ff',
    urlColor: '#f5c542',
    ribbon: '✦',
  },
  legendary: {
    bgTop: '#4a2d08',
    bgMid: '#1c1224',
    bgBottom: '#2e1a05',
    frameOuter: '#ffd84d',
    frameInner: '#fff4b8',
    frameAccent: '#f2734a',
    stageBg: '#1d1324',
    stageGlow: 'rgba(255, 216, 77, 0.5)',
    badgeFill: '#f5c542',
    badgeBorder: '#fff7d0',
    badgeText: '#1b1630',
    labelColor: '#ffe38a',
    urlColor: '#ffd84d',
    ribbon: '★',
  },
}

const ELEMENT_HEX: Record<Element, string> = {
  fire: '#e8553a',
  water: '#3f8fe0',
  electric: '#d49a00',
  wood: '#4aa050',
}

/** Homepage URL encoded in share cards. Never contains a genome, token, or scanned QR. */
export const shareHomeUrl = (origin = location.origin) => `${origin.replace(/\/$/, '')}/`

/** Human-friendly URL label shown on the card: strips protocol and trailing slashes. */
export const shareDisplayUrl = (homeUrl: string) => homeUrl.replace(/^https?:\/\//i, '').replace(/\/+$/, '')

/** Tight bounding box of opaque pixels in a monster sprite, so every stage scales cleanly as the hero. */
export function spriteBounds(pixels: Uint8ClampedArray, size = SIZE) {
  let minX = size
  let minY = size
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (pixels[(y * size + x) * 4 + 3]! === 0) continue
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (maxX < minX) return { x: 0, y: 0, w: size, h: size }
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}

function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, color: string) {
  ctx.fillStyle = color
  const arm = Math.max(2, Math.round(radius / 3))
  ctx.fillRect(cx - radius, cy - Math.floor(arm / 2), radius * 2, arm)
  ctx.fillRect(cx - Math.floor(arm / 2), cy - radius, arm, radius * 2)
  ctx.fillRect(cx - arm, cy - arm, arm * 2, arm * 2)
}

/** Picks the largest font size in [min, max] that fits on one line within `maxWidth`. */
function fitFontSize(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxSize: number, minSize: number, family: string, weight = 'bold'): number {
  for (let size = maxSize; size >= minSize; size -= 2) {
    ctx.font = `${weight} ${size}px ${family}`
    if (ctx.measureText(text).width <= maxWidth) return size
  }
  return minSize
}

/** Breaks a domain/URL across lines on separators (or characters) so long hostnames never clip or overlap the QR. */
function wrapUrl(url: string, maxWidth: number, measure: (line: string) => number): string[] {
  if (measure(url) <= maxWidth) return [url]
  const tokens = url.split(/(?<=[./-])/)
  const lines: string[] = []
  let line = ''
  for (const token of tokens) {
    if (line && measure(line + token) > maxWidth) {
      lines.push(line)
      line = token
    } else if (!line && measure(token) > maxWidth) {
      for (const ch of token) {
        if (line && measure(line + ch) > maxWidth) {
          lines.push(line)
          line = ch
        } else line += ch
      }
    } else line += token
  }
  if (line) lines.push(line)
  return lines
}

function measurePill(ctx: CanvasRenderingContext2D, text: string, family: string, fontSize: number): number {
  ctx.font = `bold ${fontSize}px ${family}`
  return Math.ceil(ctx.measureText(text).width) + 52
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  fill: string,
  textColor: string,
  borderColor: string,
  family: string,
  fontSize: number,
): number {
  const w = measurePill(ctx, text, family, fontSize)
  const h = fontSize + 24
  ctx.fillStyle = borderColor
  ctx.fillRect(x, y, w, h)
  ctx.fillStyle = fill
  ctx.fillRect(x + 4, y + 4, w - 8, h - 8)
  ctx.fillStyle = textColor
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x + w / 2, y + h / 2 + 1)
  return w
}

function drawFrame(ctx: CanvasRenderingContext2D, rarity: Rarity, theme: RarityTheme) {
  const w = SHARE_WIDTH
  const h = SHARE_HEIGHT

  ctx.strokeStyle = '#1b1630'
  ctx.lineWidth = 10
  ctx.strokeRect(20, 20, w - 40, h - 40)

  ctx.strokeStyle = theme.frameOuter
  ctx.lineWidth = rarity === 'legendary' ? 14 : rarity === 'epic' ? 12 : rarity === 'rare' ? 10 : 8
  ctx.strokeRect(30, 30, w - 60, h - 60)

  ctx.strokeStyle = theme.frameInner
  ctx.lineWidth = rarity === 'common' ? 3 : 5
  ctx.strokeRect(46, 46, w - 92, h - 92)

  if (rarity === 'legendary' || rarity === 'epic') {
    ctx.strokeStyle = theme.frameAccent
    ctx.lineWidth = 3
    ctx.strokeRect(56, 56, w - 112, h - 112)
  }

  const corners = [
    [30, 30, 1, 1],
    [w - 30, 30, -1, 1],
    [30, h - 30, 1, -1],
    [w - 30, h - 30, -1, -1],
  ] as const

  for (const [cx, cy, dx, dy] of corners) {
    if (rarity === 'common') {
      ctx.fillStyle = theme.frameAccent
      ctx.fillRect(Math.min(cx, cx + dx * 34), Math.min(cy, cy + dy * 10), 34, 10)
      ctx.fillRect(Math.min(cx, cx + dx * 10), Math.min(cy, cy + dy * 34), 10, 34)
    } else if (rarity === 'rare') {
      const x = dx > 0 ? cx + 8 : cx - 44
      const y = dy > 0 ? cy + 8 : cy - 44
      ctx.fillStyle = '#1b1630'
      ctx.fillRect(x, y, 36, 36)
      ctx.fillStyle = theme.frameOuter
      ctx.fillRect(x + 4, y + 4, 28, 28)
      ctx.fillStyle = theme.frameInner
      ctx.fillRect(x + 10, y + 10, 16, 16)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(x + 14, y + 14, 8, 8)
    } else if (rarity === 'epic') {
      const ox = cx + dx * 34
      const oy = cy + dy * 34
      ctx.fillStyle = '#1b1630'
      ctx.fillRect(ox - 24, oy - 24, 48, 48)
      ctx.fillStyle = theme.frameInner
      ctx.fillRect(ox - 20, oy - 20, 40, 40)
      ctx.fillStyle = theme.frameOuter
      ctx.fillRect(ox - 13, oy - 13, 26, 26)
      ctx.fillStyle = theme.frameAccent
      ctx.fillRect(ox - 6, oy - 6, 12, 12)
    } else {
      const ox = cx + dx * 38
      const oy = cy + dy * 38
      ctx.fillStyle = '#1b1630'
      ctx.fillRect(ox - 28, oy - 28, 56, 56)
      ctx.fillStyle = theme.frameOuter
      ctx.fillRect(ox - 24, oy - 24, 48, 48)
      ctx.fillStyle = theme.frameInner
      ctx.fillRect(ox - 16, oy - 16, 32, 32)
      ctx.fillStyle = theme.frameAccent
      ctx.fillRect(ox - 9, oy - 9, 18, 18)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(ox - 4, oy - 4, 8, 8)
    }
  }

  if (rarity === 'legendary') {
    const mid = w / 2
    ctx.fillStyle = '#1b1630'
    ctx.fillRect(mid - 92, 16, 184, 28)
    ctx.fillStyle = theme.frameOuter
    ctx.fillRect(mid - 86, 20, 172, 20)
    ctx.fillStyle = theme.frameInner
    ctx.fillRect(mid - 42, 24, 84, 12)
    drawStar(ctx, mid, 30, 14, '#ffffff')
  }
}

function drawStageBackdrop(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rarity: Rarity, theme: RarityTheme) {
  ctx.fillStyle = '#1b1630'
  ctx.fillRect(x - 6, y - 6, w + 12, h + 12)
  ctx.fillStyle = theme.stageBg
  ctx.fillRect(x, y, w, h)

  const cx = x + w / 2
  const cy = y + h / 2

  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()

  if (rarity === 'legendary') {
    ctx.fillStyle = 'rgba(255, 216, 77, 0.14)'
    for (let i = 0; i < 16; i++) {
      const a0 = (i * Math.PI * 2) / 16
      const a1 = a0 + Math.PI / 28
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      ctx.lineTo(cx + Math.cos(a0) * 680, cy + Math.sin(a0) * 680)
      ctx.lineTo(cx + Math.cos(a1) * 680, cy + Math.sin(a1) * 680)
      ctx.closePath()
      ctx.fill()
    }
  } else if (rarity === 'epic') {
    ctx.strokeStyle = 'rgba(208, 122, 255, 0.22)'
    ctx.lineWidth = 6
    ctx.strokeRect(cx - 280, cy - 220, 560, 440)
    ctx.strokeStyle = 'rgba(245, 197, 66, 0.22)'
    ctx.lineWidth = 4
    ctx.strokeRect(cx - 248, cy - 190, 496, 380)
  } else if (rarity === 'rare') {
    ctx.fillStyle = 'rgba(130, 210, 255, 0.08)'
    for (let offset = -300; offset < w + 300; offset += 140) {
      ctx.beginPath()
      ctx.moveTo(x + offset, y)
      ctx.lineTo(x + offset + 56, y)
      ctx.lineTo(x + offset - 140, y + h)
      ctx.lineTo(x + offset - 196, y + h)
      ctx.closePath()
      ctx.fill()
    }
  }

  const glow = ctx.createRadialGradient(cx, cy + 12, 20, cx, cy + 12, 360)
  glow.addColorStop(0, theme.stageGlow)
  glow.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = glow
  ctx.fillRect(x, y, w, h)

  if (rarity === 'rare') {
    for (const [sx, sy, r] of [[x + 86, y + 76, 10], [x + w - 88, y + 96, 12], [x + 104, y + h - 82, 8], [x + w - 100, y + h - 88, 10]] as const) {
      drawStar(ctx, sx, sy, r, '#b5e3ff')
    }
  } else if (rarity === 'epic') {
    for (const [sx, sy, r, c] of [
      [x + 82, y + 72, 14, '#f5c542'],
      [x + w - 84, y + 80, 12, '#ff85d0'],
      [x + 122, y + 220, 9, '#c77dff'],
      [x + w - 116, y + 240, 10, '#f5c542'],
      [x + 88, y + h - 76, 12, '#ff85d0'],
      [x + w - 86, y + h - 82, 14, '#f5c542'],
    ] as const) {
      drawStar(ctx, sx, sy, r, c)
    }
  } else if (rarity === 'legendary') {
    for (const [sx, sy, r, c] of [
      [x + 80, y + 68, 18, '#ffd84d'],
      [x + w - 82, y + 74, 16, '#fff4b8'],
      [x + 132, y + 190, 12, '#ffffff'],
      [x + w - 130, y + 198, 14, '#ffd84d'],
      [x + 86, y + h - 82, 16, '#fff4b8'],
      [x + w - 84, y + h - 76, 18, '#ffd84d'],
      [x + 196, y + 64, 10, '#f2734a'],
      [x + w - 196, y + 68, 10, '#f2734a'],
    ] as const) {
      drawStar(ctx, sx, sy, r, c)
    }
  }

  ctx.restore()

  ctx.strokeStyle = theme.frameOuter
  ctx.lineWidth = 4
  ctx.strokeRect(x, y, w, h)
}

/**
 * Renders a 1080x1350 PNG share card for one monster.
 * All text stays >= 36px for legibility on a 390px phone feed.
 * Only encodes the game homepage URL in its QR code — never the monster's genome or scanned QR.
 * Private monster origin is included only when explicitly opted in and allowed publicly.
 */
export function renderShareCard(
  player: PublicPlayer,
  monster: MonsterSave,
  originOrOptions: string | { origin?: string; includeOrigin?: boolean } = location.origin,
): HTMLCanvasElement {
  const origin = typeof originOrOptions === 'string' ? originOrOptions : (originOrOptions.origin ?? location.origin)
  const includeOrigin = typeof originOrOptions === 'string' ? false : originOrOptions.includeOrigin === true
  const originText = includeOrigin && monster.origin && isPublicNameAllowed(monster.origin) ? monster.origin : null
  const canvas = document.createElement('canvas')
  canvas.width = SHARE_WIDTH
  canvas.height = SHARE_HEIGHT
  const ctx = canvas.getContext('2d')!
  const lang = getLanguage()
  const family = `${lang === 'ja' ? 'QrmPixelJa' : 'QrmPixel'}, sans-serif`

  const species = speciesOf(monster.genome)
  const theme = THEMES[species.rarity]
  const homeUrl = shareHomeUrl(origin)
  const displayUrl = shareDisplayUrl(homeUrl)

  // Card gradient backdrop.
  const bg = ctx.createLinearGradient(0, 0, 0, SHARE_HEIGHT)
  bg.addColorStop(0, theme.bgTop)
  bg.addColorStop(0.55, theme.bgMid)
  bg.addColorStop(1, theme.bgBottom)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, SHARE_WIDTH, SHARE_HEIGHT)

  // Subtle pixel grid.
  ctx.fillStyle = 'rgba(255,255,255,0.045)'
  for (let y = 32; y < SHARE_HEIGHT - 32; y += 40) {
    for (let x = 32; x < SHARE_WIDTH - 32; x += 40) ctx.fillRect(x, y, 5, 5)
  }

  drawFrame(ctx, species.rarity, theme)

  // Game title at top (rarity is shown once below in the info panel, giving maximum room to the hero).
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.font = `bold 54px ${family}`
  ctx.lineWidth = 8
  ctx.strokeStyle = '#1b1630'
  ctx.strokeText('QR CODE MONSTER', SHARE_WIDTH / 2, 58)
  ctx.fillStyle = '#f5c542'
  ctx.fillText('QR CODE MONSTER', SHARE_WIDTH / 2, 58)

  // Monster showcase stage: crop to opaque pixels and scale by the largest crisp integer that fits.
  const stageX = 76
  const stageY = 130
  const stageW = SHARE_WIDTH - 152
  const stageH = originText ? 480 : 524
  drawStageBackdrop(ctx, stageX, stageY, stageW, stageH, species.rarity, theme)

  const pixels = drawMonster(monster.genome, stageOf(monster.level), false).pixels
  const imageData = toImageData(pixels)
  const bounds = spriteBounds(imageData.data, SIZE)
  const spriteCanvas = document.createElement('canvas')
  spriteCanvas.width = SIZE
  spriteCanvas.height = SIZE
  spriteCanvas.getContext('2d')!.putImageData(imageData, 0, 0)

  const maxed = monster.level >= MAX_LEVEL
  const padX = 72
  // Room for the title ribbon above a maxed monster.
  const padTop = maxed ? 96 : 36
  const padBottom = 46
  const maxW = stageW - padX * 2
  const maxH = stageH - padTop - padBottom
  const scale = Math.max(1, Math.floor(Math.min(maxW / bounds.w, maxH / bounds.h)))
  const drawW = bounds.w * scale
  const drawH = bounds.h * scale
  const floorY = stageY + stageH - padBottom
  const drawX = Math.round(stageX + (stageW - drawW) / 2)
  const drawY = floorY - drawH

  // Ground shadow proportioned to the monster's feet.
  ctx.fillStyle = 'rgba(12, 8, 28, 0.44)'
  ctx.beginPath()
  ctx.ellipse(SHARE_WIDTH / 2, floorY - 4, Math.min(280, Math.max(110, Math.round(drawW * 0.46))), 32, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.imageSmoothingEnabled = false
  ctx.drawImage(spriteCanvas, bounds.x, bounds.y, bounds.w, bounds.h, drawX, drawY, drawW, drawH)

  if (maxed) {
    ctx.strokeStyle = '#f5c542'
    ctx.lineWidth = 12
    ctx.strokeRect(stageX - 16, stageY - 16, stageW + 32, stageH + 32)
    const title = `★ ${t('maxTitle')} ★`
    const width = measurePill(ctx, title, family, 40)
    drawPill(ctx, Math.round((SHARE_WIDTH - width) / 2), stageY + 16, title, '#f5c542', '#1b1630', '#1b1630', family, 40)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
  }

  // Monster info panel.
  const panelX = 76
  const panelY = originText ? 628 : 672
  const panelW = SHARE_WIDTH - 152
  const panelH = originText ? 294 : 246
  ctx.fillStyle = '#1b1630'
  ctx.fillRect(panelX - 6, panelY - 6, panelW + 12, panelH + 12)
  ctx.fillStyle = '#fdf6e3'
  ctx.fillRect(panelX, panelY, panelW, panelH)
  ctx.fillStyle = '#e8dcc0'
  ctx.fillRect(panelX, panelY + panelH - 14, panelW, 14)

  const speciesLabel = monsterName(monster.genome, monster.level, lang)
  const displayName = monster.nickname || speciesLabel
  const nameMaxW = panelW - 48
  const nameSize = fitFontSize(ctx, displayName, nameMaxW, 64, 38, family, 'bold')
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.fillStyle = '#1b1630'
  ctx.font = `bold ${nameSize}px ${family}`
  ctx.fillText(displayName, SHARE_WIDTH / 2, monster.nickname ? panelY + 16 : panelY + (originText ? 24 : 34))

  if (monster.nickname) {
    const subSize = fitFontSize(ctx, speciesLabel, nameMaxW, 38, 36, family, 'normal')
    ctx.fillStyle = '#5a5078'
    ctx.font = `${subSize}px ${family}`
    ctx.fillText(speciesLabel, SHARE_WIDTH / 2, panelY + (originText ? 84 : 90))
  }

  // Element, rarity (shown once), and level pills centered in one bold row (>= 36px).
  const rarityText = t(`rarity_${species.rarity}`)
  const rarityLabel = theme.ribbon ? `${theme.ribbon} ${rarityText}` : rarityText
  const pills = [
    { text: t(`element_${species.element}`), fill: ELEMENT_HEX[species.element], color: '#ffffff', border: '#1b1630' },
    { text: rarityLabel, fill: theme.badgeFill, color: theme.badgeText, border: '#1b1630' },
    { text: `Lv.${monster.level}`, fill: '#1b1630', color: '#f5c542', border: '#1b1630' },
  ]
  const pillGap = 20
  let pillFont = 38
  let totalW = pills.reduce((sum, pill) => sum + measurePill(ctx, pill.text, family, pillFont), 0) + pillGap * (pills.length - 1)
  if (totalW > nameMaxW) {
    pillFont = 36
    totalW = pills.reduce((sum, pill) => sum + measurePill(ctx, pill.text, family, pillFont), 0) + pillGap * (pills.length - 1)
  }
  let px = Math.round((SHARE_WIDTH - totalW) / 2)
  const py = monster.nickname ? panelY + (originText ? 138 : 148) : panelY + (originText ? 112 : 126)
  for (const pill of pills) {
    px += drawPill(ctx, px, py, pill.text, pill.fill, pill.color, pill.border, family, pillFont) + pillGap
  }

  if (originText) {
    const line = t('shareOriginLine', { origin: originText })
    const originSize = fitFontSize(ctx, line, nameMaxW, 36, 26, family, 'normal')
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.fillStyle = '#5a5078'
    ctx.font = `${originSize}px ${family}`
    ctx.fillText(line, SHARE_WIDTH / 2, monster.nickname ? panelY + 218 : panelY + 198)
  }

  // Footer stays above the bottom corner medallions (y <= 1248).
  const footerY = 944
  const qrBoxSize = 304
  const qrBoxX = SHARE_WIDTH - 76 - qrBoxSize
  const qrBoxY = footerY

  const textX = 84
  const textMaxW = qrBoxX - textX - 28
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'

  ctx.fillStyle = theme.labelColor
  ctx.font = `36px ${family}`
  ctx.fillText(t('shareTrainerLabel'), textX, footerY + 2)

  const playerSize = fitFontSize(ctx, player.name, textMaxW, 52, 36, family, 'bold')
  ctx.fillStyle = '#ffffff'
  ctx.font = `bold ${playerSize}px ${family}`
  ctx.fillText(player.name, textX, footerY + 48)

  ctx.fillStyle = '#e8e0ff'
  ctx.font = `36px ${family}`
  const tagLines = wrapText(t('shareTagline'), textMaxW, (line) => ctx.measureText(line).width)
  tagLines.slice(0, 2).forEach((line, index) => ctx.fillText(line, textX, footerY + 116 + index * 44))

  ctx.fillStyle = theme.urlColor
  ctx.font = `36px ${family}`
  const urlLines = wrapUrl(displayUrl, textMaxW, (line) => ctx.measureText(line).width)
  const urlStartY = tagLines.length > 1 ? footerY + 216 : footerY + 186
  urlLines.slice(0, 2).forEach((line, index) => ctx.fillText(line, textX, urlStartY + index * 42))

  // Homepage QR with >= 4 modules of pure white quiet zone (readable even when scaled to 390px wide).
  ctx.fillStyle = '#1b1630'
  ctx.fillRect(qrBoxX - 6, qrBoxY - 6, qrBoxSize + 12, qrBoxSize + 12)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize)

  const { modules } = QRCode.create(homeUrl, { errorCorrectionLevel: 'M' })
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
