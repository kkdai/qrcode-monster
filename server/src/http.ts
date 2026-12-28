import { randomUUID } from 'node:crypto'
import { join, sep } from 'node:path'
import compression from 'compression'
import express, { type ErrorRequestHandler, type Request } from 'express'
import type {
  ApplyPresetResponse,
  BackupResponse,
  CardResponse,
  ConfigResponse,
  CreatePlayerResponse,
  DexClaimResponse,
  ErrorCode,
  EventPreview,
  FriendScanResponse,
  FriendsResponse,
  MyCardResponse,
  PlayerResponse,
  PlayerSave,
  RaidClaimResponse,
  RaidResponse,
  ReleaseResponse,
  RestoreResponse,
  RoutesResponse,
  SeasonClaimResponse,
  SeasonResponse,
  FestivalResponse,
} from '@qrm/shared'
import { authenticate, hashSecret, issueBackup, issueCredentials, sameHash } from './auth.ts'
import { ackDefense, ensureCard, fileCardReport, lookupCard, rotateCard, setCardPaused, unblockAll } from './cards.ts'
import { blockAndRemoveFriend, listFriends, removeFriend, scanCardForFriend, setAcceptInvites } from './friends.ts'
import type { Config } from './config.ts'
import { GameError } from './errors.ts'
import { Events } from './events.ts'
import {
  applyPreset,
  bondWithBuddy,
  buy,
  chooseMoves,
  claimDexMilestones,
  clearPreset,
  craft,
  equip,
  heal,
  newPlayer,
  publicPlayer,
  release,
  releaseMany,
  rename,
  renamePreset,
  savePreset,
  setBuddy,
  setLocked,
  setOrigin,
  setParty,
} from './game.ts'
import type { Hub } from './hub.ts'
import { festivalFor, routesFor } from './routes.ts'
import { createLimiter } from './limit.ts'
import { RaidCoordinator } from './raid.ts'
import { SeasonSettler, claimSeasonReward, seasonStatusFor } from './season.ts'
import { noopStats, type Stats } from './stats.ts'
import type { Store } from './store/types.ts'
import {
  parseBatchRelease,
  parseBondAction,
  parseBuddy,
  parseCardPause,
  parseCardReport,
  parseCraft,
  parseCreatePlayer,
  parseDefenseAck,
  parseEquip,
  parseEventPeek,
  parseFriendHandle,
  parseFriendSettings,
  parseFriendsQuery,
  parseLock,
  parseMoves,
  parseNickname,
  parseOrigin,
  parseParty,
  parsePresetName,
  parsePresetSave,
  parsePresetSlot,
  parsePurchase,
  parseRestore,
} from './validate.ts'

const STATUS: Partial<Record<ErrorCode, number>> = {
  unauthorized: 401,
  not_found: 404,
  in_battle: 409,
  rate_limited: 429,
  server_error: 500,
}

const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    // The page shell and the DOM overlays style elements inline.
    "style-src 'self' 'unsafe-inline'",
    // Phaser loads textures, audio and files through blob and data URLs.
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "font-src 'self' data:",
    // 'self' also covers the same-origin WebSocket.
    "connect-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
}

/** Vite puts a content hash in every filename under assets/, so only those never change. */
function serveClient(clientDir: string) {
  const hashed = join(clientDir, 'assets') + sep
  return express.static(clientDir, {
    setHeaders(res, path) {
      res.setHeader('Cache-Control', path.startsWith(hashed) ? 'public, max-age=31536000, immutable' : 'no-cache')
    },
  })
}

export function createHttp(
  config: Config,
  store: Store,
  hub: Hub,
  stats: Stats = noopStats,
  raid?: RaidCoordinator,
  events?: Events,
  seasonSettler?: SeasonSettler,
) {
  const eventPasses = events ?? new Events(store, config.eventPublicKeys, config.now)
  const raidCoordinator = raid ?? new RaidCoordinator({ store, flushMs: 0, now: config.now })
  const app = express()
  app.disable('x-powered-by')
  if (config.trustProxy) app.set('trust proxy', 1)

  app.use((_req, res, next) => {
    res.set(SECURITY_HEADERS)
    next()
  })

  const requests = createLimiter(config.requestsPerMinute, 60_000, config.now)
  const creations = createLimiter(config.createPerHour, 3_600_000, config.now)
  const restores = createLimiter(config.restorePerHour, 3_600_000, config.now)
  const cardLookups = createLimiter(config.cardLookupPerMinute, 60_000, config.now)
  const cardReports = createLimiter(config.cardReportPerHour, 3_600_000, config.now)
  const friendLists = createLimiter(config.friendListPerMinute, 60_000, config.now)
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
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
    const now = config.now()
    const player = newPlayer({ id, tokenHash, name, starter, monsterId: randomUUID(), now })
    await store.create(player)
    stats.record({ newPlayers: 1 }, now)
    const body: CreatePlayerResponse = { token, player: publicPlayer(player) }
    res.status(201).json(body)
  })

  app.get('/api/me', async (req, res) => {
    res.json({ player: publicPlayer(await signedIn(req)) })
  })
  app.post('/api/backup', async (req, res) => {
    const { id } = await signedIn(req)
    const { card, backupHash } = issueBackup(id)
    const player = await store.update(id, (draft) => {
      draft.backupHash = backupHash
      return publicPlayer(draft)
    })
    stats.record({ backups: 1 }, config.now())
    res.json({ card, player } satisfies BackupResponse)
  })
  app.post('/api/restore', async (req, res) => {
    if (!restores(req.ip ?? '')) throw new GameError('rate_limited')
    const { id, code, secret } = parseRestore(req.body)
    const codeHash = hashSecret(code)
    const secretHash = hashSecret(secret)
    let result: { response: RestoreResponse; rotated: boolean }
    try {
      result = await store.update(id, (draft) => {
        if (sameHash(draft.tokenHash, secretHash)) {
          return { response: { token: `${id}.${secret}`, player: publicPlayer(draft) }, rotated: false }
        }
        if (!draft.backupHash || !sameHash(draft.backupHash, codeHash)) {
          throw new GameError('backup_invalid')
        }
        draft.tokenHash = secretHash
        delete draft.backupHash
        return { response: { token: `${id}.${secret}`, player: publicPlayer(draft) }, rotated: true }
      })
    } catch (error) {
      if (error instanceof GameError && error.code === 'not_found') throw new GameError('backup_invalid')
      throw error
    }
    if (result.rotated) stats.record({ restores: 1 }, config.now())
    hub.kick(id, secretHash)
    res.json(result.response)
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
  app.post('/api/gear/craft', async (req, res) => {
    res.json(await townAction(req, (draft) => {
      const { gear, owned } = parseCraft(req.body)
      craft(draft, gear, owned)
    }))
  })
  app.post('/api/monsters/:id/gear', async (req, res) => {
    res.json(await townAction(req, (draft) => equip(draft, req.params.id, parseEquip(req.body))))
  })
  app.post('/api/monsters/:id/moves', async (req, res) => {
    res.json(await townAction(req, (draft) => chooseMoves(draft, req.params.id, parseMoves(req.body))))
  })
  app.post('/api/party', async (req, res) => {
    res.json(await townAction(req, (draft) => setParty(draft, parseParty(req.body))))
  })
  app.post('/api/buddy', async (req, res) => {
    res.json(await townAction(req, (draft) => setBuddy(draft, parseBuddy(req.body))))
  })
  app.post('/api/monsters/:id/nickname', async (req, res) => {
    res.json(await townAction(req, (draft) => rename(draft, req.params.id, parseNickname(req.body))))
  })
  app.post('/api/monsters/:id/origin', async (req, res) => {
    res.json(await townAction(req, (draft) => setOrigin(draft, req.params.id, parseOrigin(req.body))))
  })
  app.post('/api/monsters/:id/bond', async (req, res) => {
    res.json(
      await townAction(req, (draft) => {
        bondWithBuddy(draft, req.params.id, parseBondAction(req.body), config.now())
      }),
    )
  })
  app.post('/api/monsters/:id/lock', async (req, res) => {
    res.json(await townAction(req, (draft) => setLocked(draft, req.params.id, parseLock(req.body))))
  })
  app.post('/api/monsters/release', async (req, res) => {
    const { id } = await signedIn(req)
    const ids = parseBatchRelease(req.body)
    const body: ReleaseResponse = await store.update(id, (draft) => {
      if (hub.inBattle(id)) throw new GameError('in_battle')
      const shards = releaseMany(draft, ids)
      return { player: publicPlayer(draft), released: ids.length, shards }
    })
    res.json(body)
  })
  app.post('/api/monsters/:id/release', async (req, res) => {
    const { id } = await signedIn(req)
    const body: ReleaseResponse = await store.update(id, (draft) => {
      if (hub.inBattle(id)) throw new GameError('in_battle')
      const shards = release(draft, req.params.id)
      return { player: publicPlayer(draft), released: 1, shards }
    })
    res.json(body)
  })
  app.post('/api/presets/:slot/save', async (req, res) => {
    res.json(
      await townAction(req, (draft) => {
        const slot = parsePresetSlot(req.params.slot)
        const { name } = parsePresetSave(req.body)
        savePreset(draft, slot, name)
      }),
    )
  })
  app.post('/api/presets/:slot/rename', async (req, res) => {
    res.json(
      await townAction(req, (draft) => {
        const slot = parsePresetSlot(req.params.slot)
        renamePreset(draft, slot, parsePresetName(req.body))
      }),
    )
  })
  app.post('/api/presets/:slot/clear', async (req, res) => {
    res.json(await townAction(req, (draft) => clearPreset(draft, parsePresetSlot(req.params.slot))))
  })
  app.post('/api/presets/:slot/apply', async (req, res) => {
    const { id } = await signedIn(req)
    const slot = parsePresetSlot(req.params.slot)
    const body: ApplyPresetResponse = await store.update(id, (draft) => {
      if (hub.inBattle(id)) throw new GameError('in_battle')
      const { missing } = applyPreset(draft, slot)
      return { player: publicPlayer(draft), missing }
    })
    res.json(body)
  })
  app.post('/api/dex/claim', async (req, res) => {
    const { id } = await signedIn(req)
    const body: DexClaimResponse = await store.update(id, (draft) => {
      if (hub.inBattle(id)) throw new GameError('in_battle')
      const reward = claimDexMilestones(draft)
      return { player: publicPlayer(draft), reward }
    })
    res.json(body)
  })

  // Trainer cards & clone challenge metadata (never exposes playerId or save data of others).
  app.post('/api/card', async (req, res) => {
    const { id } = await signedIn(req)
    res.json((await ensureCard(store, id)) satisfies MyCardResponse)
  })
  app.post('/api/card/rotate', async (req, res) => {
    const { id } = await signedIn(req)
    res.json((await rotateCard(store, id)) satisfies MyCardResponse)
  })
  app.post('/api/card/pause', async (req, res) => {
    const { id } = await signedIn(req)
    const paused = parseCardPause(req.body)
    const player = await store.update(id, (draft) => {
      setCardPaused(draft, paused)
      return publicPlayer(draft)
    })
    res.json({ player } satisfies PlayerResponse)
  })
  app.post('/api/card/defense/ack', async (req, res) => {
    const { id } = await signedIn(req)
    const seen = parseDefenseAck(req.body)
    const player = await store.update(id, (draft) => {
      ackDefense(draft, seen)
      return publicPlayer(draft)
    })
    res.json({ player } satisfies PlayerResponse)
  })
  app.post('/api/card/unblock-all', async (req, res) => {
    const { id } = await signedIn(req)
    const player = await store.update(id, (draft) => {
      unblockAll(draft)
      return publicPlayer(draft)
    })
    res.json({ player } satisfies PlayerResponse)
  })
  app.get('/api/cards/:cardId', async (req, res) => {
    const viewer = await signedIn(req)
    if (!cardLookups(viewer.id)) throw new GameError('rate_limited')
    const { card } = await lookupCard(store, viewer, req.params.cardId)
    res.json({ card } satisfies CardResponse)
  })
  app.post('/api/cards/:cardId/report', async (req, res) => {
    const reporter = await signedIn(req)
    if (!cardReports(reporter.id)) throw new GameError('rate_limited')
    const reason = parseCardReport(req.body)
    await fileCardReport(store, reporter, req.params.cardId, reason, config.now())
    res.json({ ok: true })
  })
  app.post('/api/cards/:cardId/block', async (req, res) => {
    const viewer = await signedIn(req)
    if (!cardLookups(viewer.id)) throw new GameError('rate_limited')
    const { owner } = await lookupCard(store, viewer, req.params.cardId)
    if (owner.id === viewer.id) throw new GameError('card_unavailable')
    const player = await blockAndRemoveFriend(store, viewer.id, owner.id)
    res.json({ player } satisfies PlayerResponse)
  })
  app.post('/api/cards/:cardId/friend', async (req, res) => {
    const viewer = await signedIn(req)
    if (!cardLookups(viewer.id)) throw new GameError('rate_limited')
    const result = await scanCardForFriend(store, viewer.id, req.params.cardId, config.now())
    res.json(result satisfies FriendScanResponse)
  })
  app.get('/api/friends', async (req, res) => {
    const viewer = await signedIn(req)
    if (!friendLists(viewer.id)) throw new GameError('rate_limited')
    const query = parseFriendsQuery(req.query as Record<string, unknown>)
    res.json((await listFriends(store, viewer, query)) satisfies FriendsResponse)
  })
  app.post('/api/friends/settings', async (req, res) => {
    const { id } = await signedIn(req)
    const acceptInvites = parseFriendSettings(req.body)
    const player = await store.update(id, (draft) => {
      setAcceptInvites(draft, acceptInvites)
      return publicPlayer(draft)
    })
    res.json({ player } satisfies PlayerResponse)
  })
  app.post('/api/friends/:handle/remove', async (req, res) => {
    const { id } = await signedIn(req)
    const handle = parseFriendHandle(req.params.handle)
    const player = await removeFriend(store, id, handle)
    res.json({ player } satisfies PlayerResponse)
  })
  app.get('/api/raid', async (req, res) => {
    const viewer = await signedIn(req)
    res.json({ raid: await raidCoordinator.statusFor(viewer, config.now()) } satisfies RaidResponse)
  })
  app.post('/api/raid/claim', async (req, res) => {
    const { id } = await signedIn(req)
    res.json((await raidCoordinator.claimReward(id, config.now())) satisfies RaidClaimResponse)
  })
  // Open to visitors without a save, so a rotating QR does not expire while they make one.
  app.post('/api/event/peek', async (req, res) => {
    const viewer = req.get('authorization') ? await signedIn(req) : null
    res.json((await eventPasses.peek(parseEventPeek(req.body), viewer)) satisfies EventPreview)
  })
  app.get('/api/config', (_req, res) => {
    res.json({ origins: config.officialOrigins } satisfies ConfigResponse)
  })
  app.get('/api/routes', async (req, res) => {
    const player = await signedIn(req)
    res.json((await routesFor(store, player, config.now())) satisfies RoutesResponse)
  })
  app.get('/api/festival', async (req, res) => {
    const player = await signedIn(req)
    res.json({ festival: festivalFor(player, config.now()) } satisfies FestivalResponse)
  })
  app.get('/api/season', async (req, res) => {
    const viewer = await signedIn(req)
    if (seasonSettler) await seasonSettler.replayFromSave(viewer)
    const fresh = (await store.get(viewer.id)) ?? viewer
    res.json({ season: seasonStatusFor(fresh, config.now()) } satisfies SeasonResponse)
  })
  app.post('/api/season/claim', async (req, res) => {
    const viewer = await signedIn(req)
    const { id } = viewer
    if (seasonSettler) await seasonSettler.replayFromSave(viewer)
    res.json((await claimSeasonReward(store, id, config.now())) satisfies SeasonClaimResponse)
  })
  app.use('/api', () => {
    throw new GameError('not_found')
  })

  // Cloud Run does not compress responses itself. Only the public client files need it.
  if (config.clientDir) app.use(compression(), serveClient(config.clientDir))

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
