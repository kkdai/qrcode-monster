/**
 * The organizer's page. It runs on the operator's own computer with their credentials; the game
 * server has no admin API. Only event, route and log documents are reachable: never a save.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import jsqr from 'jsqr'
import { PNG } from 'pngjs'
import {
  ELEMENTS,
  EVENT_EXTEND_MS,
  FAMILIES_PER_ELEMENT,
  EVENT_FAMILIES_PER_ELEMENT,
  MAX_EVENT_LIMIT,
  TAIPEI_OFFSET_MS,
  familyAt,
  familyGenome,
  type Element,
  type GameEvent,
  type GameRoute,
} from '../../shared/src/index.ts'
import { parseSigningKey, signEventToken, slotOf } from '../../server/src/events.ts'
import { assertValidRoute } from '../../server/src/routes.ts'
import type { AdminLogEntry, AdminLogStore, Store } from '../../server/src/store/types.ts'
import { buildEvent, buildRoute, parseTime, posterSvg, renderPng, routePosters, taipei, type Values } from '../event.ts'

// jsqr ships CommonJS types, which NodeNext reads as a namespace; at run time the default import is the function.
const jsQR = jsqr as unknown as typeof jsqr.default

export type AdminStore = Pick<
  Store,
  'getEvent' | 'putEvent' | 'listEvents' | 'getEventStats' | 'getRoute' | 'putRoute' | 'listRoutes' | 'getRouteStats'
> &
  AdminLogStore

export interface AdminOptions {
  store: AdminStore
  /** Null when no key was given: everything works except making QR codes. */
  signing: ReturnType<typeof parseSigningKey> | null
  /** The game address printed into QR codes. */
  origin: string
  /** The Google Cloud project whose live data this edits, or null for local files. */
  project: string | null
  port?: number
  now?: () => number
}

const BODY_LIMIT = 64 * 1024
const LOG_LIMIT = 100
const PROBE_MS = 5_000

const PAGES: Record<string, [file: string, type: string]> = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
}

class Refused extends Error {
  readonly status: number
  readonly field: string | null
  constructor(status: number, message: string, field: string | null = null) {
    super(message)
    this.status = status
    this.field = field
  }
}

/** The rules live in `buildEvent` and `assertValidRoute`; this only says them to the organizer. */
const PROBLEMS: Array<[RegExp, string | null, string]> = [
  [/^--(zh|en|ja) is required/, 'name-$1', '請填寫名稱'],
  [/^--title-(zh|en|ja) is required/, 'title-$1', '請填寫稱號'],
  [/^--(start|end) is required/, '$1', '請選擇時間'],
  [/^--reward is required/, 'reward', '請選擇獎勵家族'],
  [/^not a time/, 'start', '時間格式不正確'],
  [/^every name needs/, 'name-zh', '每個名稱（和稱號）都要 1 到 40 個字'],
  [/must start before it ends/, 'end', '結束時間要晚於開始時間'],
  [/^limit must be/, 'limit', `每人次數要是 1 到 ${MAX_EVENT_LIMIT} 的整數`],
  [/^level must be/, 'level', '等級要是 2 到 50 的整數'],
  [/^at least one spawn/, 'spawns', '至少選一個怪獸家族'],
  [/^spawn weights/, 'spawns', '機率比重要大於 0'],
  [/^no such family/, 'spawns', '沒有這個怪獸家族'],
  [/^a route has (\d+) to (\d+)/, 'stops', '路線要有 $1 到 $2 站'],
  [/^each stop needs its own event/, 'stops', '每一站要用不同的活動'],
  [/^no event/, 'stops', '有一站的活動不存在'],
]

function explain(error: Error): Refused {
  for (const [pattern, field, message] of PROBLEMS) {
    const match = pattern.exec(error.message)
    if (!match) continue
    const fill = (text: string) => text.replace(/\$(\d)/g, (_, index) => match[Number(index)]!)
    return new Refused(400, fill(message), field === null ? null : fill(field))
  }
  return new Refused(400, error.message)
}

/** `datetime-local` text in Taipei time, which `parseTime` reads back. */
const localTime = (time: number) => new Date(time + TAIPEI_OFFSET_MS).toISOString().slice(0, 16)

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '')
const record = (value: unknown) => (value && typeof value === 'object' ? (value as Record<string, unknown>) : {})
const list = (value: unknown) => (Array.isArray(value) ? value.map(record) : [])

function eventValues(body: Record<string, unknown>): Values {
  return {
    zh: text(body.zh),
    en: text(body.en),
    ja: text(body.ja),
    start: text(body.start),
    end: text(body.end),
    level: text(body.level),
    limit: text(body.limit),
    rotate: body.rotate === true,
    spawn: list(body.spawns).map((spawn) => `${text(spawn.element)}:${text(spawn.family)}:${text(spawn.weight)}`),
  } as Values
}

function routeValues(body: Record<string, unknown>): Values {
  const reward = record(body.reward)
  return {
    zh: text(body.zh),
    en: text(body.en),
    ja: text(body.ja),
    'title-zh': text(body.titleZh),
    'title-en': text(body.titleEn),
    'title-ja': text(body.titleJa),
    start: text(body.start),
    end: text(body.end),
    reward: reward.element ? `${text(reward.element)}:${text(reward.family)}` : '',
    // `|` separates the parts of a stop, so a name cannot carry one.
    stop: list(body.stops).map((stop) => [stop.eventId, stop.zh, stop.en, stop.ja].map((part) => text(part).replaceAll('|', '／')).join('|')),
  } as Values
}

function statusOf(event: GameEvent, now: number) {
  if (event.disabled) return 'disabled'
  if (now < event.startsAt) return 'upcoming'
  return now < event.endsAt ? 'running' : 'ended'
}

export function decodeQr(png: Buffer): string | null {
  const image = PNG.sync.read(png)
  return jsQR(new Uint8ClampedArray(image.data), image.width, image.height)?.data ?? null
}

/** A sprite as a PNG, drawn by the same code the game uses. */
async function familyPng(element: Element, family: number): Promise<Buffer> {
  // The sprite modules are written for the browser build, so they stay out of this type check.
  const { drawMonster } = (await import(new URL('../../client/src/sprites/monster.ts', import.meta.url).href)) as {
    drawMonster(genome: string, stage: 1): { pixels: Int32Array }
  }
  const { pixels } = drawMonster(familyGenome(element, family), 1)
  const size = Math.sqrt(pixels.length)
  const image = new PNG({ width: size, height: size })
  pixels.forEach((color, at) => {
    image.data.set(color < 0 ? [0, 0, 0, 0] : [(color >> 16) & 255, (color >> 8) & 255, color & 255, 255], at * 4)
  })
  return PNG.sync.write(image)
}

const FAMILIES = ELEMENTS.flatMap((element) =>
  Array.from({ length: FAMILIES_PER_ELEMENT + EVENT_FAMILIES_PER_ELEMENT }, (_, family) => ({
    element,
    family,
    name: familyAt(element, family).names[0]['zh-TW'],
    event: family >= FAMILIES_PER_ELEMENT,
  })),
)

export async function startAdmin(options: AdminOptions) {
  const { store, signing, project } = options
  const now = options.now ?? Date.now
  const origin = new URL(options.origin).origin
  const token = randomBytes(32).toString('base64url')
  const online = project !== null
  let port = options.port ?? 0

  const log = (action: AdminLogEntry['action'], targetId: string) => store.addAdminLog({ time: now(), action, targetId })

  function needKey() {
    if (!signing) throw new Refused(409, '沒有簽章私鑰，不能產生 QR。請用 --key 指定金鑰檔或設定 EVENT_SIGNING_KEY 後重新啟動。')
    return signing
  }

  /** Live data takes a second yes from the person, not just from the page's code path. */
  function confirmed(body: Record<string, unknown>) {
    if (online && body.confirm !== project) throw new Refused(428, `這會改到線上專案 ${project} 的資料。`)
  }

  async function eventById(id: string) {
    const event = await store.getEvent(id)
    if (!event) throw new Refused(404, '找不到這個活動')
    return event
  }

  async function routeById(id: string) {
    const route = await store.getRoute(id)
    if (!route) throw new Refused(404, '找不到這條路線')
    return route
  }

  const eventUrl = (event: GameEvent) =>
    `${origin}/#event=${signEventToken(needKey(), event.eventId, event.rotating ? slotOf(now()) : undefined)}`

  async function listEvents() {
    const events = (await store.listEvents()).sort((a, b) => b.createdAt - a.createdAt)
    return Promise.all(
      events.map(async (event) => ({
        ...event,
        start: localTime(event.startsAt),
        end: localTime(event.endsAt),
        status: statusOf(event, now()),
        started: now() >= event.startsAt,
        extendable: now() < event.endsAt + EVENT_EXTEND_MS,
        stats: await store.getEventStats(event.eventId),
      })),
    )
  }

  async function listRoutes() {
    const routes = (await store.listRoutes()).sort((a, b) => b.createdAt - a.createdAt)
    return Promise.all(
      routes.map(async (route) => ({
        ...route,
        start: localTime(route.startsAt),
        end: localTime(route.endsAt),
        stats: await store.getRouteStats(route.routeId),
      })),
    )
  }

  async function updateEvent(id: string, body: Record<string, unknown>) {
    const old = await eventById(id)
    if (now() < old.startsAt) {
      const next = { ...buildEvent(eventValues(body), old.createdAt), eventId: old.eventId, disabled: old.disabled }
      confirmed(body)
      await store.putEvent(next)
      await log('update-event', id)
      return
    }
    // Players may already hold records against a started event: only its end can move, and only later.
    const changed = Object.keys(body).filter((key) => key !== 'end' && key !== 'confirm')
    if (changed.length > 0) throw new Refused(409, '活動已經開始，只能停用或延長結束時間。')
    let endsAt: number
    try {
      endsAt = parseTime(text(body.end))
    } catch (error) {
      throw explain(error as Error)
    }
    if (!(endsAt > old.endsAt)) throw new Refused(400, '新的結束時間要比原本的晚', 'end')
    if (now() >= old.endsAt + EVENT_EXTEND_MS) throw new Refused(409, '活動結束太久，不能延長了。請用「複製一份」開新活動。')
    confirmed(body)
    await store.putEvent({ ...old, endsAt })
    await log('extend-event', id)
  }

  /** Answers the four questions an organizer should settle before printing. */
  async function checklist(event: GameEvent) {
    const items: Array<{ ok: boolean; title: string; detail: string }> = []
    const add = (ok: boolean, title: string, detail: string) => items.push({ ok, title, detail })
    const address = new URL(origin)
    const official = address.protocol === 'https:' && !['localhost', '127.0.0.1'].includes(address.hostname)

    if (signing) {
      const url = eventUrl(event)
      const readable = decodeQr(await renderPng(await posterSvg(event, url))) === url
      add(readable, 'QR 掃得出來', readable ? '海報上的 QR 解出來和預期的網址一樣。' : 'QR 解不出來，請不要列印。')
    } else {
      add(false, 'QR 掃得出來', '沒有私鑰，無法產生 QR 來檢查。')
    }

    add(official, 'QR 裡是正式網址', official ? origin : `目前是 ${origin}，只能測試用。正式活動請用 --origin https://正式網址 重新啟動。`)

    const howToCheck =
      `請到 Cloud Run 主控台看服務的環境變數 EVENT_PUBLIC_KEYS，或執行 ` +
      `gcloud run services describe qrcode-monster --region asia-east1 --project ${project ?? '你的專案'}，確認裡面有和私鑰同一組的公鑰。`
    if (!signing) {
      add(false, '遊戲伺服器認得這把鑰匙', `沒有私鑰，無法檢查。${howToCheck}`)
    } else {
      // A long-expired slot is refused either way, so the question costs no scan and writes nothing.
      let answer: string | null = null
      try {
        const response = await fetch(`${origin}/api/event/peek`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ token: signEventToken(signing, event.eventId, 0) }),
          redirect: 'error',
          signal: AbortSignal.timeout(PROBE_MS),
        })
        answer = text(record(await response.json()).error)
      } catch {
        answer = null
      }
      // Any reason other than "invalid" means the signature passed and the server found this event.
      const known = ['event_expired', 'event_not_started', 'event_ended', 'event_disabled'].includes(answer ?? '')
      add(
        known,
        '遊戲伺服器認得這把鑰匙',
        known
          ? `${origin} 驗得過簽章，也讀得到這個活動。`
          : answer === 'event_invalid'
            ? `${origin} 不認這個活動：公鑰沒設定、和私鑰不成對，或遊戲讀的不是同一份資料。${howToCheck}`
            : `連不上 ${origin}，讀不到。${howToCheck}`,
      )
    }

    const timeOk = event.startsAt < event.endsAt && now() < event.endsAt && !event.disabled
    add(
      timeOk,
      '時間和狀態',
      event.disabled ? '這個活動已停用。' : now() >= event.endsAt ? '這個活動已經結束。' : `${taipei(event.startsAt)} 到 ${taipei(event.endsAt)}（台北時間）`,
    )
    return items
  }

  type Reply = { status?: number; type?: string; body: string | Buffer }
  const json = (value: unknown, status = 200): Reply => ({ status, type: 'application/json; charset=utf-8', body: JSON.stringify(value) })

  async function api(method: string, path: string, body: Record<string, unknown>): Promise<Reply> {
    const route = `${method} ${path}`
    if (route === 'GET /api/meta') return json({ project, origin, canSign: signing !== null, maxLimit: MAX_EVENT_LIMIT, families: FAMILIES, now: localTime(now()) })
    if (route === 'GET /api/events') return json(await listEvents())
    if (route === 'GET /api/routes') return json(await listRoutes())
    if (route === 'GET /api/log') return json((await store.listAdminLog(LOG_LIMIT)).map((entry) => ({ ...entry, at: localTime(entry.time) })))

    const art = /^GET \/api\/art\/(fire|water|electric|wood)\/(\d{1,2})$/.exec(route)
    if (art && Number(art[2]) < FAMILIES_PER_ELEMENT + EVENT_FAMILIES_PER_ELEMENT) {
      return { type: 'image/png', body: await familyPng(art[1] as Element, Number(art[2])) }
    }

    if (route === 'POST /api/check') {
      try {
        buildEvent(eventValues(body), now())
      } catch (error) {
        const { message, field } = explain(error as Error)
        return json({ error: message, field })
      }
      return json({})
    }
    if (route === 'POST /api/events') {
      let event: GameEvent
      try {
        event = buildEvent(eventValues(body), now())
      } catch (error) {
        throw explain(error as Error)
      }
      confirmed(body)
      await store.putEvent(event)
      await log('create-event', event.eventId)
      return json({ eventId: event.eventId }, 201)
    }
    if (route === 'POST /api/routes') {
      let created: GameRoute
      try {
        created = buildRoute(routeValues(body), now())
        await assertValidRoute(store, created)
      } catch (error) {
        throw explain(error as Error)
      }
      confirmed(body)
      await store.putRoute(created)
      await log('create-route', created.routeId)
      return json({ routeId: created.routeId }, 201)
    }

    const one = /^(GET|POST) \/api\/events\/([0-9a-f]{16})(?:\/(disable|qr|live|check))?$/.exec(route)
    if (one) {
      const [, verb, id, action] = one as unknown as [string, string, string, string | undefined]
      if (verb === 'POST' && !action) {
        await updateEvent(id, body)
        return json({})
      }
      if (verb === 'POST' && action === 'disable') {
        const event = await eventById(id)
        confirmed(body)
        await store.putEvent({ ...event, disabled: true })
        await log('disable-event', id)
        return json({})
      }
      if (verb === 'POST' && action === 'qr') {
        const event = await eventById(id)
        // A printed copy of a rotating code would be refused at the venue.
        if (event.rotating && body.format !== 'live') throw new Refused(409, '輪替活動不能下載或列印，請用「現場輪替畫面」。')
        const svg = await posterSvg(event, eventUrl(event))
        await log('export-qr', id)
        return body.format === 'png' ? { type: 'image/png', body: await renderPng(svg) } : { type: 'image/svg+xml', body: svg }
      }
      if (verb === 'GET' && action === 'live') {
        const event = await eventById(id)
        if (!event.rotating) throw new Refused(409, '這個活動不是輪替活動')
        if (event.disabled || now() >= event.endsAt) throw new Refused(409, '活動已停用或結束')
        return { type: 'image/svg+xml', body: await posterSvg(event, eventUrl(event)) }
      }
      if (verb === 'GET' && action === 'check') return json(await checklist(await eventById(id)))
    }

    const routeQr = /^POST \/api\/routes\/([0-9a-f]{16})\/qr$/.exec(route)
    if (routeQr) {
      const found = await routeById(routeQr[1]!)
      let posters
      try {
        posters = await routePosters(store, found, origin, needKey())
      } catch (error) {
        if (error instanceof Refused) throw error
        throw new Refused(409, /rotates/.test((error as Error).message) ? '路線裡有輪替活動，不能整條列印。' : '有一站的活動不存在。')
      }
      await log('export-qr', found.routeId)
      return json(posters.map(({ name, svg }) => ({ name: name['zh-TW'], svg })))
    }

    throw new Refused(404, '沒有這個功能')
  }

  async function readBody(req: IncomingMessage) {
    if (!req.headers['content-type']?.startsWith('application/json')) throw new Refused(415, 'JSON only')
    let size = 0
    const chunks: Buffer[] = []
    for await (const chunk of req) {
      size += (chunk as Buffer).length
      if (size > BODY_LIMIT) throw new Refused(413, '資料太大')
      chunks.push(chunk as Buffer)
    }
    try {
      return record(JSON.parse(Buffer.concat(chunks).toString('utf8')))
    } catch {
      throw new Refused(400, '資料格式不正確')
    }
  }

  function authorized(req: IncomingMessage) {
    const given = Buffer.from(req.headers.authorization ?? '')
    const expected = Buffer.from(`Bearer ${token}`)
    return given.length === expected.length && timingSafeEqual(given, expected)
  }

  async function handle(req: IncomingMessage): Promise<Reply> {
    const own = `127.0.0.1:${port}`
    // A rebound DNS name reaches this socket but still carries its own Host.
    if (req.headers.host !== own) throw new Refused(421, 'wrong host')
    const from = req.headers.origin
    if (from !== undefined && from !== `http://${own}`) throw new Refused(403, 'wrong origin')
    const method = req.method ?? 'GET'
    if (method !== 'GET' && method !== 'POST') throw new Refused(405, 'method not allowed')
    if (method === 'POST' && from === undefined) throw new Refused(403, 'wrong origin')
    const path = (req.url ?? '/').split('?')[0]!
    // The page itself holds no data; its token arrives in the fragment, which never reaches here.
    const page = method === 'GET' ? PAGES[path] : undefined
    if (page) return { type: page[1], body: await readFile(fileURLToPath(new URL(page[0], import.meta.url))) }
    if (!authorized(req)) throw new Refused(401, '連結已失效，請用啟動時印出的完整網址開啟。')
    return api(method, path, method === 'POST' ? await readBody(req) : {})
  }

  function send(res: ServerResponse, reply: Reply) {
    res.writeHead(reply.status ?? 200, {
      'content-type': reply.type ?? 'text/plain',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    })
    res.end(reply.body)
  }

  const server = createServer((req, res) => {
    void handle(req).then(
      (reply) => send(res, reply),
      (error: Error) => {
        if (error instanceof Refused) return send(res, json({ error: error.message, field: error.field }, error.status))
        // Store and credential errors help the operator and carry neither the key nor the token.
        console.error(error.message)
        send(res, json({ error: '發生錯誤，詳情看啟動管理頁的終端機。' }, 500))
      },
    )
  })
  // Loopback only: nobody else on the network can reach the page.
  await new Promise<void>((done, fail) => server.once('error', fail).listen(port, '127.0.0.1', done))
  port = (server.address() as AddressInfo).port

  return {
    url: `http://127.0.0.1:${port}/#${token}`,
    base: `http://127.0.0.1:${port}`,
    token,
    close: () =>
      new Promise<void>((done) => {
        server.close(() => done())
        server.closeAllConnections()
      }),
  }
}
