import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BackupResponse } from '../../shared/src/index.ts'
import { testServer } from '../../server/test/helpers.ts'

class MemoryStorage {
  private readonly map = new Map<string, string>()
  getItem(key: string) {
    return this.map.get(key) ?? null
  }
  setItem(key: string, value: string) {
    this.map.set(key, value)
  }
  removeItem(key: string) {
    this.map.delete(key)
  }
  clear() {
    this.map.clear()
  }
}

class StubWebSocket {
  static OPEN = 1
  readyState = 0
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: ((event: { code: number }) => void) | null = null
  send() {}
  close() {}
}

let server: Awaited<ReturnType<typeof testServer>> | undefined
const realFetch = globalThis.fetch

function installBrowserGlobals(baseUrl: string, storage: MemoryStorage) {
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('sessionStorage', new MemoryStorage())
  vi.stubGlobal('location', new URL(baseUrl))
  vi.stubGlobal('history', { replaceState: () => {} })
  vi.stubGlobal('document', { documentElement: { lang: 'zh-TW' } })
  vi.stubGlobal('window', {
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout: () => 0,
    clearTimeout: () => {},
  })
  vi.stubGlobal('WebSocket', StubWebSocket)
}

async function freshApp(baseUrl: string, storage: MemoryStorage, onFetch?: typeof fetch) {
  vi.resetModules()
  installBrowserGlobals(baseUrl, storage)
  vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' && input.startsWith('/') ? baseUrl + input : input
    return (onFetch ?? realFetch)(url, init)
  })
  const mod = await import('../src/app.ts')
  return mod.app
}

afterEach(async () => {
  vi.unstubAllGlobals()
  vi.resetModules()
  await server?.stop()
  server = undefined
})

describe('pending restore safety', () => {
  it('scenario A: keeps existing token intact after a lost restore response, and lets user discard or finish it', async () => {
    server = await testServer()
    const target = await server.createPlayer('Target', 'water')
    const { card } = (await server.call('POST', '/api/backup', target.token)).body as BackupResponse
    const local = await server.createPlayer('Local', 'fire')

    const storage = new MemoryStorage()
    storage.setItem('qrm.token', local.token)

    // First attempt reaches the server (which applies the restore), then the response is lost.
    let dropRestoreResponse = true
    const app1 = await freshApp(server.base, storage, async (url, init) => {
      const response = await realFetch(url, init)
      if (dropRestoreResponse && String(url).endsWith('/api/restore')) {
        dropRestoreResponse = false
        throw new TypeError('network lost after server applied')
      }
      return response
    })
    await expect(app1.restore(card)).rejects.toThrow('network')
    expect(storage.getItem('qrm.token')).toBe(local.token)
    expect(app1.hasPendingRestore()).toBe(true)

    // Simulated reload: app still has local token, so boot calls resume() instead of auto-overwriting.
    const app2 = await freshApp(server.base, storage)
    expect(app2.token).toBe(local.token)
    expect(app2.hasPendingRestore()).toBe(true)
    expect(await app2.resume()).toBe(true)
    expect(app2.player?.id).toBe(local.id)

    // Continuing the unfinished restore uses the exact same secret and recovers Target idempotently.
    expect(await app2.finishPendingRestore()).toBe('restored')
    expect(app2.player?.id).toBe(target.id)
    expect(app2.hasPendingRestore()).toBe(false)
    expect(storage.getItem('qrm.token')).not.toBe(local.token)

    // Discarding an unfinished restore leaves the current save untouched.
    const another = await server.createPlayer('Other', 'wood')
    const { card: card2 } = (await server.call('POST', '/api/backup', another.token)).body as BackupResponse
    const app3 = await freshApp(server.base, storage, async (url, init) => {
      if (String(url).endsWith('/api/restore')) throw new TypeError('offline')
      return realFetch(url, init)
    })
    await expect(app3.restore(card2)).rejects.toThrow('network')
    expect(app3.hasPendingRestore()).toBe(true)
    app3.discardPendingRestore()
    expect(app3.hasPendingRestore()).toBe(false)
    expect(await app3.resume()).toBe(true)
    expect(app3.player?.id).toBe(target.id)
  })

  it('scenario B: register() finishes a lost-response pending restore instead of creating a new player', async () => {
    server = await testServer()
    const target = await server.createPlayer('Origin', 'water')
    const { card } = (await server.call('POST', '/api/backup', target.token)).body as BackupResponse

    const storage = new MemoryStorage()
    let dropRestoreResponse = true
    const app = await freshApp(server.base, storage, async (url, init) => {
      const response = await realFetch(url, init)
      if (dropRestoreResponse && String(url).endsWith('/api/restore')) {
        dropRestoreResponse = false
        throw new TypeError('network lost after server applied')
      }
      return response
    })
    await expect(app.restore(card)).rejects.toThrow('network')
    expect(app.token).toBeNull()
    expect(app.hasPendingRestore()).toBe(true)

    // Player switches to "Start" without reloading: register() completes the pending restore first.
    const outcome = await app.register('BrandNew', 'fire')
    expect(outcome).toBe('restored')
    expect(app.player?.id).toBe(target.id)
    expect(app.player?.name).toBe('Origin')
    expect(app.hasPendingRestore()).toBe(false)
  })

  it('scenario B: register() proceeds to create a new player on backup_invalid, and surfaces network errors', async () => {
    server = await testServer()
    const target = await server.createPlayer('Spent', 'wood')
    const { card } = (await server.call('POST', '/api/backup', target.token)).body as BackupResponse
    // Spend the card elsewhere first so the pending restore will get backup_invalid.
    await server.call('POST', '/api/restore', undefined, { card, secret: 'A'.repeat(43) })

    const storage = new MemoryStorage()
    let offline = true
    const app = await freshApp(server.base, storage, async (url, init) => {
      if (offline) throw new TypeError('offline')
      return realFetch(url, init)
    })
    await expect(app.restore(card)).rejects.toThrow('network')
    expect(app.hasPendingRestore()).toBe(true)

    // While still offline, register() reports the network error and preserves pendingRestore.
    await expect(app.register('Fresh', 'fire')).rejects.toThrow('network')
    expect(app.hasPendingRestore()).toBe(true)

    // Once back online, server returns backup_invalid, pendingRestore is cleared, and the new player is created.
    offline = false
    const outcome = await app.register('Fresh', 'fire')
    expect(outcome).toBe('created')
    expect(app.player?.name).toBe('Fresh')
    expect(app.player?.id).not.toBe(target.id)
    expect(app.hasPendingRestore()).toBe(false)
  })
})
