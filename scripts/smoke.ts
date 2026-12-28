/** Starts the real server process and plays through it with two bots over REST and WebSocket. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import WebSocket from 'ws'
import { GENOME_PREFIX, type BattleView, type PublicPlayer, type ServerMessage } from '../shared/src/index.ts'

type Of<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>

const port = 20000 + Math.floor(Math.random() * 20000)
const dataDir = await mkdtemp(join(tmpdir(), 'qrm-smoke-'))
const server = spawn(process.execPath, [fileURLToPath(new URL('../server/src/index.ts', import.meta.url))], {
  env: {
    ...process.env,
    PORT: String(port),
    DATA_DIR: dataDir,
    RNG_SEED: '42',
    FIRESTORE_DATABASE: '',
    // Bots act much faster than a person.
    WS_MESSAGES_PER_SECOND: '1000',
    REQUESTS_PER_MINUTE: '5000',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const sockets: WebSocket[] = []

async function bot(name: string, starter: string) {
  let token = ''
  async function api(method: string, path: string, body?: unknown) {
    const response = await fetch(`http://localhost:${port}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const json = (await response.json()) as { player: PublicPlayer; token: string; error?: string }
    assert.ok(response.ok, `${path} ${response.status} ${json.error}`)
    return json
  }
  const created = await api('POST', '/api/players', { name, starter })
  token = created.token

  let inbox: ServerMessage[] = []
  let socket: WebSocket
  async function next<T extends ServerMessage['type']>(type: T): Promise<Of<T>> {
    for (let waited = 0; waited < 500; waited++) {
      const index = inbox.findIndex((message) => message.type === type || message.type === 'error')
      if (index >= 0) {
        const [message] = inbox.splice(index, 1)
        assert.equal(message!.type, type, JSON.stringify(message))
        return message as Of<T>
      }
      await new Promise((done) => setTimeout(done, 10))
    }
    throw new Error(`${name}: timed out waiting for ${type}`)
  }
  const send = (message: unknown) => socket.send(JSON.stringify(message))
  async function connect() {
    inbox = []
    socket = new WebSocket(`ws://localhost:${port}/ws`)
    sockets.push(socket)
    socket.on('message', (data) => inbox.push(JSON.parse(data.toString())))
    await new Promise((done, fail) => socket.once('open', done).once('error', fail))
    send({ type: 'auth', token })
    return next('ready')
  }
  async function disconnect() {
    socket.close()
    await new Promise((done) => socket.once('close', done))
  }
  const me = async () => (await api('GET', '/api/me')).player
  await connect()
  return { api, send, next, connect, disconnect, me, starterId: created.player.party[0]! }
}

type Bot = Awaited<ReturnType<typeof bot>>

/** Plays one PvE battle. `capture` weakens the foe first and then throws capsules. */
async function battle(player: Bot, source: object, capture = false) {
  player.send({ type: 'battle.start', source })
  let view: BattleView = (await player.next('battle.state')).view
  while (view.phase !== 'over') {
    const weak = view.foe.active.hp < view.foe.active.maxHp * 0.6
    const has = (type: string) => view.actions.find((action) => action.type === type)
    const active = view.you.party[view.you.active]!
    const moves = view.actions.filter((action) => action.type === 'move')
    const action =
      (capture && weak && has('capsule')) ||
      (active.hp < active.maxHp * 0.3 && has('potion')) ||
      (view.phase === 'replace' ? view.actions[0]! : capture ? moves[0]! : moves.at(-1)!)
    player.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action })
    view = (await player.next('battle.turn')).view
  }
  return player.next('battle.end')
}

const step = (text: string) => console.log(`ok  ${text}`)

try {
  await new Promise((done, fail) => {
    server.stdout.once('data', done)
    server.once('exit', (code) => fail(new Error(`server exited with ${code}`)))
  })
  const alice = await bot('Alice', 'fire')
  const bruno = await bot('Bruno', 'water')
  step('two players created and connected')

  let caught = false
  for (let code = 0; code < 20 && !caught; code++) {
    const genome = createHash('sha256').update(`${GENOME_PREFIX}smoke-${code}`).digest('hex')
    const end = await battle(alice, { type: 'scan', genome }, true)
    caught = end.result === 'caught'
    await alice.api('POST', '/api/heal')
    if (end.player.items.capsule === 0 && end.player.coins >= 80) await alice.api('POST', '/api/shop', { item: 'capsule', qty: 1 })
  }
  assert.ok(caught, 'captured a scanned monster')
  assert.equal((await alice.me()).party.length, 2)
  step('scanned QR codes and captured a monster')

  const caughtId = (await alice.me()).party[1]!
  const withBuddy = (await alice.api('POST', '/api/buddy', { id: caughtId })).player
  assert.equal(withBuddy.buddy, caughtId)
  await alice.api('POST', `/api/monsters/${caughtId}/bond`, { kind: 'pet' })
  const afterSnack = (await alice.api('POST', `/api/monsters/${caughtId}/bond`, { kind: 'snack' })).player
  assert.equal(afterSnack.monsters[caughtId]!.bond?.points, 4)
  assert.equal(afterSnack.monsters[caughtId]!.bond?.pets, 1)
  assert.equal(afterSnack.monsters[caughtId]!.bond?.snack, true)
  await alice.api('POST', `/api/monsters/${caughtId}/origin`, { origin: '街角咖啡廳' })
  const reread = await alice.me()
  assert.equal(reread.buddy, caughtId)
  assert.equal(reread.monsters[caughtId]!.origin, '街角咖啡廳')
  assert.equal(reread.monsters[caughtId]!.bond?.points, 4)
  step('set buddy, petted, fed snack, and saved origin')

  for (let fight = 0; fight < 20 && (await alice.me()).monsters[alice.starterId]!.level < 7; fight++) {
    await battle(alice, { type: 'grass' })
    await alice.api('POST', '/api/heal')
  }
  const grown = (await alice.me()).monsters[alice.starterId]!
  assert.ok(grown.level >= 7, 'levelled up')
  step(`levelled the starter to Lv.${grown.level}`)

  const before = await alice.me()
  const after = (await alice.api('POST', '/api/shop', { item: 'potion', qty: 1 })).player
  assert.deepEqual([after.coins, after.items.potion], [before.coins - 50, before.items.potion + 1])
  step('healed and bought a potion')

  alice.send({ type: 'pvp.create' })
  const { code } = await alice.next('pvp.waiting')
  bruno.send({ type: 'pvp.join', code })
  let a = (await alice.next('battle.state')).view
  let b = (await bruno.next('battle.state')).view
  await bruno.disconnect()
  await bruno.connect()
  b = (await bruno.next('battle.state')).view
  assert.equal(b.battleId, a.battleId)
  step(`PvP room ${code} started and survived a reconnect`)

  while (a.phase !== 'over') {
    for (const [player, view] of [[alice, a], [bruno, b]] as const) {
      const action = view.actions.filter((option) => option.type === 'move').at(-1) ?? view.actions[0]
      if (action) player.send({ type: 'battle.action', battleId: view.battleId, turn: view.turn, action })
    }
    a = (await nextTurn(alice, a.turn)).view
    b = (await nextTurn(bruno, b.turn)).view
  }
  const results = [(await alice.next('battle.end')).result, (await bruno.next('battle.end')).result].sort()
  assert.ok(String(results) === 'lose,win' || String(results) === 'draw,draw', String(results))
  step(`PvP finished: ${results.join(' / ')}`)

  alice.send({ type: 'pvp.quick' })
  await alice.next('pvp.waiting')
  bruno.send({ type: 'pvp.quick' })
  const quick = (await bruno.next('battle.state')).view
  bruno.send({ type: 'battle.action', battleId: quick.battleId, turn: quick.turn, action: { type: 'forfeit' } })
  assert.equal((await alice.next('battle.end')).result, 'win')
  step('quick match paired both players')
  console.log('smoke passed')
} finally {
  for (const socket of sockets) socket.terminate()
  // The server writes on its way out; removing the folder under it fails with ENOTEMPTY.
  if (server.exitCode === null && server.signalCode === null) {
    const exited = once(server, 'exit')
    server.kill()
    await exited
  }
  await rm(dataDir, { recursive: true, force: true })
}

/** The next resolution after `turn`, skipping the acknowledgement sent to the first player to choose. */
async function nextTurn(player: Bot, turn: number) {
  for (;;) {
    const message = await player.next('battle.turn')
    if (message.view.turn > turn) return message
  }
}
