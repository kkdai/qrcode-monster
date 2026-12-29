export type SongId = 'town' | 'battle' | 'market' | 'harbor' | 'arcade' | 'mountain' | 'tower'

export type PulseWaveKind = 'pulse12' | 'pulse25' | 'pulse50'
export type WaveKind = PulseWaveKind | 'triangle' | 'sawtooth' | 'sine' | 'drums'
export type DrumKind = 'kick' | 'snare' | 'hihat' | 'openhat' | 'rim' | 'shaker' | 'tom' | 'lowtom'

export interface AdsrConfig {
  attack: number
  decay: number
  sustain: number
  release: number
}

export interface VibratoConfig {
  /** Modulation frequency in Hz. */
  rate: number
  /** Peak pitch deviation in cents. */
  depth: number
  /** Delay before vibrato fades in, in seconds. */
  delay?: number
}

export interface VoiceConfig {
  id: string
  wave: WaveKind
  gain: number
  adsr: AdsrConfig
  lowpass?: number
  lowpassQ?: number
  highpass?: number
  vibrato?: VibratoConfig
  delaySend?: number
  pan?: number
}

export interface DelayConfig {
  time: number
  /** Must stay <= 0.3 to prevent runaway buildup. */
  feedback: number
  lowpass?: number
  wet: number
}

export interface SectionData {
  bars: number
  /** One chord symbol per bar for harmony verification. */
  chords?: readonly string[]
  voices: Record<string, string>
}

export interface ModernSongData {
  kind: 'modern'
  id: SongId
  bpm: number
  stepsPerBar: number
  /** 0.5 is straight; 0.56-0.60 applies gentle 8th-note swing. */
  swing: number
  /** Output trim multiplier for loudness matching across all tracks. */
  gain?: number
  delay?: DelayConfig
  voices: readonly VoiceConfig[]
  intro?: string
  order: readonly string[]
  sections: Record<string, SectionData>
}

export interface LegacySongData {
  kind: 'legacy'
  id: SongId
  tempo: number
  /** Output gain multiplier for loudness matching without altering notes. */
  gain?: number
  lead: string
  bass: string
}

export type SongData = ModernSongData | LegacySongData

export interface DrumHit {
  kind: DrumKind
  velocity: number
}

export type StepEvent =
  | { kind: 'rest' }
  | { kind: 'sustain' }
  | { kind: 'notes'; midis: readonly number[]; velocity: number }
  | { kind: 'drums'; hits: readonly DrumHit[] }

export interface TriggeredNote {
  voiceId: string
  kind: 'notes'
  midis: readonly number[]
  velocity: number
  durationSteps: number
}

export interface TriggeredDrum {
  voiceId: string
  kind: 'drums'
  hits: readonly DrumHit[]
}

export type TriggeredEvent = TriggeredNote | TriggeredDrum

export interface CompiledModernSong {
  kind: 'modern'
  id: SongId
  bpm: number
  stepsPerBar: number
  swing: number
  gain: number
  delay?: DelayConfig
  voices: readonly VoiceConfig[]
  introSteps: readonly (readonly TriggeredEvent[])[]
  loopSteps: readonly (readonly TriggeredEvent[])[]
  introDurationSec: number
  loopDurationSec: number
}

export interface CompiledLegacySong {
  kind: 'legacy'
  id: SongId
  tempo: number
  gain: number
  stepDurationSec: number
  lead: readonly (number | null)[]
  bass: readonly (number | null)[]
  loopDurationSec: number
}

export type CompiledSong = CompiledModernSong | CompiledLegacySong
