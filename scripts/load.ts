/**
 * Local-only stepped load test for QR Code Monster.
 * Refuses any non-localhost / non-127.0.0.1 target URL.
 * Spawns the real server (FileStore in a temp dir) and the load driver in two separate child processes,
 * ramps 25 -> 50 -> 100 -> 200 -> 400 concurrent WebSockets (~10s/step, override with --steps) mixing PvE,
 * PvP, and Weekly Raid,
 * and reports turn latency p50/p95/p99, server CPU/RSS, driver CPU, errors, and bottleneck attribution.
 */
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import WebSocket from 'ws'
import { RAID_HP_CAP, weekIdOf, type Action, type BattleView, type ServerMessage } from '../shared/src/index.ts'

const execFileAsync = promisify(execFile)
const THIS_FILE = fileURLToPath(import.meta.url)
const SERVER_ENTRY = fileURLToPath(new URL('../server/src/index.ts', import.meta.url))

export const LOAD_STEPS = [25, 50, 100, 200, 400] as const
const STEP_DURATION_MS = 10_000
const ACTION_PACE_MS = 300

/**
 * Strictly restricts load-test targets to local loopback (`localhost` or `127.0.0.1` over http/ws).
 * Throws immediately on any remote, LAN, HTTPS, or unrecognized URL so production can never be targeted.
 */
export function assertLocalTarget(rawUrl: string): URL {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new Error(`Refused: invalid load test URL "${rawUrl}" (only localhost or 127.0.0.1 allowed)`)
  }
  const protoOk = parsed.protocol === 'http:' || parsed.protocol === 'ws:'
  const hostOk = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'
  if (!protoOk || !hostOk) {
    throw new Error(`Refused: load test only allows http/ws on localhost or 127.0.0.1 (got "${rawUrl}")`)
  }
  return parsed
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[idx]!
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer()
    srv.unref()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      srv.close((err) => (err ? reject(err) : resolve(port)))
    })
  })
}

async function waitForHealth(baseUrl: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`)
      if (res.ok) return
    } catch {
      // Server still booting.
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('server did not become healthy in time')
}

interface ProcSample {
  cpu: number
  rssMb: number
}

async function sampleProc(pid: number): Promise<ProcSample | null> {
  try {
    const { stdout } = await execFileAsync('ps', ['-o', '%cpu=,rss=', '-p', String(pid)])
    const line = stdout.trim()
    if (!line) return null
    const [cpuStr, rssStr] = line.split(/\s+/)
    const cpu = Number(cpuStr)
    const rssKb = Number(rssStr)
    if (!Number.isFinite(cpu) || !Number.isFinite(rssKb)) return null
    return { cpu, rssMb: rssKb / 1024 }
  } catch {
    return null
  }
}

function classifyBottleneck(srvCpu: number, drvCpu: number, p95: number, errors: number): string {
  const strained = errors > 0 || p95 >= 150 || srvCpu >= 80 || drvCpu >= 80
  if (!strained) {
    if (srvCpu >= 60 && srvCpu > drvCpu * 1.2) return 'server-rising'
    if (drvCpu >= 60 && drvCpu > srvCpu * 1.2) return 'driver-rising'
    return 'headroom'
  }
  if (drvCpu > srvCpu * 1.25 && drvCpu >= 65) return 'driver'
  if (srvCpu > drvCpu * 1.25 && srvCpu >= 65) return 'server'
  return srvCpu >= drvCpu ? 'server+driver' : 'driver+server'
}

// ============================================================================
// Driver worker process (runs in its own OS process for clean CPU attribution)
// ============================================================================

type Role = 'pve' | 'pvp' | 'raid'

interface DriverBot {
  id: number
  role: Role
  token: string
  ws: WebSocket
  ready: boolean
  active: boolean
  inBattle: boolean
  waitingPvp: boolean
  raidAttempts: number
  sentAt: number | null
  timer: NodeJS.Timeout | undefined
}

interface StepStats {
  step: number
  turns: number
  p50: number
  p95: number
  p99: number
  errors: number
  pveTurns: number
  pvpTurns: number
  raidTurns: number
}

type ParentToWorker =
  | { type: 'run-step'; target: number; durationMs: number }
  | { type: 'shutdown' }

type WorkerToParent =
  | { type: 'ready' }
  | { type: 'step-done'; stats: StepStats }

function pickAction(view: BattleView): Action | null {
  if (view.submitted || view.actions.length === 0) return null
  const moves = view.actions.filter((a) => a.type === 'move')
  if (moves.length > 0) return moves[moves.length - 1]!
  const sw = view.actions.find((a) => a.type === 'switch')
  if (sw) return sw
  return view.actions[0]!
}

async function runWorker(baseUrl: string) {
  assertLocalTarget(baseUrl)
  const wsUrl = baseUrl.replace(/^http:/, 'ws:') + '/ws'
  const bots: DriverBot[] = []

  let measuring = false
  let latencies: number[] = []
  let errors = 0
  let pveTurns = 0
  let pvpTurns = 0
  let raidTurns = 0

  async function healBot(bot: DriverBot) {
    try {
      await fetch(`${baseUrl}/api/heal`, {
        method: 'POST',
        headers: { authorization: `Bearer ${bot.token}`, 'content-type': 'application/json' },
        body: '{}',
      })
    } catch {
      if (measuring) errors += 1
    }
  }

  function startActivity(bot: DriverBot) {
    if (!bot.active || !bot.ready || bot.ws.readyState !== WebSocket.OPEN) return
    if (bot.inBattle || bot.waitingPvp) return
    if (bot.role === 'pvp') {
      bot.waitingPvp = true
      bot.ws.send(JSON.stringify({ type: 'pvp.quick' }))
    } else if (bot.role === 'raid' && bot.raidAttempts < 3) {
      bot.inBattle = true
      bot.ws.send(JSON.stringify({ type: 'battle.start', source: { type: 'raid' } }))
    } else {
      bot.inBattle = true
      bot.ws.send(JSON.stringify({ type: 'battle.start', source: { type: 'grass' } }))
    }
  }

  function scheduleAction(bot: DriverBot, view: BattleView) {
    clearTimeout(bot.timer)
    if (!bot.active || view.phase === 'over') return
    const action = pickAction(view)
    if (!action) return
    bot.timer = setTimeout(() => {
      if (!bot.active || bot.ws.readyState !== WebSocket.OPEN) return
      bot.sentAt = performance.now()
      bot.ws.send(JSON.stringify({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action }))
    }, ACTION_PACE_MS)
  }

  async function createBot(index: number): Promise<DriverBot> {
    const mod = index % 5
    const role: Role = mod < 2 ? 'pve' : mod < 4 ? 'pvp' : 'raid'
    const starter = (['fire', 'water', 'wood'] as const)[index % 3]!
    const res = await fetch(`${baseUrl}/api/players`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: `Bot${index}`, starter }),
    })
    if (!res.ok) throw new Error(`create player failed: ${res.status}`)
    const data = (await res.json()) as { token: string }

    return new Promise<DriverBot>((resolve, reject) => {
      const ws = new WebSocket(wsUrl)
      const bot: DriverBot = {
        id: index,
        role,
        token: data.token,
        ws,
        ready: false,
        active: true,
        inBattle: false,
        waitingPvp: false,
        raidAttempts: 0,
        sentAt: null,
        timer: undefined,
      }
      const timeout = setTimeout(() => reject(new Error(`bot ${index} auth timeout`)), 10_000)

      ws.on('open', () => {
        ws.send(JSON.stringify({ type: 'auth', token: bot.token }))
      })
      ws.on('error', () => {
        if (measuring) errors += 1
      })
      ws.on('close', () => {
        clearTimeout(bot.timer)
        bot.ready = false
        if (bot.active && measuring) errors += 1
      })
      ws.on('message', (raw) => {
        let msg: ServerMessage
        try {
          msg = JSON.parse(raw.toString()) as ServerMessage
        } catch {
          if (measuring) errors += 1
          return
        }
        if (msg.type === 'ready') {
          clearTimeout(timeout)
          bot.ready = true
          resolve(bot)
          return
        }
        if (msg.type === 'battle.state') {
          bot.inBattle = true
          bot.waitingPvp = false
          scheduleAction(bot, msg.view)
          return
        }
        if (msg.type === 'battle.turn') {
          if (bot.sentAt !== null) {
            if (measuring) {
              latencies.push(performance.now() - bot.sentAt)
              if (msg.view.kind === 'pvp') pvpTurns += 1
              else if (msg.view.kind === 'raid') raidTurns += 1
              else pveTurns += 1
            }
            bot.sentAt = null
          }
          scheduleAction(bot, msg.view)
          return
        }
        if (msg.type === 'battle.end') {
          if (bot.sentAt !== null) {
            if (measuring) latencies.push(performance.now() - bot.sentAt)
            bot.sentAt = null
          }
          if (msg.rewards.raid) bot.raidAttempts += 1
          bot.inBattle = false
          bot.waitingPvp = false
          clearTimeout(bot.timer)
          bot.timer = setTimeout(() => startActivity(bot), 80)
          return
        }
        if (msg.type === 'error') {
          bot.sentAt = null
          if (msg.code === 'party_fainted') {
            bot.inBattle = false
            void healBot(bot).then(() => startActivity(bot))
            return
          }
          if (msg.code === 'raid_limit' || msg.code === 'raid_defeated') {
            bot.inBattle = false
            bot.raidAttempts = 3
            bot.role = 'pve'
            startActivity(bot)
            return
          }
          if (msg.code === 'busy' || msg.code === 'stale_turn' || msg.code === 'already_submitted') {
            return
          }
          if (measuring) errors += 1
          bot.inBattle = false
          bot.waitingPvp = false
          bot.timer = setTimeout(() => startActivity(bot), 200)
        }
      })
    })
  }

  async function ensureClients(target: number) {
    const toAdd = target - bots.length
    if (toAdd <= 0) return
    // Create in batches of 25 to avoid bursting TCP syn backlog during ramp-up.
    for (let added = 0; added < toAdd; added += 25) {
      const batchSize = Math.min(25, toAdd - added)
      const batch = await Promise.all(
        Array.from({ length: batchSize }, (_, k) => createBot(bots.length + k)),
      )
      for (const bot of batch) {
        bots.push(bot)
        startActivity(bot)
      }
    }
  }

  process.on('message', async (msg: ParentToWorker) => {
    if (msg.type === 'shutdown') {
      measuring = false
      for (const bot of bots) {
        bot.active = false
        clearTimeout(bot.timer)
        bot.ws.close()
      }
      process.exit(0)
    }
    if (msg.type === 'run-step') {
      await ensureClients(msg.target)
      // Brief 1.5s settle so newly added bots enter battles before measuring.
      await new Promise((r) => setTimeout(r, 1_500))
      latencies = []
      errors = 0
      pveTurns = 0
      pvpTurns = 0
      raidTurns = 0
      measuring = true
      await new Promise((r) => setTimeout(r, msg.durationMs))
      measuring = false
      latencies.sort((a, b) => a - b)
      const stats: StepStats = {
        step: msg.target,
        turns: latencies.length,
        p50: Number(percentile(latencies, 50).toFixed(1)),
        p95: Number(percentile(latencies, 95).toFixed(1)),
        p99: Number(percentile(latencies, 99).toFixed(1)),
        errors,
        pveTurns,
        pvpTurns,
        raidTurns,
      }
      process.send?.({ type: 'step-done', stats } satisfies WorkerToParent)
    }
  })

  process.send?.({ type: 'ready' } satisfies WorkerToParent)
}

// ============================================================================
// Orchestrator (default CLI entry)
// ============================================================================

async function runOrchestrator(args: string[]) {
  const urlIdx = args.indexOf('--url')
  if (urlIdx !== -1) {
    const supplied = args[urlIdx + 1] ?? ''
    assertLocalTarget(supplied)
  }

  const stepsIdx = args.indexOf('--steps')
  const steps = stepsIdx === -1 ? LOAD_STEPS : (args[stepsIdx + 1] ?? '').split(',').map(Number)
  if (steps.length === 0 || !steps.every((n) => Number.isInteger(n) && n > 0)) {
    throw new Error('--steps takes a comma separated list of connection counts, e.g. 400,800,1600')
  }

  const dataDir = await mkdtemp(join(tmpdir(), 'qrm-load-'))
  const port = await freePort()
  const baseUrl = `http://127.0.0.1:${port}`
  assertLocalTarget(baseUrl)

  let serverProc: ChildProcess | null = null
  let driverProc: ChildProcess | null = null

  try {
    // Pre-seed weekly raid with max cap (500,000 HP) so raid traffic stays active across all ramp steps.
    const weekId = weekIdOf(Date.now())
    await mkdir(join(dataDir, 'raids'), { recursive: true })
    await writeFile(
      join(dataDir, 'raids', `${weekId}.json`),
      JSON.stringify({
        weekId,
        maxHp: RAID_HP_CAP,
        totalDamage: 0,
        participants: 0,
        totals: '',
        defeatedAt: null,
      }),
    )

    serverProc = spawn(process.execPath, [SERVER_ENTRY], {
      env: {
        ...process.env,
        PORT: String(port),
        DATA_DIR: dataDir,
        FIRESTORE_DATABASE: '',
        CREATE_PER_HOUR: '100000',
        REQUESTS_PER_MINUTE: '1000000',
        WS_CONNECTIONS_PER_IP: '10000',
        WS_MESSAGES_PER_SECOND: '50',
        RAID_FLUSH_MS: '5000',
        STATS_FLUSH_MS: '60000',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const serverErrors: string[] = []
    serverProc.stderr?.on('data', (chunk) => serverErrors.push(chunk.toString()))

    await waitForHealth(baseUrl)

    driverProc = spawn(process.execPath, [THIS_FILE, '--worker', baseUrl], {
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    })

    await new Promise<void>((resolve, reject) => {
      const onMsg = (msg: WorkerToParent) => {
        if (msg.type === 'ready') {
          driverProc?.off('message', onMsg)
          resolve()
        }
      }
      driverProc!.on('message', onMsg)
      driverProc!.once('exit', (code) => reject(new Error(`driver exited early with code ${code}`)))
    })

    console.log(`QR Code Monster local load test (target=${baseUrl}, FileStore temp dir)`)
    console.log(`Server PID=${serverProc.pid} | Driver PID=${driverProc.pid} | Mix: 40% PvE / 40% PvP / 20% Raid | ${STEP_DURATION_MS / 1000}s/step`)
    console.log('')
    console.log(
      'Conns | Turns |  p50ms |  p95ms |  p99ms | SrvCPU% | SrvMB | DrvCPU% | Err | Mix (PvE/PvP/Raid) | Bottleneck',
    )
    console.log('-'.repeat(108))

    const startAll = performance.now()
    for (const target of steps) {
      const srvSamples: ProcSample[] = []
      const drvSamples: ProcSample[] = []
      let sampling = true
      const poller = setInterval(async () => {
        if (!sampling) return
        const [s, d] = await Promise.all([
          serverProc?.pid ? sampleProc(serverProc.pid) : null,
          driverProc?.pid ? sampleProc(driverProc.pid) : null,
        ])
        if (s) srvSamples.push(s)
        if (d) drvSamples.push(d)
      }, 1_000)

      const stats = await new Promise<StepStats>((resolve, reject) => {
        const onMsg = (msg: WorkerToParent) => {
          if (msg.type === 'step-done') {
            driverProc?.off('message', onMsg)
            resolve(msg.stats)
          }
        }
        driverProc!.on('message', onMsg)
        driverProc!.once('exit', (code) => reject(new Error(`driver died during step ${target}: ${code}`)))
        driverProc!.send({ type: 'run-step', target, durationMs: STEP_DURATION_MS } satisfies ParentToWorker)
      })

      sampling = false
      clearInterval(poller)

      const avg = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0)
      const max = (list: number[]) => (list.length ? Math.max(...list) : 0)
      const srvCpu = avg(srvSamples.map((s) => s.cpu))
      const srvMem = max(srvSamples.map((s) => s.rssMb))
      const drvCpu = avg(drvSamples.map((s) => s.cpu))
      const bottleneck = classifyBottleneck(srvCpu, drvCpu, stats.p95, stats.errors)
      const mix = `${stats.pveTurns}/${stats.pvpTurns}/${stats.raidTurns}`

      console.log(
        `${String(stats.step).padStart(5)} | ${String(stats.turns).padStart(5)} | ${stats.p50.toFixed(1).padStart(6)} | ${stats.p95.toFixed(1).padStart(6)} | ${stats.p99.toFixed(1).padStart(6)} | ${srvCpu.toFixed(1).padStart(7)} | ${srvMem.toFixed(0).padStart(5)} | ${drvCpu.toFixed(1).padStart(7)} | ${String(stats.errors).padStart(3)} | ${mix.padEnd(18)} | ${bottleneck}`,
      )
    }

    const elapsedSec = ((performance.now() - startAll) / 1000).toFixed(1)
    console.log('')
    console.log(`Completed in ${elapsedSec}s. Note: local FileStore results do NOT equal Cloud Run (1 vCPU / 512 MiB / Firestore).`)
    if (serverErrors.length > 0) {
      console.log(`Server stderr lines: ${serverErrors.length}`)
    }
  } finally {
    if (driverProc && driverProc.exitCode === null) {
      try {
        driverProc.send({ type: 'shutdown' } satisfies ParentToWorker)
      } catch {
        // Ignore IPC errors on shutdown.
      }
      await new Promise((r) => setTimeout(r, 300))
      if (driverProc.exitCode === null) driverProc.kill('SIGKILL')
    }
    if (serverProc && serverProc.exitCode === null) {
      serverProc.kill('SIGTERM')
      await new Promise((r) => setTimeout(r, 500))
      if (serverProc.exitCode === null) serverProc.kill('SIGKILL')
    }
    await rm(dataDir, { recursive: true, force: true })
  }
}

if (process.argv[1] === THIS_FILE) {
  const args = process.argv.slice(2)
  if (args[0] === '--worker') {
    runWorker(args[1] ?? '').catch((err) => {
      console.error(err)
      process.exit(1)
    })
  } else {
    runOrchestrator(args).catch((err) => {
      console.error(err instanceof Error ? err.message : err)
      process.exit(1)
    })
  }
}
