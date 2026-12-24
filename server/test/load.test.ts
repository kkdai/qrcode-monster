import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { assertLocalTarget } from '../../scripts/load.ts'

const execFileAsync = promisify(execFile)
const LOAD_SCRIPT = fileURLToPath(new URL('../../scripts/load.ts', import.meta.url))

describe('load test localhost-only guard', () => {
  it('allows http and ws targets on localhost and 127.0.0.1 only', () => {
    expect(assertLocalTarget('http://localhost:8080').hostname).toBe('localhost')
    expect(assertLocalTarget('http://127.0.0.1:8080').hostname).toBe('127.0.0.1')
    expect(assertLocalTarget('ws://localhost:8080/ws').protocol).toBe('ws:')
    expect(assertLocalTarget('ws://127.0.0.1:9001/ws').hostname).toBe('127.0.0.1')
  })

  it('rejects remote URLs, Cloud Run URLs, LAN IPs, HTTPS, and spoofed hostnames', () => {
    const forbidden = [
      'https://qrcode-monster-7kgjeae4ka-de.a.run.app',
      'http://qrcode-monster-7kgjeae4ka-de.a.run.app',
      'https://localhost:8080',
      'wss://localhost:8080/ws',
      'http://localhost.evil.com:8080',
      'http://192.168.1.10:8080',
      'http://0.0.0.0:8080',
      'http://[::1]:8080',
      'http://example.com',
      'not-a-url',
      '',
    ]
    for (const url of forbidden) {
      expect(() => assertLocalTarget(url), url).toThrow(/Refused/i)
    }
  })

  it('exits non-zero immediately when CLI is given a non-local URL', async () => {
    let failed = false
    let stderr = ''
    try {
      await execFileAsync(process.execPath, [LOAD_SCRIPT, '--url', 'https://qrcode-monster-7kgjeae4ka-de.a.run.app'])
    } catch (error) {
      failed = true
      stderr = String((error as { stderr?: string }).stderr ?? '')
    }
    expect(failed).toBe(true)
    expect(stderr).toMatch(/Refused/i)
  })
})
