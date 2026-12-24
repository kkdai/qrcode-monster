import type { IncomingMessage, Server } from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'
import type { ErrorCode, ServerMessage } from '@qrm/shared'
import { authenticate } from './auth.ts'
import type { Config } from './config.ts'
import { GameError } from './errors.ts'
import type { Connection, Hub } from './hub.ts'
import { createLimiter } from './limit.ts'
import type { Store } from './store/types.ts'
import { parseClientMessage } from './validate.ts'

export const MAX_MESSAGE_BYTES = 4096

export function attachWebSocket(server: Server, config: Config, store: Store, hub: Hub) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES })
  const perIp = new Map<string, number>()

  const ipOf = (request: IncomingMessage) => {
    const forwarded = config.trustProxy ? request.headers['x-forwarded-for']?.toString().split(',').pop()?.trim() : null
    return forwarded || request.socket.remoteAddress || ''
  }

  server.on('upgrade', (request, socket, head) => {
    const ip = ipOf(request)
    if (request.url !== '/ws' || (perIp.get(ip) ?? 0) >= config.wsConnectionsPerIp) return socket.destroy()
    wss.handleUpgrade(request, socket, head, (ws) => accept(ws, ip))
  })

  const alive = new WeakSet<WebSocket>()
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.delete(ws)) ws.terminate()
      else ws.ping()
    }
  }, config.pingMs)

  function accept(ws: WebSocket, ip: string) {
    perIp.set(ip, (perIp.get(ip) ?? 0) + 1)
    alive.add(ws)
    const allow = createLimiter(config.wsMessagesPerSecond, 1000, config.now)
    const send = (message: ServerMessage) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message))
    }
    const fail = (code: ErrorCode, monsters?: string[]) =>
      send({ type: 'error', code, ...(monsters && monsters.length > 0 ? { monsters } : {}) })
    const connection: Connection = {
      send,
      close: () => ws.close(4000, 'replaced'),
      open: () => ws.readyState === ws.OPEN,
    }
    const authTimer = setTimeout(() => ws.close(4001, 'unauthorized'), config.authMs)
    let playerId: string | null = null
    let queue = Promise.resolve()

    const handle = async (raw: string) => {
      const message = parseClientMessage(raw)
      if (message.type === 'auth') {
        if (playerId) throw new GameError('bad_request')
        const player = await authenticate(store, message.token)
        if (ws.readyState !== ws.OPEN) return
        clearTimeout(authTimer)
        if (await hub.attach(player.id, connection, player.tokenHash)) playerId = player.id
        return
      }
      if (!playerId) throw new GameError('unauthorized')
      return hub.handle(playerId, message)
    }

    ws.on('pong', () => alive.add(ws))
    // Oversized or malformed frames surface here; ws closes the socket itself.
    ws.on('error', () => {})
    ws.on('message', (data) => {
      if (!allow('messages')) return fail('rate_limited')
      const raw = data.toString()
      queue = queue.then(() =>
        handle(raw).catch((error) => {
          if (!(error instanceof GameError)) console.error(error)
          fail(error instanceof GameError ? error.code : 'server_error', error instanceof GameError ? error.monsters : undefined)
        }),
      )
    })
    ws.on('close', () => {
      clearTimeout(authTimer)
      const open = perIp.get(ip)! - 1
      if (open === 0) perIp.delete(ip)
      else perIp.set(ip, open)
      queue = queue.then(() => {
        if (playerId) hub.detach(playerId, connection)
      })
    })
  }

  return () => {
    clearInterval(heartbeat)
    for (const ws of wss.clients) ws.terminate()
    wss.close()
  }
}
