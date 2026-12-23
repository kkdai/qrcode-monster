import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import WebSocket from 'ws'
import { afterEach, describe, expect, it } from 'vitest'
import { testServer } from './helpers.ts'

let server: Awaited<ReturnType<typeof testServer>> | undefined
let child: ChildProcess | undefined
let temp: string | undefined
afterEach(async () => {
  await server?.stop()
  child?.kill('SIGKILL')
  if (temp) await rm(temp, { recursive: true, force: true })
  server = child = temp = undefined
})

async function withClient() {
  temp = await mkdtemp(join(tmpdir(), 'qrm-client-'))
  await mkdir(join(temp, 'assets'))
  await writeFile(join(temp, 'index.html'), '<!doctype html>')
  await writeFile(join(temp, 'assets', 'index-Ab12Cd34.js'), '')
  server = await testServer({ clientDir: temp })
  return (path: string) => fetch(server!.base + path)
}

describe('response headers', () => {
  it('protects every response while allowing what the game needs', async () => {
    const get = await withClient()
    for (const path of ['/', '/assets/index-Ab12Cd34.js', '/api/health', '/api/nope']) {
      const { headers } = await get(path)
      const csp = headers.get('content-security-policy')!
      expect(csp).toContain("default-src 'self'")
      expect(csp).toContain("script-src 'self';")
      expect(csp).toContain("img-src 'self' data: blob:")
      expect(csp).toContain("connect-src 'self' data: blob:")
      expect(csp).toContain("frame-ancestors 'none'")
      expect(headers.get('permissions-policy')).toContain('camera=(self)')
      expect(headers.get('x-content-type-options')).toBe('nosniff')
      expect(headers.get('referrer-policy')).toBe('no-referrer')
      expect(headers.get('strict-transport-security')).toMatch(/^max-age=\d+/)
    }
  })

  it('caches hashed assets for a year and revalidates everything else', async () => {
    const get = await withClient()
    const cache = async (path: string) => (await get(path)).headers.get('cache-control')
    expect(await cache('/assets/index-Ab12Cd34.js')).toBe('public, max-age=31536000, immutable')
    expect(await cache('/')).toBe('no-cache')
    expect(await cache('/index.html')).toBe('no-cache')
    expect(await cache('/api/health')).toBe('no-store')
  })

  it('compresses client files for browsers that accept it', async () => {
    const get = await withClient()
    const source = 'monster();'.repeat(1000)
    await writeFile(join(temp!, 'assets', 'big-Ab12Cd34.js'), source)
    const packed = await get('/assets/big-Ab12Cd34.js')
    expect(packed.headers.get('content-encoding')).toMatch(/^(br|gzip)$/)
    expect(packed.headers.get('vary')).toMatch(/accept-encoding/i)
    expect(await packed.text()).toBe(source)
    const plain = await fetch(`${server!.base}/assets/big-Ab12Cd34.js`, { headers: { 'accept-encoding': 'identity' } })
    expect(plain.headers.get('content-encoding')).toBeNull()
  })
})

describe('shutdown', () => {
  async function boot() {
    temp = await mkdtemp(join(tmpdir(), 'qrm-data-'))
    const entry = fileURLToPath(new URL('../src/index.ts', import.meta.url))
    child = spawn(process.execPath, [entry], {
      env: { ...process.env, NODE_ENV: 'development', PORT: '0', DATA_DIR: temp, FIRESTORE_DATABASE: '' },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    const [line] = await once(child.stdout!, 'data')
    return Number(/listening on (\d+)/.exec(String(line))![1])
  }

  it('on SIGTERM drops sockets so that clients reconnect, then exits cleanly', async () => {
    const port = await boot()
    const socket = new WebSocket(`ws://localhost:${port}/ws`)
    await once(socket, 'open')
    const created = await fetch(`http://localhost:${port}/api/players`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Ada', starter: 'fire' }),
    })
    const { token } = (await created.json()) as { token: string }
    socket.send(JSON.stringify({ type: 'auth', token }))
    await once(socket, 'message')

    const closed = once(socket, 'close')
    const exited = once(child!, 'exit')
    child!.kill('SIGTERM')

    // 4000 means "replaced elsewhere", after which a client stays disconnected.
    expect((await closed)[0]).not.toBe(4000)
    expect(await exited).toEqual([0, null])
  })

  it('on SIGTERM finishes a request already in flight', async () => {
    const port = await boot()
    const body = JSON.stringify({ name: 'Ada', starter: 'fire' })
    const pending = request({
      port,
      method: 'POST',
      path: '/api/players',
      headers: { 'content-type': 'application/json', 'content-length': body.length, expect: '100-continue' },
    })
    const response = once(pending, 'response')
    pending.flushHeaders()
    await once(pending, 'continue')
    const exited = once(child!, 'exit')
    child!.kill('SIGTERM')
    await new Promise((done) => setTimeout(done, 100))
    pending.end(body)
    const [reply] = await response
    expect(reply.statusCode).toBe(201)
    reply.resume()
    expect(await exited).toEqual([0, null])
  })
})
