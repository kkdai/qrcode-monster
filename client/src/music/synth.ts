import { compileSong, midiToFreq } from './parser.ts'
import { advanceScheduler, createSchedulerState, stepSpanDurationSec, type ScheduledStep } from './scheduler.ts'
import type {
  CompiledModernSong,
  CompiledSong,
  DrumKind,
  PulseWaveKind,
  SongData,
  VoiceConfig,
} from './types.ts'

const DUTY_BY_KIND: Record<PulseWaveKind, number> = {
  pulse12: 0.125,
  pulse25: 0.25,
  pulse50: 0.5,
}

const HARMONICS = 36
const pulseCache = new WeakMap<BaseAudioContext, Map<PulseWaveKind, PeriodicWave>>()
const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>()

/** Cached PeriodicWave per BaseAudioContext so oscillators never rebuild Fourier tables. */
export function getPulseWave(ctx: BaseAudioContext, kind: PulseWaveKind): PeriodicWave {
  let map = pulseCache.get(ctx)
  if (!map) {
    map = new Map()
    pulseCache.set(ctx, map)
  }
  let wave = map.get(kind)
  if (!wave) {
    const duty = DUTY_BY_KIND[kind]
    const real = new Float32Array(HARMONICS + 1)
    const imag = new Float32Array(HARMONICS + 1)
    for (let n = 1; n <= HARMONICS; n++) {
      real[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty)
    }
    wave = ctx.createPeriodicWave(real, imag, { disableNormalization: false })
    map.set(kind, wave)
  }
  return wave
}

/** Deterministic white-noise buffer cached per BaseAudioContext. */
export function getNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let buffer = noiseCache.get(ctx)
  if (!buffer) {
    const length = Math.max(1, Math.floor(ctx.sampleRate * 0.6))
    buffer = ctx.createBuffer(1, length, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    let seed = 0x517cc1b7
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      data[i] = (seed / 0xffffffff) * 2 - 1
    }
    noiseCache.set(ctx, buffer)
  }
  return buffer
}

export interface AudioBusGraph {
  musicBus: GainNode
  sfxBus: GainNode
  master: GainNode
  compressor: DynamicsCompressorNode
}

/** Separate music and SFX buses -> master -> safety limiter compressor -> destination. */
export function createAudioBusGraph(ctx: BaseAudioContext, muted = false): AudioBusGraph {
  const musicBus = ctx.createGain()
  const sfxBus = ctx.createGain()
  sfxBus.gain.value = 1.4
  const master = ctx.createGain()
  master.gain.value = muted ? 0 : 1

  const compressor = ctx.createDynamicsCompressor()
  compressor.threshold.value = -3
  compressor.knee.value = 6
  compressor.ratio.value = 12
  compressor.attack.value = 0.003
  compressor.release.value = 0.12

  musicBus.connect(master)
  sfxBus.connect(master)
  master.connect(compressor)
  compressor.connect(ctx.destination)

  return { musicBus, sfxBus, master, compressor }
}

interface VoiceNodes {
  config: VoiceConfig
  input: GainNode
  nodes: AudioNode[]
}

function isPulse(wave: VoiceConfig['wave']): wave is PulseWaveKind {
  return wave === 'pulse12' || wave === 'pulse25' || wave === 'pulse50'
}

/**
 * Owns the WebAudio nodes for one song playback on any BaseAudioContext.
 * Ephemeral per-note sources disconnect on ended; session buses disconnect on dispose.
 */
export class MusicSession {
  readonly song: CompiledSong
  private readonly ctx: BaseAudioContext
  private readonly trackGain: GainNode
  private readonly songGain: GainNode
  private readonly legacyDest: AudioNode
  private readonly voices = new Map<string, VoiceNodes>()
  private readonly sessionNodes: AudioNode[] = []
  private readonly noise: AudioBuffer
  private disposed = false

  constructor(
    ctx: BaseAudioContext,
    destination: AudioNode,
    song: CompiledSong,
    options: { fadeInSec?: number; startTime?: number } = {},
  ) {
    this.ctx = ctx
    this.song = song
    this.noise = getNoiseBuffer(ctx)

    this.trackGain = ctx.createGain()
    this.songGain = ctx.createGain()
    this.songGain.gain.value = song.gain
    const startAt = options.startTime ?? ctx.currentTime
    const fadeIn = options.fadeInSec ?? 0
    if (fadeIn > 0) {
      this.trackGain.gain.setValueAtTime(0.0001, startAt)
      this.trackGain.gain.linearRampToValueAtTime(1, startAt + fadeIn)
    } else {
      this.trackGain.gain.setValueAtTime(1, startAt)
    }
    if (song.kind === 'modern') {
      this.songGain.connect(this.trackGain)
      this.legacyDest = this.songGain
      this.buildModernVoices(song)
    } else {
      // Gentle leveling tames sparse legacy transients so all 5 tracks sit in [-26, -23] dBFS RMS with peak <= -6 dBFS.
      const drive = ctx.createGain()
      drive.gain.value = 4.2
      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -14
      comp.knee.value = 8
      comp.ratio.value = 8
      comp.attack.value = 0.001
      comp.release.value = 0.1
      drive.connect(comp)
      comp.connect(this.songGain)
      this.songGain.connect(this.trackGain)
      this.sessionNodes.push(drive, comp)
      this.legacyDest = drive
    }
    this.trackGain.connect(destination)
    this.sessionNodes.push(this.songGain, this.trackGain)
  }

  private buildModernVoices(song: CompiledModernSong) {
    let delayInput: GainNode | null = null
    if (song.delay && song.delay.wet > 0) {
      delayInput = this.ctx.createGain()
      const delay = this.ctx.createDelay(Math.max(1, song.delay.time + 0.1))
      delay.delayTime.value = song.delay.time
      const feedback = this.ctx.createGain()
      feedback.gain.value = Math.min(0.3, Math.max(0, song.delay.feedback))
      const wet = this.ctx.createGain()
      wet.gain.value = song.delay.wet

      delayInput.connect(delay)
      if (song.delay.lowpass) {
        const lp = this.ctx.createBiquadFilter()
        lp.type = 'lowpass'
        lp.frequency.value = song.delay.lowpass
        delay.connect(lp)
        lp.connect(feedback)
        lp.connect(wet)
        this.sessionNodes.push(lp)
      } else {
        delay.connect(feedback)
        delay.connect(wet)
      }
      feedback.connect(delay)
      wet.connect(this.songGain)
      this.sessionNodes.push(delayInput, delay, feedback, wet)
    }

    for (const cfg of song.voices) {
      const nodes: AudioNode[] = []
      const input = this.ctx.createGain()
      input.gain.value = cfg.gain
      nodes.push(input)
      let tail: AudioNode = input

      if (cfg.highpass) {
        const hp = this.ctx.createBiquadFilter()
        hp.type = 'highpass'
        hp.frequency.value = cfg.highpass
        tail.connect(hp)
        tail = hp
        nodes.push(hp)
      }

      if (cfg.lowpass) {
        const lp = this.ctx.createBiquadFilter()
        lp.type = 'lowpass'
        lp.frequency.value = cfg.lowpass
        if (cfg.lowpassQ !== undefined) lp.Q.value = cfg.lowpassQ
        tail.connect(lp)
        tail = lp
        nodes.push(lp)
      }

      if (typeof this.ctx.createStereoPanner === 'function' && cfg.pan) {
        const panner = this.ctx.createStereoPanner()
        panner.pan.value = Math.max(-1, Math.min(1, cfg.pan))
        tail.connect(panner)
        tail = panner
        nodes.push(panner)
      }

      tail.connect(this.songGain)

      if (delayInput && cfg.delaySend && cfg.delaySend > 0) {
        const send = this.ctx.createGain()
        send.gain.value = cfg.delaySend
        tail.connect(send)
        send.connect(delayInput)
        nodes.push(send)
      }

      this.voices.set(cfg.id, { config: cfg, input, nodes })
      this.sessionNodes.push(...nodes)
    }
  }

  triggerStep(step: ScheduledStep) {
    if (this.disposed) return
    if (step.kind === 'legacy') {
      if (step.leadMidi !== null) this.triggerLegacyTone(step.leadMidi, step.time, step.stepDurationSec * 0.9, 'square', 0.035)
      if (step.bassMidi !== null) this.triggerLegacyTone(step.bassMidi, step.time, step.stepDurationSec * 0.9, 'triangle', 0.09)
      return
    }
    const song = this.song as CompiledModernSong
    for (const event of step.events) {
      const voice = this.voices.get(event.voiceId)
      if (!voice) continue
      if (event.kind === 'drums') {
        for (const hit of event.hits) this.triggerDrum(hit.kind, step.time, hit.velocity, voice.input)
      } else {
        const durSec = stepSpanDurationSec(song, step.stepInBar, event.durationSteps)
        const chordScale = event.midis.length > 1 ? 1 / Math.sqrt(event.midis.length) : 1
        for (const midi of event.midis) {
          this.triggerNote(voice.config, voice.input, midi, step.time, durSec, event.velocity * chordScale)
        }
      }
    }
  }

  private triggerLegacyTone(midi: number, at: number, length: number, wave: OscillatorType, volume: number) {
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(volume, at)
    gain.gain.exponentialRampToValueAtTime(0.001, at + length)
    gain.connect(this.legacyDest)

    const osc = this.ctx.createOscillator()
    osc.type = wave
    osc.frequency.setValueAtTime(midiToFreq(midi), at)
    osc.connect(gain)
    osc.onended = () => {
      osc.disconnect()
      gain.disconnect()
    }
    osc.start(at)
    osc.stop(at + length + 0.005)
  }

  private triggerNote(
    cfg: VoiceConfig,
    dest: GainNode,
    midi: number,
    at: number,
    durationSec: number,
    velocity: number,
  ) {
    const { attack, decay, sustain, release } = cfg.adsr
    const peak = Math.max(0.0001, velocity)
    const sustainLevel = Math.max(0.0001, peak * sustain)
    const noteOff = at + Math.max(0.025, durationSec * 0.94)
    const stopAt = noteOff + release + 0.015

    const env = this.ctx.createGain()
    env.gain.setValueAtTime(0.0001, at)
    env.gain.linearRampToValueAtTime(peak, at + attack)
    const decayEnd = at + attack + decay
    if (decayEnd < noteOff) {
      env.gain.linearRampToValueAtTime(sustainLevel, decayEnd)
      env.gain.setValueAtTime(sustainLevel, noteOff)
    } else {
      const frac = decay > 0 ? Math.max(0, Math.min(1, (noteOff - (at + attack)) / decay)) : 1
      const levelAtOff = peak + (sustainLevel - peak) * frac
      env.gain.linearRampToValueAtTime(Math.max(0.0001, levelAtOff), noteOff)
    }
    env.gain.exponentialRampToValueAtTime(0.0001, noteOff + release)
    env.connect(dest)

    const osc = this.ctx.createOscillator()
    if (isPulse(cfg.wave)) {
      osc.setPeriodicWave(getPulseWave(this.ctx, cfg.wave))
    } else if (cfg.wave !== 'drums') {
      osc.type = cfg.wave
    }
    osc.frequency.setValueAtTime(midiToFreq(midi), at)
    osc.connect(env)

    let lfo: OscillatorNode | null = null
    let lfoGain: GainNode | null = null
    if (cfg.vibrato && cfg.vibrato.depth > 0) {
      const vibDelay = cfg.vibrato.delay ?? 0
      if (noteOff - at > vibDelay + 0.04) {
        lfo = this.ctx.createOscillator()
        lfo.type = 'sine'
        lfo.frequency.setValueAtTime(cfg.vibrato.rate, at)
        lfoGain = this.ctx.createGain()
        lfoGain.gain.setValueAtTime(0, at)
        lfoGain.gain.setValueAtTime(0, at + vibDelay)
        lfoGain.gain.linearRampToValueAtTime(cfg.vibrato.depth, at + vibDelay + 0.12)
        lfo.connect(lfoGain)
        lfoGain.connect(osc.detune)
        lfo.start(at + vibDelay)
        lfo.stop(stopAt)
      }
    }

    osc.onended = () => {
      osc.disconnect()
      env.disconnect()
      lfo?.disconnect()
      lfoGain?.disconnect()
    }
    osc.start(at)
    osc.stop(stopAt)
  }

  private triggerDrum(kind: DrumKind, at: number, velocity: number, dest: GainNode) {
    const v = Math.max(0.01, velocity)
    switch (kind) {
      case 'kick': {
        // Sine pitch drop from upper bass so phone speakers still feel the punch.
        const osc = this.ctx.createOscillator()
        const gain = this.ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(150, at)
        osc.frequency.exponentialRampToValueAtTime(46, at + 0.095)
        gain.gain.setValueAtTime(v * 0.95, at)
        gain.gain.exponentialRampToValueAtTime(0.0008, at + 0.15)
        osc.connect(gain)
        gain.connect(dest)
        osc.onended = () => {
          osc.disconnect()
          gain.disconnect()
        }
        osc.start(at)
        osc.stop(at + 0.16)
        break
      }
      case 'snare': {
        const src = this.ctx.createBufferSource()
        src.buffer = this.noise
        const bp = this.ctx.createBiquadFilter()
        bp.type = 'bandpass'
        bp.frequency.value = 1800
        bp.Q.value = 0.85
        const nGain = this.ctx.createGain()
        nGain.gain.setValueAtTime(v * 0.55, at)
        nGain.gain.exponentialRampToValueAtTime(0.001, at + 0.125)
        src.connect(bp)
        bp.connect(nGain)
        nGain.connect(dest)
        src.onended = () => {
          src.disconnect()
          bp.disconnect()
          nGain.disconnect()
        }
        src.start(at)
        src.stop(at + 0.135)

        const body = this.ctx.createOscillator()
        body.type = 'triangle'
        body.frequency.setValueAtTime(200, at)
        body.frequency.exponentialRampToValueAtTime(115, at + 0.065)
        const bGain = this.ctx.createGain()
        bGain.gain.setValueAtTime(v * 0.42, at)
        bGain.gain.exponentialRampToValueAtTime(0.001, at + 0.075)
        body.connect(bGain)
        bGain.connect(dest)
        body.onended = () => {
          body.disconnect()
          bGain.disconnect()
        }
        body.start(at)
        body.stop(at + 0.085)
        break
      }
      case 'hihat':
      case 'openhat': {
        const len = kind === 'openhat' ? 0.18 : 0.048
        const src = this.ctx.createBufferSource()
        src.buffer = this.noise
        const hp = this.ctx.createBiquadFilter()
        hp.type = 'highpass'
        hp.frequency.value = 6800
        const gain = this.ctx.createGain()
        gain.gain.setValueAtTime(v * (kind === 'openhat' ? 0.34 : 0.28), at)
        gain.gain.exponentialRampToValueAtTime(0.0008, at + len)
        src.connect(hp)
        hp.connect(gain)
        gain.connect(dest)
        src.onended = () => {
          src.disconnect()
          hp.disconnect()
          gain.disconnect()
        }
        src.start(at)
        src.stop(at + len + 0.01)
        break
      }
      case 'shaker': {
        const src = this.ctx.createBufferSource()
        src.buffer = this.noise
        const bp = this.ctx.createBiquadFilter()
        bp.type = 'bandpass'
        bp.frequency.value = 5400
        bp.Q.value = 1.6
        const gain = this.ctx.createGain()
        gain.gain.setValueAtTime(0.0001, at)
        gain.gain.linearRampToValueAtTime(v * 0.28, at + 0.012)
        gain.gain.exponentialRampToValueAtTime(0.0008, at + 0.068)
        src.connect(bp)
        bp.connect(gain)
        gain.connect(dest)
        src.onended = () => {
          src.disconnect()
          bp.disconnect()
          gain.disconnect()
        }
        src.start(at)
        src.stop(at + 0.078)
        break
      }
      case 'rim': {
        const osc = this.ctx.createOscillator()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(760, at)
        osc.frequency.exponentialRampToValueAtTime(380, at + 0.028)
        const gain = this.ctx.createGain()
        gain.gain.setValueAtTime(v * 0.45, at)
        gain.gain.exponentialRampToValueAtTime(0.0008, at + 0.035)
        osc.connect(gain)
        gain.connect(dest)
        osc.onended = () => {
          osc.disconnect()
          gain.disconnect()
        }
        osc.start(at)
        osc.stop(at + 0.045)
        break
      }
      case 'tom':
      case 'lowtom': {
        const startHz = kind === 'tom' ? 210 : 145
        const endHz = kind === 'tom' ? 110 : 72
        const osc = this.ctx.createOscillator()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(startHz, at)
        osc.frequency.exponentialRampToValueAtTime(endHz, at + 0.12)
        const gain = this.ctx.createGain()
        gain.gain.setValueAtTime(v * 0.65, at)
        gain.gain.exponentialRampToValueAtTime(0.0008, at + 0.14)
        osc.connect(gain)
        gain.connect(dest)
        osc.onended = () => {
          osc.disconnect()
          gain.disconnect()
        }
        osc.start(at)
        osc.stop(at + 0.15)
        break
      }
    }
  }

  fadeOut(fadeSec: number, onDone?: () => void) {
    if (this.disposed) return
    const now = this.ctx.currentTime
    const current = Math.max(0.0001, this.trackGain.gain.value)
    this.trackGain.gain.cancelScheduledValues(now)
    this.trackGain.gain.setValueAtTime(current, now)
    this.trackGain.gain.linearRampToValueAtTime(0.0001, now + fadeSec)
    const cleanupMs = Math.ceil((fadeSec + 0.06) * 1000)
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        this.dispose()
        onDone?.()
      }, cleanupMs)
    } else {
      this.dispose()
      onDone?.()
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    for (const node of this.sessionNodes) {
      try {
        node.disconnect()
      } catch {
        // Already disconnected.
      }
    }
    this.sessionNodes.length = 0
    this.voices.clear()
  }
}

/** Schedules an entire song onto an OfflineAudioContext through the real engine bus graph. */
export async function renderSongOffline(
  songData: SongData,
  durationSec: number,
  sampleRate = 44100,
): Promise<AudioBuffer> {
  const compiled = compileSong(songData)
  const totalFrames = Math.ceil(durationSec * sampleRate)
  const ctx = new OfflineAudioContext(2, totalFrames, sampleRate)
  const graph = createAudioBusGraph(ctx, false)
  const session = new MusicSession(ctx, graph.musicBus, compiled, { fadeInSec: 0, startTime: 0 })

  const state = createSchedulerState()
  const { steps } = advanceScheduler(state, compiled, 0, {
    lookaheadSec: durationSec,
    startOffsetSec: 0,
    maxLagSec: Infinity,
  })
  for (const step of steps) {
    if (step.time < durationSec - 0.02) session.triggerStep(step)
  }

  // Gentle fade at the tail so the rendered WAV never clicks at EOF.
  const fadeStart = Math.max(0, durationSec - 0.35)
  graph.musicBus.gain.setValueAtTime(1, fadeStart)
  graph.musicBus.gain.linearRampToValueAtTime(0.0001, durationSec)

  return ctx.startRendering()
}
