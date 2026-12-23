/** Screenshots the gallery without a build: `node e2e/gallery-shot.ts wood 8 out.png [scale]`. */
import { chromium } from 'playwright'
import { createServer } from 'vite'

const [element = 'fire', from = '8', out = 'gallery.png', scale = '1'] = process.argv.slice(2)
const vite = await createServer({ root: 'client', configFile: 'client/vite.config.ts', server: { port: 0 }, logLevel: 'error' })
await vite.listen()
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: Number(scale) })
  page.on('pageerror', (error) => console.error(error))
  await page.goto(`${vite.resolvedUrls!.local[0]}gallery.html?element=${element}&from=${from}&each=1`)
  await page.locator('canvas').first().waitFor()
  await page.screenshot({ path: out, fullPage: true })
} finally {
  await browser.close()
  await vite.close()
}
