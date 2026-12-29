/** Renders old/new town & battle WAVs + index.html, audits all 7 engine tracks, and audits SFX vs battle mix. */
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { build } from 'vite'

const SAMPLE_RATE = 44100
const MAX_DURATION_SEC = 100
const ALL_SONG_IDS = ['town', 'battle', 'market', 'harbor', 'arcade', 'mountain', 'tower'] as const
const AUDIT_SFX = ['blip', 'confirm', 'hitLight', 'hit', 'super', 'weakFire', 'weakWater', 'weakElectric', 'weakWood'] as const
type SongId = (typeof ALL_SONG_IDS)[number]
type AuditSfx = (typeof AUDIT_SFX)[number]

const OLD_SONGS = {
  town: {
    tempo: 104,
    lead: 'e5..g5..a5g5e5..d5..c5..d5e5g4......f5..a5..c6a5g5..e5..d5..c5d5e5......e5..g5..a5g5e5..d5..c5..a4c5d5......c5..e5..g5e5d5..b4..d5..c5......',
    bass: 'c3..g3..c3..g3..a2..e3..c3..g3..f2..c3..f2..c3..g2..d3..c3..g3..c3..g3..c3..g3..a2..e3..d3..a3..f2..c3..a2..e3..g2..d3..c3..g3..',
  },
  battle: {
    tempo: 152,
    lead: 'a4a4c5a4e5..d5c5a4a4c5a4g5..e5..f4f4a4f4c5..a4f4g4g4b4g4d5e5d5b4a4a4c5a4e5..g5e5a5..g5e5d5..c5d5f5e5d5c5b4..g4..a4..e5..a5......',
    bass: 'a2a3a2a3a2a3a2a3a2a3a2a3a2a3a2a3f2f3f2f3f2f3f2f3g2g3g2g3g2g3g2g3a2a3a2a3a2a3a2a3a2a3a2a3a2a3a2a3d2d3d2d3g2g3g2g3a2a3a2a3a2e3a3e3',
  },
} as const

interface TrackMetrics {
  name: string
  durationSec: number
  peakLinear: number
  peakDbfs: number
  rmsDbfs: number
  clipCount: number
  clipped: boolean
  longestSilenceSec: number
}

interface SfxMetrics {
  name: AuditSfx
  peakLinear: number
  peakDbfs: number
  clipped: boolean
}

interface RenderPayload {
  metrics: TrackMetrics
  wavBase64: string | null
}

async function bundleMusicEngine(): Promise<string> {
  const entry = fileURLToPath(new URL('../client/src/music/index.ts', import.meta.url))
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      minify: false,
      lib: {
        entry,
        name: 'QrmMusic',
        formats: ['iife'],
        fileName: () => 'music.js',
      },
    },
  })
  const first = Array.isArray(output) ? output[0] : output
  if (!first || !('output' in first)) throw new Error('Failed to bundle music engine')
  const chunk = first.output.find((item) => item.type === 'chunk')
  if (!chunk || chunk.type !== 'chunk') throw new Error('No JS chunk produced for music engine')
  return chunk.code
}

function buildHtml(results: TrackMetrics[]): string {
  const byName = new Map(results.map((r) => [r.name, r]))
  const fmt = (r: TrackMetrics) =>
    `${r.durationSec.toFixed(1)}s · Peak ${r.peakDbfs.toFixed(2)} dBFS · RMS ${r.rmsDbfs.toFixed(2)} dBFS · Clip ${r.clipped ? `YES (${r.clipCount})` : 'no'} · Max silence ${r.longestSilenceSec.toFixed(2)}s`

  const card = (id: string, title: string) => {
    const m = byName.get(id)!
    return `
      <div class="card">
        <h3>${title}</h3>
        <audio controls preload="metadata" src="${id}.wav"></audio>
        <p class="meta">${fmt(m)}</p>
      </div>`
  }

  const townNew = byName.get('town-new')!
  const battleNew = byName.get('battle-new')!
  const rmsDelta = Math.abs(townNew.rmsDbfs - battleNew.rmsDbfs)

  return `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>QRM Music Audition — Old vs New</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #161326; color: #f4f1ea; margin: 0; padding: 24px; }
    h1 { margin: 0 0 8px; font-size: 22px; }
    .summary { color: #b9b2d3; margin-bottom: 24px; font-size: 14px; }
    .row { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; margin-bottom: 24px; }
    .card { background: #231e3a; border: 1px solid #3c345e; border-radius: 10px; padding: 16px; }
    .card h3 { margin: 0 0 10px; font-size: 16px; }
    audio { width: 100%; }
    .meta { margin: 10px 0 0; font-size: 12px; color: #c8c2e0; }
  </style>
</head>
<body>
  <h1>QRM Music Audition (44.1 kHz Stereo WAV)</h1>
  <div class="summary">New Town vs Battle RMS diff: ${rmsDelta.toFixed(2)} dB (target ≤ 4.0 dB)</div>
  <div class="row">
    ${card('town-old', 'Town — Old (2-voice legacy)')}
    ${card('town-new', 'Town — New (engine)')}
  </div>
  <div class="row">
    ${card('battle-old', 'Battle — Old (2-voice legacy)')}
    ${card('battle-new', 'Battle — New (engine)')}
  </div>
</body>
</html>
`
}

function formatLine(m: TrackMetrics): string {
  return `${m.name.padEnd(11)} | len=${m.durationSec.toFixed(2).padStart(6)}s | peak=${m.peakDbfs.toFixed(2).padStart(6)} dBFS (${m.peakLinear.toFixed(4)}) | rms=${m.rmsDbfs.toFixed(2).padStart(6)} dBFS | clip=${m.clipped ? `YES(${m.clipCount})` : 'no '} | maxSilence=${m.longestSilenceSec.toFixed(3)}s`
}

async function main() {
  const outDir = resolve(process.argv[2] ?? '/tmp/qrm-music-out')
  await mkdir(outDir, { recursive: true })

  const engineBundle = await bundleMusicEngine()
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await page.setContent('<!doctype html><html><body></body></html>')
    await page.addScriptTag({ content: engineBundle })

    const renderTrackInBrowser = async (
      name: string,
      mode: 'old' | 'new',
      songKey: SongId,
      includeWav: boolean,
    ): Promise<RenderPayload> =>
      page.evaluate(
        async ({ name, mode, songKey, oldSongs, sampleRate, maxDuration, includeWav }) => {
          const g = globalThis as any
          const QrmMusic = g.QrmMusic

          const renderOld = async (def: { tempo: number; lead: string; bass: string }) => {
            const semitones: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }
            const freq = (note: string) => 440 * 2 ** ((semitones[note[0]!]! - 9) / 12 + (Number(note[1]) - 4))
            const stepLen = 60 / def.tempo / 2
            const loopSteps = Math.max(def.lead.length / 2, def.bass.length / 2)
            const durationSec = Math.min(maxDuration, loopSteps * stepLen * 1.25)
            const totalFrames = Math.ceil(durationSec * sampleRate)
            const ctx = new g.OfflineAudioContext(2, totalFrames, sampleRate)
            const out = ctx.createGain()
            out.gain.value = 1
            out.connect(ctx.destination)

            let step = 0
            let due = 0
            while (due < durationSec - 0.02) {
              for (const [line, wave, volume] of [
                [def.lead, 'square', 0.035],
                [def.bass, 'triangle', 0.09],
              ] as const) {
                const note = line.slice((step % (line.length / 2)) * 2).slice(0, 2)
                if (note !== '..') {
                  const gain = ctx.createGain()
                  gain.gain.setValueAtTime(volume, due)
                  gain.gain.exponentialRampToValueAtTime(0.001, due + stepLen * 0.9)
                  gain.connect(out)
                  const osc = ctx.createOscillator()
                  osc.type = wave
                  osc.frequency.setValueAtTime(freq(note), due)
                  osc.connect(gain)
                  osc.start(due)
                  osc.stop(due + stepLen * 0.9 + 0.005)
                }
              }
              step += 1
              due += stepLen
            }
            const fadeStart = Math.max(0, durationSec - 0.35)
            out.gain.setValueAtTime(1, fadeStart)
            out.gain.linearRampToValueAtTime(0.0001, durationSec)
            return ctx.startRendering()
          }

          let buffer: { getChannelData(ch: number): Float32Array; numberOfChannels: number; length: number }
          if (mode === 'old') {
            buffer = await renderOld(oldSongs[songKey as 'town' | 'battle'])
          } else {
            const songData = QrmMusic.SONGS[songKey]
            const compiled = QrmMusic.compileSong(songData)
            const introSec = compiled.kind === 'modern' ? compiled.introDurationSec : 0
            const durationSec = Math.min(maxDuration, introSec + compiled.loopDurationSec * 1.25)
            buffer = await QrmMusic.renderSongOffline(songData, durationSec, sampleRate)
          }

          const left = buffer.getChannelData(0)
          const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left
          const length = buffer.length

          let peakLinear = 0
          let sumSq = 0
          let clipCount = 0
          let curSilence = 0
          let maxSilence = 0
          const silenceThresh = 1e-4

          for (let i = 0; i < length; i++) {
            const l = left[i]!
            const r = right[i]!
            const al = Math.abs(l)
            const ar = Math.abs(r)
            const m = al > ar ? al : ar
            if (m > peakLinear) peakLinear = m
            if (al >= 0.99) clipCount++
            if (ar >= 0.99) clipCount++
            sumSq += l * l + r * r
            if (m < silenceThresh) {
              curSilence++
              if (curSilence > maxSilence) maxSilence = curSilence
            } else {
              curSilence = 0
            }
          }

          const rmsLinear = Math.sqrt(sumSq / (length * 2))
          const peakDbfs = peakLinear > 0 ? 20 * Math.log10(peakLinear) : -Infinity
          const rmsDbfs = rmsLinear > 0 ? 20 * Math.log10(rmsLinear) : -Infinity

          let wavBase64: string | null = null
          if (includeWav) {
            const dataBytes = length * 4
            const wav = new ArrayBuffer(44 + dataBytes)
            const view = new DataView(wav)
            const writeStr = (off: number, str: string) => {
              for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i))
            }
            writeStr(0, 'RIFF')
            view.setUint32(4, 36 + dataBytes, true)
            writeStr(8, 'WAVE')
            writeStr(12, 'fmt ')
            view.setUint32(16, 16, true)
            view.setUint16(20, 1, true)
            view.setUint16(22, 2, true)
            view.setUint32(24, sampleRate, true)
            view.setUint32(28, sampleRate * 4, true)
            view.setUint16(32, 4, true)
            view.setUint16(34, 16, true)
            writeStr(36, 'data')
            view.setUint32(40, dataBytes, true)

            let offset = 44
            for (let i = 0; i < length; i++) {
              const cl = Math.max(-1, Math.min(1, left[i]!))
              const cr = Math.max(-1, Math.min(1, right[i]!))
              view.setInt16(offset, cl < 0 ? cl * 0x8000 : cl * 0x7fff, true)
              view.setInt16(offset + 2, cr < 0 ? cr * 0x8000 : cr * 0x7fff, true)
              offset += 4
            }

            const bytes = new Uint8Array(wav)
            const chunkSize = 0x8000
            const parts: string[] = []
            for (let i = 0; i < bytes.length; i += chunkSize) {
              parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)))
            }
            wavBase64 = btoa(parts.join(''))
          }

          return {
            metrics: {
              name,
              durationSec: length / sampleRate,
              peakLinear,
              peakDbfs,
              rmsDbfs,
              clipCount,
              clipped: clipCount > 0,
              longestSilenceSec: maxSilence / sampleRate,
            },
            wavBase64,
          }
        },
        { name, mode, songKey, oldSongs: OLD_SONGS, sampleRate: SAMPLE_RATE, maxDuration: MAX_DURATION_SEC, includeWav },
      )

    const auditSfxInBrowser = async (): Promise<{
      standalone: SfxMetrics[]
      mixedWithBattle: { peakDbfs: number; clipped: boolean; clipCount: number }
    }> =>
      page.evaluate(
        async ({ sfxList, sampleRate }) => {
          const g = globalThis as any
          const QrmMusic = g.QrmMusic

          const measure = (buf: { getChannelData(ch: number): Float32Array; numberOfChannels: number; length: number }) => {
            const left = buf.getChannelData(0)
            const right = buf.numberOfChannels > 1 ? buf.getChannelData(1) : left
            let peakLinear = 0
            let clipCount = 0
            for (let i = 0; i < buf.length; i++) {
              const al = Math.abs(left[i]!)
              const ar = Math.abs(right[i]!)
              const m = al > ar ? al : ar
              if (m > peakLinear) peakLinear = m
              if (al >= 0.99) clipCount++
              if (ar >= 0.99) clipCount++
            }
            const peakDbfs = peakLinear > 0 ? 20 * Math.log10(peakLinear) : -Infinity
            return { peakLinear, peakDbfs, clipped: clipCount > 0, clipCount }
          }

          const standalone: SfxMetrics[] = []
          for (const name of sfxList) {
            const dur = Math.max(0.4, QrmMusic.sfxDurationSec(name) + 0.1)
            const ctx = new g.OfflineAudioContext(2, Math.ceil(dur * sampleRate), sampleRate)
            const graph = QrmMusic.createAudioBusGraph(ctx, false)
            QrmMusic.triggerSfx(ctx, graph.sfxBus, name, 0.02)
            const rendered = await ctx.startRendering()
            const m = measure(rendered)
            standalone.push({ name, peakLinear: m.peakLinear, peakDbfs: m.peakDbfs, clipped: m.clipped })
          }

          // Mix all audited SFX over battle music through the real engine bus (with -4 dB ducking on super/weak*).
          const mixDur = 14
          const mixCtx = new g.OfflineAudioContext(2, Math.ceil(mixDur * sampleRate), sampleRate)
          const mixGraph = QrmMusic.createAudioBusGraph(mixCtx, false)
          const compiledBattle = QrmMusic.compileSong(QrmMusic.SONGS.battle)
          const session = new QrmMusic.MusicSession(mixCtx, mixGraph.musicBus, compiledBattle, { fadeInSec: 0, startTime: 0 })
          const { steps } = QrmMusic.advanceScheduler(QrmMusic.createSchedulerState(), compiledBattle, 0, {
            lookaheadSec: mixDur,
            startOffsetSec: 0,
            maxLagSec: Infinity,
          })
          for (const step of steps) {
            if (step.time < mixDur - 0.02) session.triggerStep(step)
          }
          sfxList.forEach((name: AuditSfx, i: number) => {
            const at = 3.2 + i * 1.15
            if (name === 'super' || name.startsWith('weak')) {
              const targetGain = 10 ** (-4 / 20)
              mixGraph.musicBus.gain.setValueAtTime(1, at)
              mixGraph.musicBus.gain.linearRampToValueAtTime(targetGain, at + 0.015)
              mixGraph.musicBus.gain.linearRampToValueAtTime(1, at + 0.2)
            }
            QrmMusic.triggerSfx(mixCtx, mixGraph.sfxBus, name, at)
          })
          const mixedBuf = await mixCtx.startRendering()
          const mixedMeasure = measure(mixedBuf)
          return {
            standalone,
            mixedWithBattle: {
              peakDbfs: mixedMeasure.peakDbfs,
              clipped: mixedMeasure.clipped,
              clipCount: mixedMeasure.clipCount,
            },
          }
        },
        { sfxList: AUDIT_SFX, sampleRate: SAMPLE_RATE },
      )

    console.log('=== Audition WAVs (Old vs New) ===')
    const auditionResults: TrackMetrics[] = []
    const wavPlan: Array<[name: string, mode: 'old' | 'new', key: 'town' | 'battle']> = [
      ['town-old', 'old', 'town'],
      ['town-new', 'new', 'town'],
      ['battle-old', 'old', 'battle'],
      ['battle-new', 'new', 'battle'],
    ]
    for (const [name, mode, key] of wavPlan) {
      const { metrics, wavBase64 } = await renderTrackInBrowser(name, mode, key, true)
      await writeFile(join(outDir, `${name}.wav`), Buffer.from(wavBase64!, 'base64'))
      auditionResults.push(metrics)
      console.log(formatLine(metrics))
    }

    console.log('\n=== All 7 Engine Tracks (Target: RMS -26..-23 dBFS, Peak <= -6 dBFS) ===')
    const engineResults: TrackMetrics[] = []
    for (const id of ALL_SONG_IDS) {
      const existing = id === 'town' ? auditionResults.find((r) => r.name === 'town-new') : id === 'battle' ? auditionResults.find((r) => r.name === 'battle-new') : null
      const metrics = existing ? { ...existing, name: id } : (await renderTrackInBrowser(id, 'new', id, false)).metrics
      engineResults.push(metrics)
      console.log(formatLine(metrics))
    }

    const townEngine = engineResults.find((r) => r.name === 'town')!
    const battleEngine = engineResults.find((r) => r.name === 'battle')!
    const rmsDiff = Math.abs(townEngine.rmsDbfs - battleEngine.rmsDbfs)
    console.log(`RMS diff (town vs battle): ${rmsDiff.toFixed(2)} dB`)

    console.log('\n=== SFX Standalone & Mixed With Battle ===')
    const sfxAudit = await auditSfxInBrowser()
    for (const sfx of sfxAudit.standalone) {
      const margin = sfx.peakDbfs - battleEngine.rmsDbfs
      const req = sfx.name === 'blip' || sfx.name === 'confirm' ? 5 : 8
      console.log(
        `${sfx.name.padEnd(11)} | peak=${sfx.peakDbfs.toFixed(2).padStart(6)} dBFS (${sfx.peakLinear.toFixed(4)}) | vs battle RMS: +${margin.toFixed(2)} dB (req >= +${req} dB) | clip=${sfx.clipped ? 'YES' : 'no'}`,
      )
    }
    console.log(
      `battle+sfx  | peak=${sfxAudit.mixedWithBattle.peakDbfs.toFixed(2)} dBFS | clip=${sfxAudit.mixedWithBattle.clipped ? `YES(${sfxAudit.mixedWithBattle.clipCount})` : 'no'}`,
    )

    await writeFile(join(outDir, 'index.html'), buildHtml(auditionResults), 'utf8')
    console.log(`\nWrote 4 WAVs and index.html to ${outDir}`)

    const errors: string[] = []
    for (const m of engineResults) {
      if (m.rmsDbfs < -26 || m.rmsDbfs > -23) {
        errors.push(`${m.name}: RMS ${m.rmsDbfs.toFixed(2)} dBFS outside [-26, -23]`)
      }
      if (m.peakDbfs > -6) {
        errors.push(`${m.name}: Peak ${m.peakDbfs.toFixed(2)} dBFS exceeds -6 dBFS`)
      }
      if (m.clipped) errors.push(`${m.name}: clipped (${m.clipCount} samples)`)
    }
    if (rmsDiff > 4) errors.push(`town vs battle RMS diff ${rmsDiff.toFixed(2)} dB > 4 dB`)
    for (const sfx of sfxAudit.standalone) {
      const margin = sfx.peakDbfs - battleEngine.rmsDbfs
      const req = sfx.name === 'blip' || sfx.name === 'confirm' ? 5 : 8
      if (margin < req) errors.push(`SFX ${sfx.name}: margin +${margin.toFixed(2)} dB < +${req} dB`)
      if (sfx.clipped) errors.push(`SFX ${sfx.name}: clipped`)
    }
    if (sfxAudit.mixedWithBattle.clipped) {
      errors.push(`battle+sfx mixed output clipped (${sfxAudit.mixedWithBattle.clipCount} samples)`)
    }
    if (errors.length > 0) {
      throw new Error(`Audio audit failed:\n- ${errors.join('\n- ')}`)
    }
  } finally {
    await browser.close()
  }
}

await main()
