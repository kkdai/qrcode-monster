/** Writes the sample QR codes of /about/ as PNGs a phone can save and re-read. */
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import QRCode from 'qrcode'
import { SAMPLES, sampleText } from '../client/src/about/samples.ts'

const directory = new URL('../client/public/about/qr/', import.meta.url)
await mkdir(directory, { recursive: true })

/** The quiet zone the QR standard asks for, in modules on each side. */
const MARGIN = 4
const MIN_PIXELS = 600

for (const { slug } of SAMPLES) {
  const text = sampleText(slug)
  // A whole number of pixels per module keeps every edge sharp.
  const scale = Math.ceil(MIN_PIXELS / (QRCode.create(text).modules.size + 2 * MARGIN))
  await QRCode.toFile(fileURLToPath(new URL(`${slug}.png`, directory)), text, { margin: MARGIN, scale })
  console.log(`${slug}.png  ${text}`)
}
