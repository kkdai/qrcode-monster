/** Records 9 mobile (390x844) WebM clips (~4-6s each): before/a/b/c/d comparison + d-fire/water/wood/electric. */
import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser } from 'playwright'
import { speciesOf, statsOf, type Element } from '../shared/src/index.ts'
import { genomeOf } from '../client/src/about/genome.ts'
import { newPlayer, save, scanText } from './actions.ts'
import { Game } from './driver.ts'
import { LAUNCH_ARGS, VIEWS } from './harness.ts'

const BEATS: Record<Element, Element> = { fire: 'wood', wood: 'electric', electric: 'water', water: 'fire' }

async function findQrForElement(element: Element, prefix: string): Promise<{ text: string; genome: string }> {
  for (let i = 0; i < 600; i++) {
    const text = `${prefix}-${element}-${i}`
    const genome = await genomeOf(text)
    if (speciesOf(genome).element === element) return { text, genome }
  }
  throw new Error(`No QR found for ${element}`)
}

async function startTempServer(dataDir: string, seed = '7') {
  let child: ChildProcess
  const start = async () => {
    child = spawn(process.execPath, [fileURLToPath(new URL('../server/src/index.ts', import.meta.url))], {
      env: { ...process.env, NODE_ENV: 'production', PORT: '0', DATA_DIR: dataDir, FIRESTORE_DATABASE: '', RNG_SEED: seed },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    const port = await new Promise<number>((done, fail) => {
      child.stdout!.once('data', (line) => done(Number(/listening on (\d+)/.exec(String(line))![1])))
      child.once('exit', (code) => fail(new Error(`server exited with ${code}`)))
    })
    return `http://localhost:${port}`
  }
  const stop = async () => {
    if (!child || child.exitCode !== null || child.signalCode !== null) return
    const gone = once(child, 'exit')
    child.kill()
    await gone
  }
  const url = await start()
  return { url, stop }
}

interface ClipSpec {
  name: string
  weakMode: 'off' | 'a' | 'b' | 'c' | 'd'
  attackerElement: Element
  qrText: string
  attackerGenome: string
}

async function recordSingleClip(browser: Browser, outDir: string, spec: ClipSpec) {
  const work = await mkdtemp(join(tmpdir(), `qrm-clip-${spec.name}-`))
  const dataDir = join(work, 'data')
  const videoTmp = join(work, 'video')
  await mkdir(videoTmp, { recursive: true })
  const server = await startTempServer(dataDir, '7')

  try {
    // Step 1: Setup player + enter battle in a non-recording context so the clip starts right in battle!
    const setupCtx = await browser.newContext({
      viewport: { width: VIEWS.mobile.width, height: VIEWS.mobile.height },
      deviceScaleFactor: VIEWS.mobile.scale,
      hasTouch: true,
      isMobile: true,
    })
    const setupPage = await setupCtx.newPage()
    const setupGame = new Game(setupPage, VIEWS.mobile)
    await setupPage.goto(`${server.url}/?e2e&weak=${spec.weakMode}`)
    await newPlayer(setupGame, '阿光', 'water')
    await setupGame.waitScene('town')
    await setupGame.waitFor('scan')
    const player = await save(setupGame)

    // Seed exact deterministic attacker genome at Lv.14 (with a second caught monster to skip first-catch prompt).
    const saveFile = join(dataDir, `${player.id}.json`)
    const stored = JSON.parse(await readFile(saveFile, 'utf8'))
    const leadId = stored.party[0]
    stored.monsters[leadId].genome = spec.attackerGenome
    stored.monsters[leadId].level = 14
    stored.monsters[leadId].hp = statsOf(spec.attackerGenome, 14).hp
    stored.monsters.extra = {
      ...stored.monsters[leadId],
      id: 'extra',
      level: 10,
      hp: statsOf(spec.attackerGenome, 10).hp,
    }
    await writeFile(saveFile, JSON.stringify(stored))

    const token = await setupPage.evaluate(() => (globalThis as any).localStorage.getItem('qrm.token') as string)
    const world = await setupPage.evaluate(() => (globalThis as any).localStorage.getItem('qrm.world') as string | null)

    await setupPage.reload()
    await setupGame.tap('start')
    await setupGame.waitScene('town')
    await setupGame.advance('scan')
    await scanText(setupGame, spec.qrText)
    await setupGame.waitFor('fight')
    await setupCtx.close()

    // Step 2: Open recording context straight into the live battle, execute the weakness hit, and close cleanly (~4-6s clip).
    const recCtx = await browser.newContext({
      viewport: { width: VIEWS.mobile.width, height: VIEWS.mobile.height },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
      recordVideo: { dir: videoTmp, size: { width: VIEWS.mobile.width, height: VIEWS.mobile.height } },
    })
    await recCtx.addInitScript(
      ([tok, w]) => {
        ;(globalThis as any).localStorage.setItem('qrm.token', tok!)
        ;(globalThis as any).localStorage.setItem('qrm.lang', 'zh-TW')
        if (w) (globalThis as any).localStorage.setItem('qrm.world', w)
      },
      [token, world],
    )
    const recPage = await recCtx.newPage()
    const recGame = new Game(recPage, VIEWS.mobile)
    const started = Date.now()
    await recPage.goto(`${server.url}/?e2e&weak=${spec.weakMode}`)
    await recGame.waitScene('battle')
    await recGame.waitFor('fight')
    await recPage.waitForTimeout(350)
    await recGame.tap('fight')
    await recGame.waitFor('move-1')
    await recPage.waitForTimeout(180)
    await recGame.tap('move-1')
    await recGame.until('weak hit turn settled', async () => {
      const ids = await recGame.ids()
      return ids.includes('fight') || ids.includes('next') || !(await recGame.scene()).includes('battle')
    })
    const elapsed = Date.now() - started
    const padMs = Math.max(650, 4200 - elapsed)
    await recPage.waitForTimeout(padMs)

    const video = recPage.video()!
    await recPage.close()
    await recCtx.close()
    const srcPath = await video.path()
    const destPath = join(outDir, `${spec.name}.webm`)
    await copyFile(srcPath, destPath)
    const totalSec = (Date.now() - started) / 1000
    console.log(`ok  clip ${spec.name}.webm (${totalSec.toFixed(1)}s) -> ${destPath}`)
  } finally {
    await server.stop()
    await rm(work, { recursive: true, force: true })
  }
}

async function main() {
  const outDir = resolve(process.argv[2] ?? '/private/tmp/claude-501/s/561225883453/scratchpad/weak-clips')
  await mkdir(outDir, { recursive: true })

  const attackers: Record<Element, { text: string; genome: string }> = {
    fire: await findQrForElement('fire', 'weak-clip-atk'),
    water: await findQrForElement('water', 'weak-clip-atk'),
    wood: await findQrForElement('wood', 'weak-clip-atk'),
    electric: await findQrForElement('electric', 'weak-clip-atk'),
  }
  const defenders: Record<Element, { text: string; genome: string }> = {
    fire: await findQrForElement('fire', 'weak-clip-def'),
    water: await findQrForElement('water', 'weak-clip-def'),
    wood: await findQrForElement('wood', 'weak-clip-def'),
    electric: await findQrForElement('electric', 'weak-clip-def'),
  }

  // Same QR, same attacker, same seed (7), same actions across before/a/b/c/d.
  const compareSpecs: ClipSpec[] = (
    [
      ['before', 'off'],
      ['a', 'a'],
      ['b', 'b'],
      ['c', 'c'],
      ['d', 'd'],
    ] as const
  ).map(([name, weakMode]) => ({
    name,
    weakMode,
    attackerElement: 'water',
    attackerGenome: attackers.water.genome,
    qrText: defenders.fire.text,
  }))

  // Four elemental weakness clips for production hybrid d.
  const elementSpecs: ClipSpec[] = (['fire', 'water', 'wood', 'electric'] as const).map((el) => ({
    name: `d-${el}`,
    weakMode: 'd',
    attackerElement: el,
    attackerGenome: attackers[el].genome,
    qrText: defenders[BEATS[el]].text,
  }))

  const browser = await chromium.launch({ args: LAUNCH_ARGS })
  try {
    for (const spec of [...compareSpecs, ...elementSpecs]) {
      await recordSingleClip(browser, outDir, spec)
    }
  } finally {
    await browser.close()
  }
  console.log(`Recorded 9 clips to ${outDir}`)
}

await main()
