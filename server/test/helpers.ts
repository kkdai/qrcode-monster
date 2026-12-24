import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import WebSocket from 'ws'
import type {
  ClientMessage,
  CreatePlayerResponse,
  PlayerSave,
  ServerMessage,
  StarterId,
} from '../../shared/src/index.ts'
import { startServer } from '../src/app.ts'
import { loadConfig, type Config } from '../src/config.ts'
import { FileStore } from '../src/store/file.ts'
import type { Store } from '../src/store/types.ts'

export type Of<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>

export async function testServer(overrides: Partial<Config> = {}, wrapStore?: (store: Store) => Store) {
  const dataDir = await mkdtemp(join(tmpdir(), 'qrm-'))
  const config: Config = { ...loadConfig({}), port: 0, dataDir, seed: 1, createPerHour: 1000, ...overrides }
  const baseStore = new FileStore(dataDir)
  const store = wrapStore ? wrapStore(baseStore) : baseStore
  const server = await startServer(config, store)
  const base = `http://localhost:${server.port}`
  const clients: Client[] = []

  async function call(method: string, path: string, token?: string, body?: unknown) {
    const response = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    })
    return { status: response.status, body: (await response.json()) as any }
  }

  async function createPlayer(name = 'Mei', starter: StarterId = 'fire') {
    const { body } = await call('POST', '/api/players', undefined, { name, starter })
    const { token, player } = body as CreatePlayerResponse
    return { token, id: player.id, player }
  }

  /** Writes the save directly, to set up states that would take many battles to reach. */
  const edit = (id: string, change: (save: PlayerSave) => void) => store.update(id, change)

  async function connect(token: string) {
    const client = await Client.open(`ws://localhost:${server.port}/ws`)
    clients.push(client)
    client.send({ type: 'auth', token })
    return client
  }

  return {
    shutdown: () => server.close(),
    call,
    createPlayer,
    connect,
    edit,
    store,
    stats: server.stats,
    dataDir,
    base,
    async stop() {
      for (const client of clients) client.close()
      await server.close().catch(() => {})
      await rm(dataDir, { recursive: true, force: true })
    },
  }
}

export class Client {
  readonly log: ServerMessage[] = []
  private readonly socket: WebSocket
  private cursor = 0
  private wake: () => void = () => {}

  private constructor(socket: WebSocket) {
    this.socket = socket
    socket.on('message', (data) => {
      this.log.push(JSON.parse(data.toString()))
      this.wake()
    })
  }

  static open(url: string) {
    const socket = new WebSocket(url)
    return new Promise<Client>((done, fail) => {
      socket.once('open', () => done(new Client(socket)))
      socket.once('error', fail)
    })
  }

  send(message: ClientMessage) {
    this.socket.send(JSON.stringify(message))
  }

  /** The next unread message of this type. Earlier unread messages are skipped. */
  async next<T extends ServerMessage['type']>(type: T, timeoutMs = 3000): Promise<Of<T>> {
    const deadline = Date.now() + timeoutMs
    for (;;) {
      while (this.cursor < this.log.length) {
        const message = this.log[this.cursor++]!
        if (message.type === type) return message as Of<T>
      }
      if (Date.now() > deadline) throw new Error(`no ${type}; got ${JSON.stringify(this.log.slice(-3))}`)
      await new Promise<void>((done) => {
        this.wake = done
        setTimeout(done, 20)
      })
    }
  }

  close() {
    this.socket.close()
  }

  get closeCode() {
    return new Promise<number>((done) => this.socket.once('close', done))
  }

  get closed() {
    return new Promise<void>((done) => {
      if (this.socket.readyState === WebSocket.CLOSED) done()
      else this.socket.once('close', () => done())
    })
  }
}
