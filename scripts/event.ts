/**
 * Issues official event QR codes. Works on the local FileStore unless `--project` names a Google
 * Cloud project. The signing key comes from EVENT_SIGNING_KEY and is never printed.
 */
import { randomBytes } from 'node:crypto'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import QRCode from 'qrcode'
import { EVENT_SLOT_MS, TAIPEI_OFFSET_MS, familyAt, type Element, type GameEvent, type GameRoute, type Localized } from '../shared/src/index.ts'
import { openStore } from '../server/src/app.ts'
import { loadConfig } from '../server/src/config.ts'
import { assertValidEvent, generateEventKey, isKid, parseSigningKey, signEventToken, slotOf } from '../server/src/events.ts'
import { assertValidRoute } from '../server/src/routes.ts'
import { FirestoreStore } from '../server/src/store/firestore.ts'
import type { Store } from '../server/src/store/types.ts'

const USAGE = `usage: node scripts/event.ts <command>
  keygen --out FILE [--kid 1]
  create --zh NAME --en NAME --ja NAME --start TIME --end TIME --spawn element:family[:weight]... [--level 10] [--limit 1] [--rotate]
  list
  disable ID
  qr ID --origin https://example.com --out DIR      (a rotating event keeps refreshing until stopped)
  route create --zh --en --ja --title-zh --title-en --title-ja --start TIME --end TIME
               --stop "EVENT_ID|zh|en|ja" (5 to 10 times) --reward element:family
  route list
  route qr ROUTE_ID --origin https://example.com --out DIR
Times are ISO 8601; without an offset they are read as Asia/Taipei.
Add --project PROJECT [--database qrcode-monster] to work on Firestore instead of local files.`

const ROOT = fileURLToPath(new URL('..', import.meta.url))

const OPTIONS = {
  out: { type: 'string' },
  kid: { type: 'string', default: '1' },
  zh: { type: 'string' },
  en: { type: 'string' },
  ja: { type: 'string' },
  start: { type: 'string' },
  end: { type: 'string' },
  spawn: { type: 'string', multiple: true },
  level: { type: 'string', default: '10' },
  limit: { type: 'string', default: '1' },
  rotate: { type: 'boolean', default: false },
  origin: { type: 'string' },
  project: { type: 'string' },
  database: { type: 'string', default: 'qrcode-monster' },
  'title-zh': { type: 'string' },
  'title-en': { type: 'string' },
  'title-ja': { type: 'string' },
  stop: { type: 'string', multiple: true },
  reward: { type: 'string' },
} as const

export type Values = ReturnType<typeof parseArgs<{ options: typeof OPTIONS; allowPositionals: true }>>['values']

function required(values: Values, name: keyof Values): string {
  const value = values[name]
  if (typeof value !== 'string' || !value) throw new Error(`--${name} is required`)
  return value
}

export function parseTime(value: string): number {
  const zoned = /(Z|[+-]\d\d:?\d\d)$/i.test(value) ? value : `${value.replace(' ', 'T')}+08:00`
  const time = Date.parse(zoned)
  if (Number.isNaN(time)) throw new Error(`not a time: ${value}`)
  return time
}

export const taipei = (time: number) => new Date(time + TAIPEI_OFFSET_MS).toISOString().slice(0, 16).replace('T', ' ')

export function buildEvent(values: Values, now: number): GameEvent {
  const spawns = (values.spawn ?? []).map((entry) => {
    const [element, family, weight = '1'] = entry.split(':')
    return { element: element as Element, family: Number(family), weight: Number(weight) }
  })
  const event: GameEvent = {
    eventId: randomBytes(8).toString('hex'),
    name: { 'zh-TW': required(values, 'zh'), en: required(values, 'en'), ja: required(values, 'ja') },
    startsAt: parseTime(required(values, 'start')),
    endsAt: parseTime(required(values, 'end')),
    limit: Number(values.limit),
    level: Number(values.level),
    spawns,
    disabled: false,
    rotating: values.rotate ?? false,
    createdAt: now,
  }
  assertValidEvent(event)
  return event
}

export function buildRoute(values: Values, now: number): GameRoute {
  const [element, family] = required(values, 'reward').split(':')
  return {
    routeId: randomBytes(8).toString('hex'),
    name: { 'zh-TW': required(values, 'zh'), en: required(values, 'en'), ja: required(values, 'ja') },
    title: { 'zh-TW': required(values, 'title-zh'), en: required(values, 'title-en'), ja: required(values, 'title-ja') },
    stops: (values.stop ?? []).map((entry) => {
      const [eventId = '', zh = '', en = '', ja = ''] = entry.split('|')
      return { eventId, name: { 'zh-TW': zh, en, ja } }
    }),
    startsAt: parseTime(required(values, 'start')),
    endsAt: parseTime(required(values, 'end')),
    reward: { element: element as Element, family: Number(family) },
    createdAt: now,
  }
}

export async function writeKey(out: string, kid: number): Promise<string> {
  if (!isKid(kid)) throw new Error('--kid must be 0 to 255')
  const file = resolve(out)
  if (file.startsWith(resolve(ROOT) + sep)) throw new Error('keep the private key outside the repository')
  const { publicKey, privateKey } = generateEventKey(kid)
  // `wx` never overwrites a key that may still be in use.
  await writeFile(file, `${privateKey}\n`, { flag: 'wx', mode: 0o600 })
  return publicKey
}

const escape = (text: string) => text.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`)

/** The QR with names and dates under it, ready to print. */
export async function posterSvg(event: { name: Localized; startsAt: number; endsAt: number }, url: string): Promise<string> {
  const qr = await QRCode.toString(url, { type: 'svg', margin: 4, errorCorrectionLevel: 'M' })
  const names = Object.values(event.name)
  const lines = [...names, `${taipei(event.startsAt)} – ${taipei(event.endsAt)} (UTC+8)`]
  const text = lines.map((line, index) => {
    // Long names shrink to the page instead of running off it.
    const size = Math.min(index === lines.length - 1 ? 28 : 44, Math.floor(760 / Math.max(1, [...line].length)))
    return `<text x="400" y="${830 + index * 60}" font-size="${size}">${escape(line)}</text>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1060" viewBox="0 0 800 1060" font-family="sans-serif" text-anchor="middle" fill="#000">
<rect width="800" height="1060" fill="#fff"/>
${qr.replace('<svg ', '<svg x="40" y="20" width="720" height="720" ')}
${text.join('\n')}
</svg>
`
}

export async function renderPng(svg: string): Promise<Buffer> {
  const { chromium } = await import('playwright')
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 1060 }, deviceScaleFactor: 2 })
    await page.setContent(`<style>body{margin:0}</style>${svg}`)
    return await page.screenshot()
  } finally {
    await browser.close()
  }
}

const LIVE_PAGE = `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="3"><title>Event QR</title>
<body style="margin:0;background:#fff;display:flex;justify-content:center"><img src="live.svg" style="height:100vh" alt="Event QR">`

export async function writeQr(event: GameEvent, origin: string, out: string, signing: ReturnType<typeof parseSigningKey>) {
  await mkdir(out, { recursive: true })
  const url = (slot?: number) => `${new URL(origin).origin}/#event=${signEventToken(signing, event.eventId, slot)}`
  if (!event.rotating) {
    const svg = await posterSvg(event, url())
    await writeFile(join(out, `${event.eventId}.svg`), svg)
    await writeFile(join(out, `${event.eventId}.png`), await renderPng(svg))
    console.log(`wrote ${join(out, `${event.eventId}.svg`)} and .png`)
    return
  }
  await writeFile(join(out, 'live.html'), LIVE_PAGE)
  console.log(`open ${join(out, 'live.html')} on the venue screen; stop with Ctrl-C`)
  while (Date.now() < event.endsAt) {
    const temp = join(out, 'live.svg.tmp')
    await writeFile(temp, await posterSvg(event, url(slotOf(Date.now()))))
    await rename(temp, join(out, 'live.svg'))
    await new Promise((done) => setTimeout(done, EVENT_SLOT_MS - (Date.now() % EVENT_SLOT_MS)))
  }
}

/** The printable poster of every stop, named for the route and the stop. */
export async function routePosters(
  store: Pick<Store, 'getEvent'>,
  route: GameRoute,
  origin: string,
  signing: ReturnType<typeof parseSigningKey>,
) {
  const events = []
  for (const stop of route.stops) {
    const event = await store.getEvent(stop.eventId)
    if (!event) throw new Error(`no event ${stop.eventId}`)
    if (event.rotating) throw new Error(`event ${stop.eventId} rotates and cannot be printed; show it with \`qr ${stop.eventId}\``)
    events.push({ stop, event })
  }
  return Promise.all(
    events.map(async ({ stop, event }, index) => {
      const name = {
        'zh-TW': `${route.name['zh-TW']} ${index + 1}. ${stop.name['zh-TW']}`,
        en: `${route.name.en} – ${stop.name.en}`,
        ja: `${route.name.ja}・${stop.name.ja}`,
      }
      const url = `${new URL(origin).origin}/#event=${signEventToken(signing, event.eventId)}`
      return { name, url, svg: await posterSvg({ ...route, name }, url) }
    }),
  )
}

/** One printable QR per stop. */
export async function writeRouteQrs(store: Store, route: GameRoute, origin: string, out: string, signing: ReturnType<typeof parseSigningKey>) {
  await mkdir(out, { recursive: true })
  const posters = await routePosters(store, route, origin, signing)
  for (const [index, { svg }] of posters.entries()) {
    const file = join(out, `${route.routeId}-${String(index + 1).padStart(2, '0')}`)
    await writeFile(`${file}.svg`, svg)
    await writeFile(`${file}.png`, await renderPng(svg))
  }
  console.log(`wrote ${posters.length} stops to ${out}`)
}

async function listRoutes(store: Store) {
  const routes = (await store.listRoutes()).sort((a, b) => b.createdAt - a.createdAt)
  for (const route of routes) {
    const stats = await store.getRouteStats(route.routeId)
    console.log(`${route.routeId} | ${taipei(route.startsAt)} – ${taipei(route.endsAt)} | ${route.name['zh-TW']} | completed ${stats.done ?? 0}`)
    for (const [index, stop] of route.stops.entries()) {
      console.log(`  ${index + 1}. ${stop.name['zh-TW']} (${stop.eventId}) stamps ${stats[stop.eventId] ?? 0}`)
    }
  }
  if (routes.length === 0) console.log('no routes')
}

async function listEvents(store: Store) {
  const events = (await store.listEvents()).sort((a, b) => b.createdAt - a.createdAt)
  for (const event of events) {
    const stats = await store.getEventStats(event.eventId)
    const spawns = event.spawns
      .map(({ element, family, weight }) => `${familyAt(element, family).names[0]['zh-TW']}(${element}:${family}:${weight})`)
      .join(' ')
    console.log(
      [
        event.eventId,
        event.disabled ? 'disabled' : event.rotating ? 'rotating' : 'active',
        `${taipei(event.startsAt)} – ${taipei(event.endsAt)}`,
        `Lv.${event.level} limit ${event.limit}`,
        event.name['zh-TW'],
        spawns,
        `scans ${stats.scans} participants ${stats.participants} captures ${stats.captures}`,
      ].join(' | '),
    )
  }
  if (events.length === 0) console.log('no events')
}

async function main() {
  const { values, positionals } = parseArgs({ args: process.argv.slice(2), options: OPTIONS, allowPositionals: true })
  const route = positionals[0] === 'route'
  const [command, id] = route ? positionals.slice(1) : positionals
  if (command === 'keygen') {
    const publicKey = await writeKey(required(values, 'out'), Number(values.kid))
    console.log(`public key (add to EVENT_PUBLIC_KEYS): ${publicKey}`)
    console.log(`private key written to ${resolve(required(values, 'out'))}. Put it in Secret Manager, then delete the file.`)
    return
  }
  if (command !== 'create' && command !== 'list' && command !== 'qr' && (command !== 'disable' || route)) {
    console.error(USAGE)
    process.exitCode = 2
    return
  }
  // FIRESTORE_DATABASE is ignored on purpose: a shell left pointing at production must not be enough.
  const config = { ...loadConfig(process.env), firestoreDatabase: null }
  const store = values.project ? FirestoreStore.open(values.database!, values.project) : openStore(config)
  if (route) {
    if (command === 'list') return listRoutes(store)
    if (command === 'create') {
      const created = buildRoute(values, Date.now())
      await assertValidRoute(store, created)
      await store.putRoute(created)
      console.log(`created route ${created.routeId}`)
      return
    }
    const found = id ? await store.getRoute(id) : null
    if (!found) throw new Error(`no route ${id ?? ''}`)
    const signing = parseSigningKey(process.env.EVENT_SIGNING_KEY ?? '')
    return writeRouteQrs(store, found, required(values, 'origin'), required(values, 'out'), signing)
  }
  if (command === 'create') {
    const event = buildEvent(values, Date.now())
    await store.putEvent(event)
    console.log(`created ${event.eventId}`)
    return
  }
  if (command === 'list') return listEvents(store)
  if (!id) throw new Error('an event id is required')
  const event = await store.getEvent(id)
  if (!event) throw new Error(`no event ${id}`)
  if (command === 'disable') {
    await store.putEvent({ ...event, disabled: true })
    console.log(`disabled ${id}`)
    return
  }
  const signing = parseSigningKey(process.env.EVENT_SIGNING_KEY ?? '')
  await writeQr(event, required(values, 'origin'), required(values, 'out'), signing)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main().catch((error: Error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
