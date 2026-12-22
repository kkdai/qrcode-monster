import { randomUUID } from 'node:crypto'
import express, { type ErrorRequestHandler, type Request } from 'express'
import type { CreatePlayerResponse, ErrorCode, PlayerResponse, PlayerSave } from '@qrm/shared'
import { authenticate, issueCredentials } from './auth.ts'
import type { Config } from './config.ts'
import { GameError } from './errors.ts'
import { buy, heal, newPlayer, publicPlayer, release, rename, setParty } from './game.ts'
import type { Hub } from './hub.ts'
import { createLimiter } from './limit.ts'
import type { Store } from './store/types.ts'
import { parseCreatePlayer, parseNickname, parseParty, parsePurchase } from './validate.ts'

const STATUS: Partial<Record<ErrorCode, number>> = {
  unauthorized: 401,
  not_found: 404,
  in_battle: 409,
  rate_limited: 429,
  server_error: 500,
}

export function createHttp(config: Config, store: Store, hub: Hub) {
  const app = express()
  app.disable('x-powered-by')
  if (config.trustProxy) app.set('trust proxy', 1)

  const requests = createLimiter(config.requestsPerMinute, 60_000, config.now)
  const creations = createLimiter(config.createPerHour, 3_600_000, config.now)
  app.use('/api', (req, _res, next) => {
    if (!requests(req.ip ?? '')) throw new GameError('rate_limited')
    next()
  })
  app.use('/api', express.json({ limit: '4kb' }))

  const signedIn = (req: Request) => authenticate(store, req.get('authorization')?.replace(/^Bearer /, '') ?? '')

  /** A save change that is refused while a battle holds the player's party and items. */
  const townAction = async (req: Request, change: (draft: PlayerSave) => void): Promise<PlayerResponse> => {
    const { id } = await signedIn(req)
    return store.update(id, (draft) => {
      if (hub.inBattle(id)) throw new GameError('in_battle')
      change(draft)
      return { player: publicPlayer(draft) }
    })
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true })
  })

  app.post('/api/players', async (req, res) => {
    const { name, starter } = parseCreatePlayer(req.body)
    if (!creations(req.ip ?? '')) throw new GameError('rate_limited')
    const { id, token, tokenHash } = issueCredentials()
    const player = newPlayer({ id, tokenHash, name, starter, monsterId: randomUUID(), now: config.now() })
    await store.create(player)
    const body: CreatePlayerResponse = { token, player: publicPlayer(player) }
    res.status(201).json(body)
  })

  app.get('/api/me', async (req, res) => {
    res.json({ player: publicPlayer(await signedIn(req)) })
  })
  app.post('/api/heal', async (req, res) => {
    res.json(await townAction(req, heal))
  })
  app.post('/api/shop', async (req, res) => {
    res.json(await townAction(req, (draft) => {
      const { item, qty } = parsePurchase(req.body)
      buy(draft, item, qty)
    }))
  })
  app.post('/api/party', async (req, res) => {
    res.json(await townAction(req, (draft) => setParty(draft, parseParty(req.body))))
  })
  app.post('/api/monsters/:id/nickname', async (req, res) => {
    res.json(await townAction(req, (draft) => rename(draft, req.params.id, parseNickname(req.body))))
  })
  app.post('/api/monsters/:id/release', async (req, res) => {
    res.json(await townAction(req, (draft) => release(draft, req.params.id)))
  })
  app.use('/api', () => {
    throw new GameError('not_found')
  })

  if (config.clientDir) app.use(express.static(config.clientDir))

  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    // body-parser errors carry a 4xx status and may quote the request body, so they are not logged.
    const clientFault = typeof error.status === 'number' && error.status < 500
    const code: ErrorCode = error instanceof GameError ? error.code : clientFault ? 'bad_request' : 'server_error'
    if (code === 'server_error') console.error(error)
    res.status(STATUS[code] ?? 400).json({ error: code })
  }
  app.use(onError)
  return app
}
