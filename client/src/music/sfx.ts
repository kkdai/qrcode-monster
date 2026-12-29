import { getNoiseBuffer } from './synth.ts'

export type Sfx =
  | 'blip'
  | 'confirm'
  | 'cancel'
  | 'hitLight'
  | 'hit'
  | 'super'
  | 'weakFire'
  | 'weakWater'
  | 'weakElectric'
  | 'weakWood'
  | 'faint'
  | 'heal'
  | 'throw'
  | 'pebble'
  | 'cookie'
  | 'shake'
  | 'catch'
  | 'level'
  | 'evolve'
  | 'encounter'
  | 'step'
  | 'buy'

export type SfxLayer = [
  from: number,
  to: number,
  start: number,
  length: number,
  wave: OscillatorType | 'noise',
  volume?: number,
  filterHz?: number,
]

export const SFX_EFFECTS: Record<Sfx, SfxLayer[]> = {
  blip: [[880, 880, 0, 0.04, 'square', 0.24]],
  confirm: [[660, 660, 0, 0.06, 'square', 0.14], [990, 990, 0.06, 0.09, 'square', 0.14]],
  cancel: [[520, 330, 0, 0.1, 'square', 0.13]],
  hitLight: [
    [0, 0, 0, 0.06, 'noise', 0.16, 2200],
    [250, 115, 0, 0.075, 'triangle', 0.28],
  ],
  hit: [
    [155, 44, 0, 0.14, 'sine', 0.28],
    [0, 0, 0, 0.11, 'noise', 0.15, 1700],
    [230, 62, 0, 0.11, 'square', 0.11],
  ],
  super: [
    [130, 34, 0, 0.23, 'sine', 0.36],
    [0, 0, 0, 0.2, 'noise', 0.2, 1500],
    [440, 55, 0, 0.22, 'sawtooth', 0.15],
    [860, 210, 0.035, 0.12, 'square', 0.11],
  ],
  weakFire: [
    [120, 38, 0, 0.22, 'sine', 0.34],
    [0, 0, 0, 0.24, 'noise', 0.22, 950],
    [220, 520, 0.01, 0.12, 'sawtooth', 0.14],
    [460, 140, 0.1, 0.14, 'sawtooth', 0.12],
  ],
  weakWater: [
    [140, 44, 0, 0.2, 'sine', 0.32],
    [0, 0, 0, 0.22, 'noise', 0.2, 2300],
    [680, 240, 0.01, 0.16, 'triangle', 0.18],
    [880, 1340, 0.09, 0.12, 'sine', 0.13],
  ],
  weakElectric: [
    [135, 42, 0, 0.18, 'sine', 0.32],
    [0, 0, 0, 0.18, 'noise', 0.2, 3400],
    [1760, 580, 0, 0.07, 'square', 0.15],
    [1480, 360, 0.06, 0.11, 'sawtooth', 0.14],
    [2090, 880, 0.11, 0.07, 'square', 0.11],
  ],
  weakWood: [
    [145, 46, 0, 0.2, 'sine', 0.32],
    [0, 0, 0.02, 0.18, 'noise', 0.16, 2600],
    [420, 960, 0, 0.09, 'triangle', 0.18],
    [660, 1280, 0.06, 0.09, 'square', 0.12],
    [1040, 620, 0.12, 0.11, 'triangle', 0.14],
  ],
  faint: [[440, 70, 0, 0.5, 'triangle']],
  heal: [[523, 523, 0, 0.1, 'triangle'], [659, 659, 0.1, 0.1, 'triangle'], [784, 784, 0.2, 0.1, 'triangle'], [1047, 1047, 0.3, 0.25, 'triangle']],
  throw: [[300, 1200, 0, 0.25, 'square']],
  pebble: [[520, 860, 0, 0.08, 'triangle'], [1100, 340, 0.14, 0.06, 'square'], [0, 0, 0.14, 0.05, 'noise']],
  cookie: [[500, 760, 0, 0.08, 'triangle'], [0, 0, 0.14, 0.05, 'noise'], [460, 620, 0.14, 0.06, 'square'], [0, 0, 0.25, 0.05, 'noise'], [580, 780, 0.25, 0.07, 'square']],
  shake: [[180, 140, 0, 0.09, 'square'], [140, 180, 0.11, 0.09, 'square']],
  catch: [[784, 784, 0, 0.09, 'square'], [988, 988, 0.09, 0.09, 'square'], [1175, 1175, 0.18, 0.09, 'square'], [1568, 1568, 0.27, 0.35, 'square']],
  level: [[523, 523, 0, 0.08, 'square'], [659, 659, 0.08, 0.08, 'square'], [784, 784, 0.16, 0.08, 'square'], [1047, 1047, 0.24, 0.3, 'square']],
  evolve: [[262, 1047, 0, 0.9, 'triangle'], [330, 1319, 0.15, 0.9, 'triangle'], [392, 1568, 0.3, 1, 'square']],
  encounter: [[200, 800, 0, 0.15, 'sawtooth'], [800, 200, 0.15, 0.15, 'sawtooth'], [200, 900, 0.3, 0.2, 'sawtooth']],
  step: [[0, 0, 0, 0.04, 'noise', 0.025]],
  buy: [[1319, 1319, 0, 0.06, 'square'], [1760, 1760, 0.06, 0.16, 'square']],
}

/** Plays an SFX on any BaseAudioContext (live AudioContext or OfflineAudioContext). */
export function triggerSfx(ctx: BaseAudioContext, dest: AudioNode, effect: Sfx, at: number) {
  const noise = getNoiseBuffer(ctx)
  for (const [from, to, start, length, wave, volume, filterHz] of SFX_EFFECTS[effect]) {
    const startAt = at + start
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(volume ?? 0.095, startAt)
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + length)
    gain.connect(dest)

    let filter: BiquadFilterNode | null = null
    let targetNode: AudioNode = gain
    if (filterHz && wave === 'noise') {
      filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = filterHz
      filter.Q.value = 0.85
      filter.connect(gain)
      targetNode = filter
    }

    let source: AudioScheduledSourceNode
    if (wave === 'noise') {
      const buffer = ctx.createBufferSource()
      buffer.buffer = noise
      source = buffer
    } else {
      const osc = ctx.createOscillator()
      osc.type = wave
      osc.frequency.setValueAtTime(from, startAt)
      osc.frequency.exponentialRampToValueAtTime(to, startAt + length)
      source = osc
    }
    source.connect(targetNode)
    source.onended = () => {
      source.disconnect()
      filter?.disconnect()
      gain.disconnect()
    }
    source.start(startAt)
    source.stop(startAt + length + 0.01)
  }
}

export function sfxDurationSec(effect: Sfx): number {
  let max = 0.1
  for (const [, , start, length] of SFX_EFFECTS[effect]) {
    max = Math.max(max, start + length + 0.05)
  }
  return max
}
