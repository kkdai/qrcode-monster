import type { CompiledModernSong, CompiledSong, TriggeredEvent } from './types.ts'

export interface SchedulerState {
  /** Monotonic step counter across intro + loop iterations. */
  stepIndex: number
  /** Audio-clock time (seconds) when stepIndex is due. */
  nextStepTime: number
  started: boolean
}

export interface ScheduledModernStep {
  kind: 'modern'
  time: number
  stepIndex: number
  stepInBar: number
  events: readonly TriggeredEvent[]
}

export interface ScheduledLegacyStep {
  kind: 'legacy'
  time: number
  stepIndex: number
  stepDurationSec: number
  leadMidi: number | null
  bassMidi: number | null
}

export type ScheduledStep = ScheduledModernStep | ScheduledLegacyStep

export function createSchedulerState(): SchedulerState {
  return { stepIndex: 0, nextStepTime: 0, started: false }
}

/**
 * Returns the beat offset (in quarter-note beats, 0..4) of a step within a 4/4 bar.
 * For 16th-note resolution with 8th-note swing s in [0.5, 0.75]:
 * sub-step 0 -> 0, sub-step 1 -> s/2, sub-step 2 -> s, sub-step 3 -> s + (1-s)/2.
 */
export function stepOffsetInBarBeats(stepInBar: number, stepsPerBar: number, swing: number): number {
  const stepsPerBeat = stepsPerBar / 4
  const beat = Math.floor(stepInBar / stepsPerBeat)
  const sub = stepInBar % stepsPerBeat
  if (swing === 0.5 || stepsPerBeat < 2) {
    return beat + sub / stepsPerBeat
  }
  const half = stepsPerBeat / 2
  if (sub < half) {
    return beat + (sub / half) * swing
  }
  return beat + swing + ((sub - half) / half) * (1 - swing)
}

/** Exact duration in seconds from stepInBar spanning `spanSteps` steps, honoring swing. */
export function stepSpanDurationSec(song: CompiledModernSong, stepInBar: number, spanSteps: number): number {
  const beatSec = 60 / song.bpm
  const startBeat = stepOffsetInBarBeats(stepInBar, song.stepsPerBar, song.swing)
  const endStep = stepInBar + spanSteps
  const extraBars = Math.floor(endStep / song.stepsPerBar)
  const endStepInBar = endStep % song.stepsPerBar
  const endBeat = extraBars * 4 + stepOffsetInBarBeats(endStepInBar, song.stepsPerBar, song.swing)
  return (endBeat - startBeat) * beatSec
}

export interface AdvanceOptions {
  /** How far ahead of `now` to schedule, in seconds. */
  lookaheadSec: number
  /** Initial lead-in delay when starting live playback, in seconds. */
  startOffsetSec?: number
  /**
   * Maximum clock lag before resetting nextStepTime instead of emitting catch-up notes
   * (e.g. after returning from a backgrounded tab). Use Infinity for offline rendering.
   */
  maxLagSec?: number
}

export interface AdvanceResult {
  state: SchedulerState
  steps: ScheduledStep[]
  /** True when nextStepTime was jumped forward to avoid a catch-up burst. */
  droppedLag: boolean
}

export function advanceScheduler(
  prev: SchedulerState,
  song: CompiledSong,
  now: number,
  options: AdvanceOptions,
): AdvanceResult {
  const startOffset = options.startOffsetSec ?? 0.04
  const maxLag = options.maxLagSec ?? 0.5
  let stepIndex = prev.stepIndex
  let nextStepTime = prev.started ? prev.nextStepTime : now + startOffset
  let droppedLag = false

  if (prev.started && now - nextStepTime > maxLag) {
    nextStepTime = now + startOffset
    droppedLag = true
  }

  const horizon = now + options.lookaheadSec
  const steps: ScheduledStep[] = []

  if (song.kind === 'legacy') {
    while (nextStepTime < horizon) {
      const leadMidi = song.lead[stepIndex % song.lead.length] ?? null
      const bassMidi = song.bass[stepIndex % song.bass.length] ?? null
      steps.push({
        kind: 'legacy',
        time: nextStepTime,
        stepIndex,
        stepDurationSec: song.stepDurationSec,
        leadMidi,
        bassMidi,
      })
      stepIndex += 1
      nextStepTime += song.stepDurationSec
    }
  } else {
    const introLen = song.introSteps.length
    const loopLen = song.loopSteps.length
    while (nextStepTime < horizon) {
      const inIntro = stepIndex < introLen
      const localIndex = inIntro ? stepIndex : (stepIndex - introLen) % loopLen
      const events = inIntro ? song.introSteps[localIndex]! : song.loopSteps[localIndex]!
      const stepInBar = localIndex % song.stepsPerBar
      steps.push({
        kind: 'modern',
        time: nextStepTime,
        stepIndex,
        stepInBar,
        events,
      })
      const deltaSec = stepSpanDurationSec(song, stepInBar, 1)
      stepIndex += 1
      nextStepTime += deltaSec
    }
  }

  return {
    state: { stepIndex, nextStepTime, started: true },
    steps,
    droppedLag,
  }
}
