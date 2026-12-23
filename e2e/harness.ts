/** What each scenario gets to itself: a server on a free port, a data directory and a browser. */
import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser } from 'playwright'
import { SCREENSHOTS, openGame, type Viewport } from './driver.ts'

/**
 * Headless Chromium renders WebGL in software by default, at about 6 frames a second here
 * against 60 on the GPU, and the game's animations advance by the frame.
 */
export const LAUNCH_ARGS = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : []

export const VIEWS = {
  mobile: { name: 'mobile', width: 390, height: 844, touch: true, scale: 3 },
  desktop: { name: 'desktop', width: 1280, height: 800, touch: false, scale: 1 },
} satisfies Record<string, Viewport>

export interface Scenario {
  url: string
  dataDir: string
  /** Scratch space for files the scenario makes. */
  work: string
  server: { start(): Promise<void>; stop(): Promise<void> }
  step(text: string): void
  open(view: Viewport, options?: { browser?: Browser; query?: string }): ReturnType<typeof openGame>
}

export async function scenario(run: (context: Scenario) => Promise<void>, env: Record<string, string> = {}) {
  const name = basename(process.argv[1]!, '.ts')
  const work = await mkdtemp(join(tmpdir(), `qrm-e2e-${name}-`))
  const dataDir = join(work, 'data')
  await mkdir(SCREENSHOTS, { recursive: true })

  let child: ChildProcess
  // 0 asks the system for a free port; a restart must come back on the same one.
  let port = 0
  const server = {
    async start() {
      child = spawn(process.execPath, [fileURLToPath(new URL('../server/src/index.ts', import.meta.url))], {
        env: { ...process.env, NODE_ENV: 'production', PORT: String(port), DATA_DIR: dataDir, FIRESTORE_DATABASE: '', RNG_SEED: '7', ...env },
        stdio: ['ignore', 'pipe', 'inherit'],
      })
      port = await new Promise<number>((done, fail) => {
        child.stdout!.once('data', (line) => done(Number(/listening on (\d+)/.exec(String(line))![1])))
        child.once('exit', (code) => fail(new Error(`server exited with ${code}`)))
      })
    },
    async stop() {
      if (child.exitCode !== null || child.signalCode !== null) return
      const gone = once(child, 'exit')
      child.kill()
      await gone
    },
  }
  await server.start()
  const url = `http://localhost:${port}`
  const browser = await chromium.launch({ args: LAUNCH_ARGS })

  try {
    await run({
      url,
      dataDir,
      work,
      server,
      step: (text) => console.log(`ok  [${name}] ${text}`),
      open: (view, options = {}) => openGame(options.browser ?? browser, url, view, options.query),
    })
  } catch (error) {
    let shot = 0
    for (const context of browser.contexts()) {
      for (const page of context.pages()) await page.screenshot({ path: join(SCREENSHOTS, `failure-${name}-${shot++}.png`) }).catch(() => {})
    }
    throw error
  } finally {
    await browser.close()
    await server.stop()
    await rm(work, { recursive: true, force: true })
  }
}
