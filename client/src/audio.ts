/** Every sound is synthesised with WebAudio: no audio files. */
import {
  SONGS,
  MusicSession,
  advanceScheduler,
  compileSong,
  createAudioBusGraph,
  createSchedulerState,
  triggerSfx,
  type AudioBusGraph,
  type CompiledSong,
  type SchedulerState,
  type Sfx,
  type SongId,
} from './music/index.ts'

export type { Sfx }

const MUTE_KEY = 'qrm.muted'
const CROSSFADE_SEC = 0.3
const LOOKAHEAD_SEC = 0.2
const SCHEDULER_INTERVAL_MS = 50

const compiledCache = new Map<SongId, CompiledSong>()
function getCompiledSong(id: SongId): CompiledSong {
  let compiled = compiledCache.get(id)
  if (!compiled) {
    compiled = compileSong(SONGS[id])
    compiledCache.set(id, compiled)
  }
  return compiled
}

function readMuted(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

class Sound {
  muted = readMuted()
  private context: AudioContext | null = null
  private graph: AudioBusGraph | null = null
  private song: SongId | null = null
  private activeSession: MusicSession | null = null
  private fadingSessions = new Set<MusicSession>()
  private schedulerState: SchedulerState = createSchedulerState()
  private timer: number | undefined
  private visibilityBound = false
  private hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'

  /** Browsers only allow audio after a user gesture. */
  unlock() {
    this.bindVisibility()
    if (this.context) {
      if (!this.hidden) void this.context.resume()
      return
    }
    this.context = new AudioContext()
    this.graph = createAudioBusGraph(this.context, this.muted)
    if (this.song && !this.hidden) {
      this.startSong(this.song, false)
    }
  }

  private bindVisibility() {
    if (this.visibilityBound || typeof document === 'undefined') return
    this.visibilityBound = true
    document.addEventListener('visibilitychange', () => {
      this.hidden = document.visibilityState === 'hidden'
      if (!this.context) return
      if (this.hidden) {
        this.stopScheduler()
        void this.context.suspend()
      } else {
        void this.context.resume()
        if (this.activeSession) {
          // Reset audio cursor forward so suspended time never emits catch-up bursts.
          this.schedulerState = {
            ...this.schedulerState,
            nextStepTime: this.context.currentTime + 0.06,
            started: true,
          }
          this.startScheduler()
        } else if (this.song) {
          this.startSong(this.song, false)
        }
      }
    })
  }

  toggleMute() {
    this.muted = !this.muted
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0')
    } catch {
      // Ignore storage failures in restricted contexts.
    }
    if (this.graph && this.context) {
      const now = this.context.currentTime
      this.graph.master.gain.cancelScheduledValues(now)
      this.graph.master.gain.setValueAtTime(this.muted ? 0 : 1, now)
    }
  }

  /** Briefly ducks the music bus on heavy hits so SFX stay punchy. */
  duck(db = -4, recoverMs = 200) {
    if (!this.context || !this.graph || this.muted) return
    const now = this.context.currentTime
    const targetGain = 10 ** (db / 20)
    const gain = this.graph.musicBus.gain
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(Math.max(0.05, gain.value), now)
    gain.linearRampToValueAtTime(targetGain, now + 0.015)
    gain.linearRampToValueAtTime(1, now + Math.max(0.05, recoverMs / 1000))
  }

  play(effect: Sfx) {
    if (!this.context || !this.graph || this.muted) return
    if (effect === 'super' || effect === 'weakFire' || effect === 'weakWater' || effect === 'weakElectric' || effect === 'weakWood') {
      this.duck(-4, 200)
    }
    triggerSfx(this.context, this.graph.sfxBus, effect, this.context.currentTime)
  }

  music(song: SongId | null) {
    if (song === this.song) return
    this.song = song
    if (!this.context || !this.graph) return
    if (song === null) {
      this.fadeOutActive(CROSSFADE_SEC)
      return
    }
    if (this.hidden) {
      this.fadeOutActive(0.05)
      return
    }
    this.startSong(song, this.activeSession !== null)
  }

  private fadeOutActive(fadeSec: number) {
    this.stopScheduler()
    // Dispose any older already-fading sessions quickly so rapid scene changes never stack songs.
    for (const stale of this.fadingSessions) {
      stale.dispose()
    }
    this.fadingSessions.clear()

    if (this.activeSession) {
      const prev = this.activeSession
      this.activeSession = null
      this.fadingSessions.add(prev)
      prev.fadeOut(fadeSec, () => this.fadingSessions.delete(prev))
    }
  }

  private startSong(songId: SongId, crossfade: boolean) {
    this.fadeOutActive(crossfade ? CROSSFADE_SEC : 0.05)
    const ctx = this.context!
    const compiled = getCompiledSong(songId)
    const session = new MusicSession(ctx, this.graph!.musicBus, compiled, {
      fadeInSec: crossfade ? CROSSFADE_SEC : 0.06,
      startTime: ctx.currentTime,
    })
    this.activeSession = session
    this.schedulerState = createSchedulerState()
    this.tickScheduler()
    this.startScheduler()
  }

  private stopScheduler() {
    if (this.timer !== undefined) {
      window.clearInterval(this.timer)
      this.timer = undefined
    }
  }

  private startScheduler() {
    this.stopScheduler()
    if (!this.context || !this.activeSession || this.hidden) return
    this.timer = window.setInterval(() => this.tickScheduler(), SCHEDULER_INTERVAL_MS)
  }

  private tickScheduler() {
    if (!this.context || !this.activeSession || this.hidden) return
    if (this.context.state === 'suspended') return
    const result = advanceScheduler(this.schedulerState, this.activeSession.song, this.context.currentTime, {
      lookaheadSec: LOOKAHEAD_SEC,
      startOffsetSec: 0.04,
      maxLagSec: 0.5,
    })
    this.schedulerState = result.state
    if (!this.muted) {
      for (const step of result.steps) {
        this.activeSession.triggerStep(step)
      }
    }
  }

  /** Diagnostics exposed only via `?e2e` test hooks. */
  debugState() {
    return {
      song: this.song,
      muted: this.muted,
      contextState: this.context?.state ?? 'uninitialized',
      activeSessions: this.activeSession ? 1 : 0,
      fadingSessions: this.fadingSessions.size,
    }
  }
}

export const sound = new Sound()
