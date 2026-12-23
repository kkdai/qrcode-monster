/** Writes the 1200×630 share preview of /about/ from the current monster art. Rerun after the art changes. */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { FAMILY_NAMES, STARTERS } from '../shared/src/index.ts'
import { BOBA, PEPPINCH, RADIOPUP, YAMOLE, showcaseGenome } from '../client/src/about/showcase.ts'

// The sprite code is browser-typed, so it is loaded without pulling its types into this Node program.
const { drawMonster } = (await import(new URL('../client/src/sprites/monster.ts', import.meta.url).href)) as {
  drawMonster(genome: string, stage: 1): { pixels: Int32Array }
}

function sprite(genome: string) {
  const { pixels } = drawMonster(genome, 1)
  const size = Math.sqrt(pixels.length)
  const png = new PNG({ width: size, height: size })
  pixels.forEach((color, at) => {
    png.data.set(color < 0 ? [0, 0, 0, 0] : [(color >> 16) & 255, (color >> 8) & 255, color & 255, 255], at * 4)
  })
  return `data:image/png;base64,${PNG.sync.write(png).toString('base64')}`
}

const families = Object.values(FAMILY_NAMES).flat().length
const lineup = [STARTERS.fire, ...[PEPPINCH, BOBA, RADIOPUP, YAMOLE].map(({ element, family }) => showcaseGenome(element, family))]
const font = await readFile(new URL('../client/public/fonts/fusion-pixel-12-tc.woff2', import.meta.url))

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  await page.setContent(`<style>
    @font-face { font-family: P; src: url(data:font/woff2;base64,${font.toString('base64')}); }
    body { margin: 0; width: 1200px; height: 630px; overflow: hidden; font-family: P; color: #1b1630; text-align: center;
      background: linear-gradient(to top, #7ec850 130px, #5fae4a 130px 144px, transparent 144px), linear-gradient(#8fd3ff, #d9f3ff); }
    h1 { font-size: 96px; font-weight: normal; margin: 40px 0 0; text-shadow: 6px 6px 0 #fff; }
    p { font-size: 48px; margin: 0; }
    strong { display: inline-block; margin-top: 20px; padding: 0 24px; font-size: 48px; font-weight: normal;
      background: #fdf6e3; border: 6px solid #1b1630; border-radius: 12px; }
    div { position: absolute; bottom: 44px; left: 0; right: 0; display: flex; justify-content: center; gap: 24px; }
    img { width: 192px; height: 192px; image-rendering: pixelated; }
  </style>
  <h1>QR Code Monster</h1>
  <p>掃描生活中的 QR Code，遇見怪獸</p>
  <strong>${families} 個家族</strong>
  <div>${lineup.map((genome) => `<img src="${sprite(genome)}">`).join('')}</div>`)
  await page.evaluate('document.fonts.ready')
  await page.screenshot({ path: fileURLToPath(new URL('../client/public/about/og.png', import.meta.url)) })
  console.log('wrote client/public/about/og.png')
} finally {
  await browser.close()
}
