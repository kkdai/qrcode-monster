import type {
  CompiledLegacySong,
  CompiledModernSong,
  CompiledSong,
  DrumHit,
  DrumKind,
  LegacySongData,
  ModernSongData,
  SongData,
  StepEvent,
  TriggeredEvent,
} from './types.ts'

const NOTE_SEMITONES: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
}

const DRUM_TOKENS: Record<string, DrumKind> = {
  K: 'kick',
  S: 'snare',
  H: 'hihat',
  O: 'openhat',
  R: 'rim',
  X: 'shaker',
  T: 'tom',
  L: 'lowtom',
}

const CHORD_INTERVALS: Record<string, readonly number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  dim: [0, 3, 6],
  sus4: [0, 5, 7],
  add9: [0, 4, 7, 14],
}

export function parseNoteMidi(token: string): number {
  const match = /^([A-Ga-g])([#b]?)([1-7])$/.exec(token)
  if (!match) throw new Error(`Invalid note token "${token}"`)
  const letter = match[1]!.toUpperCase()
  const accidental = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0
  const octave = Number(match[3])
  return (octave + 1) * 12 + NOTE_SEMITONES[letter]! + accidental
}

export function midiToFreq(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12)
}

/** Returns pitch classes (0-11) belonging to a chord symbol such as Cmaj7, Am7, Dm7, G6, D7, E. */
export function parseChordPitchClasses(symbol: string): number[] {
  const match = /^([A-G])([#b]?)(maj7|m7|m6|add9|sus4|dim|m|6|7|)$/.exec(symbol)
  if (!match) throw new Error(`Invalid chord symbol "${symbol}"`)
  const root = (NOTE_SEMITONES[match[1]!]! + (match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0) + 12) % 12
  const intervals = CHORD_INTERVALS[match[3]!]!
  return intervals.map((semi) => (root + semi) % 12)
}

function parseVelocity(raw: string | undefined, context: string): number {
  if (raw === undefined) return 1
  if (!/^\d+$/.test(raw)) throw new Error(`${context}: invalid velocity "@${raw}"`)
  const value = Number(raw)
  if (value < 1 || value > 100) throw new Error(`${context}: velocity "@${raw}" out of range 1..100`)
  return value / 100
}

export function parseVoiceSteps(text: string, isDrums: boolean, context = 'voice'): StepEvent[] {
  const rawTokens = text
    .replaceAll('|', ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)

  const steps: StepEvent[] = []
  for (let i = 0; i < rawTokens.length; i++) {
    const token = rawTokens[i]!
    const loc = `${context}[${i}] ("${token}")`
    if (token === '.') {
      steps.push({ kind: 'rest' })
      continue
    }
    if (token === '-' || token === '~') {
      if (isDrums) throw new Error(`${loc}: drums cannot use sustain token`)
      steps.push({ kind: 'sustain' })
      continue
    }
    if (isDrums) {
      const parts = token.split('+')
      if (parts.some((p) => p.length === 0)) throw new Error(`${loc}: empty element in "+" group`)
      const hits: DrumHit[] = []
      for (const part of parts) {
        const atParts = part.split('@')
        if (atParts.length > 2) throw new Error(`${loc}: multiple "@" velocity markers`)
        const name = atParts[0]!
        const hit = DRUM_TOKENS[name]
        if (!hit) throw new Error(`${loc}: unknown drum token "${name}"`)
        const velocity = parseVelocity(atParts[1], loc)
        hits.push({ kind: hit, velocity })
      }
      steps.push({ kind: 'drums', hits })
    } else {
      const atParts = token.split('@')
      if (atParts.length > 2) throw new Error(`${loc}: multiple "@" velocity markers`)
      const body = atParts[0]!
      const velocity = parseVelocity(atParts[1], loc)
      if (!body) throw new Error(`${loc}: empty token body`)

      const parts = body.split('+')
      if (parts.some((p) => p.length === 0)) throw new Error(`${loc}: empty element in "+" group`)
      const midis: number[] = []
      for (const part of parts) {
        try {
          midis.push(parseNoteMidi(part))
        } catch {
          throw new Error(`${loc}: invalid pitch "${part}"`)
        }
      }
      steps.push({ kind: 'notes', midis, velocity })
    }
  }
  return steps
}

function compileSectionList(song: ModernSongData, sectionNames: readonly string[]): TriggeredEvent[][] {
  const voiceMap = new Map(song.voices.map((v) => [v.id, v]))
  const perVoiceSteps = new Map<string, StepEvent[]>()
  for (const voice of song.voices) perVoiceSteps.set(voice.id, [])

  for (const secName of sectionNames) {
    const section = song.sections[secName]
    if (!section) throw new Error(`Song "${song.id}": unknown section "${secName}"`)
    const expectedLen = section.bars * song.stepsPerBar
    if (expectedLen <= 0) throw new Error(`Song "${song.id}" section "${secName}": bars must be > 0`)
    if (section.chords && section.chords.length !== section.bars) {
      throw new Error(`Song "${song.id}" section "${secName}": chords length (${section.chords.length}) !== bars (${section.bars})`)
    }
    for (const voiceId of Object.keys(section.voices)) {
      if (!voiceMap.has(voiceId)) {
        throw new Error(`Song "${song.id}" section "${secName}": unknown voice "${voiceId}"`)
      }
    }
    for (const voice of song.voices) {
      const raw = section.voices[voice.id]
      if (raw === undefined) {
        const rests: StepEvent[] = Array.from({ length: expectedLen }, () => ({ kind: 'rest' as const }))
        perVoiceSteps.get(voice.id)!.push(...rests)
      } else {
        const parsed = parseVoiceSteps(raw, voice.wave === 'drums', `${song.id}.${secName}.${voice.id}`)
        if (parsed.length !== expectedLen) {
          throw new Error(
            `Song "${song.id}" section "${secName}" voice "${voice.id}": expected ${expectedLen} steps, got ${parsed.length}`,
          )
        }
        perVoiceSteps.get(voice.id)!.push(...parsed)
      }
    }
  }

  const totalSteps = sectionNames.reduce((sum, name) => sum + song.sections[name]!.bars * song.stepsPerBar, 0)
  const timeline: TriggeredEvent[][] = Array.from({ length: totalSteps }, () => [])

  for (const voice of song.voices) {
    const steps = perVoiceSteps.get(voice.id)!
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i]!
      if (step.kind === 'rest' || step.kind === 'sustain') continue
      if (step.kind === 'drums') {
        timeline[i]!.push({ voiceId: voice.id, kind: 'drums', hits: step.hits })
      } else {
        let durationSteps = 1
        while (i + durationSteps < steps.length && steps[i + durationSteps]!.kind === 'sustain') {
          durationSteps++
        }
        timeline[i]!.push({
          voiceId: voice.id,
          kind: 'notes',
          midis: step.midis,
          velocity: step.velocity,
          durationSteps,
        })
      }
    }
  }

  return timeline
}

export function compileModernSong(song: ModernSongData): CompiledModernSong {
  if (song.bpm <= 0) throw new Error(`Song "${song.id}": bpm must be > 0`)
  if (song.stepsPerBar <= 0 || song.stepsPerBar % 4 !== 0) {
    throw new Error(`Song "${song.id}": stepsPerBar must be a positive multiple of 4`)
  }
  if (song.swing < 0.5 || song.swing > 0.75) {
    throw new Error(`Song "${song.id}": swing ${song.swing} out of valid range 0.5..0.75`)
  }
  if (song.delay && song.delay.feedback > 0.3) {
    throw new Error(`Song "${song.id}": delay feedback ${song.delay.feedback} exceeds maximum 0.3`)
  }
  if (song.order.length === 0) {
    throw new Error(`Song "${song.id}": order must contain at least one section`)
  }

  const introSteps = song.intro ? compileSectionList(song, [song.intro]) : []
  const loopSteps = compileSectionList(song, song.order)

  const barDurationSec = (60 / song.bpm) * 4
  const introDurationSec = (introSteps.length / song.stepsPerBar) * barDurationSec
  const loopDurationSec = (loopSteps.length / song.stepsPerBar) * barDurationSec

  return {
    kind: 'modern',
    id: song.id,
    bpm: song.bpm,
    stepsPerBar: song.stepsPerBar,
    swing: song.swing,
    gain: song.gain ?? 1,
    ...(song.delay ? { delay: song.delay } : {}),
    voices: song.voices,
    introSteps,
    loopSteps,
    introDurationSec,
    loopDurationSec,
  }
}

function parseLegacyLine(line: string, context: string): (number | null)[] {
  if (line.length % 2 !== 0) throw new Error(`${context}: legacy line must have even character count`)
  const result: (number | null)[] = []
  for (let i = 0; i < line.length; i += 2) {
    const pair = line.slice(i, i + 2)
    if (pair === '..') result.push(null)
    else result.push(parseNoteMidi(pair))
  }
  return result
}

export function compileLegacySong(song: LegacySongData): CompiledLegacySong {
  const lead = parseLegacyLine(song.lead, `${song.id}.lead`)
  const bass = parseLegacyLine(song.bass, `${song.id}.bass`)
  const stepDurationSec = 60 / song.tempo / 2
  const loopSteps = Math.max(lead.length, bass.length)
  return {
    kind: 'legacy',
    id: song.id,
    tempo: song.tempo,
    gain: song.gain ?? 1,
    stepDurationSec,
    lead,
    bass,
    loopDurationSec: loopSteps * stepDurationSec,
  }
}

export function compileSong(song: SongData): CompiledSong {
  return song.kind === 'modern' ? compileModernSong(song) : compileLegacySong(song)
}
