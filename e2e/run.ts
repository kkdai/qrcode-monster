/** `npm run e2e` builds the client, then plays every scenario, each against its own server. */
import { spawn } from 'node:child_process'
import { readdir, rm } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { SCREENSHOTS } from './driver.ts'

const folder = new URL('scenarios/', import.meta.url)
// Pass names to run only those: `node e2e/run.ts pvp-match camera`.
const wanted = process.argv.slice(2)
const names = (await readdir(folder)).map((file) => file.replace(/\.ts$/, '')).filter((name) => wanted.length === 0 || wanted.includes(name))
if (names.length === 0) throw new Error(`no scenario matches ${wanted.join(', ')}`)
if (wanted.length === 0) await rm(SCREENSHOTS, { recursive: true, force: true })

const play = (name: string) =>
  new Promise<boolean>((done) => {
    const started = Date.now()
    const child = spawn(process.execPath, [fileURLToPath(new URL(`${name}.ts`, folder))], { stdio: 'inherit' })
    child.once('exit', (code) => {
      console.log(`${code === 0 ? 'PASS' : 'FAIL'} ${name} (${Math.round((Date.now() - started) / 1000)}s)`)
      done(code === 0)
    })
  })

// Too many browsers at once starve each other of frames.
const limit = Number(process.env.E2E_JOBS) || Math.max(2, Math.min(4, Math.floor(availableParallelism() / 3)))
const queue = [...names]
const failed: string[] = []
await Promise.all(
  Array.from({ length: limit }, async () => {
    for (let name = queue.shift(); name; name = queue.shift()) if (!(await play(name))) failed.push(name)
  }),
)
if (failed.length) {
  console.error(`e2e failed: ${failed.join(', ')}`)
  process.exitCode = 1
} else console.log(`e2e passed; screenshots in ${SCREENSHOTS}`)
