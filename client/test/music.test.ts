import { describe, expect, it } from 'vitest'
import {
  SONGS,
  advanceScheduler,
  compileModernSong,
  compileSong,
  createSchedulerState,
  parseChordPitchClasses,
  parseNoteMidi,
  parseVoiceSteps,
  stepOffsetInBarBeats,
  type ModernSongData,
  type SongId,
} from '../src/music/index.ts'

describe('music parser', () => {
  it('parses single notes, accidentals, chords, sustains, rests, and drum combos', () => {
    const notes = parseVoiceSteps('C4 - . | F#5+A5@75 Bb3@50', false, 'test')
    expect(notes).toEqual([
      { kind: 'notes', midis: [60], velocity: 1 },
      { kind: 'sustain' },
      { kind: 'rest' },
      { kind: 'notes', midis: [78, 81], velocity: 0.75 },
      { kind: 'notes', midis: [58], velocity: 0.5 },
    ])

    const drums = parseVoiceSteps('K@80+H@50 . S@90 | R+X@40', true, 'test-drums')
    expect(drums).toEqual([
      { kind: 'drums', hits: [{ kind: 'kick', velocity: 0.8 }, { kind: 'hihat', velocity: 0.5 }] },
      { kind: 'rest' },
      { kind: 'drums', hits: [{ kind: 'snare', velocity: 0.9 }] },
      { kind: 'drums', hits: [{ kind: 'rim', velocity: 1 }, { kind: 'shaker', velocity: 0.4 }] },
    ])
  })

  it('rejects unparseable tokens, out-of-range velocities, and drum sustains', () => {
    expect(() => parseVoiceSteps('H4', false)).toThrow()
    expect(() => parseVoiceSteps('C9', false)).toThrow()
    expect(() => parseVoiceSteps('C4@0', false)).toThrow()
    expect(() => parseVoiceSteps('C4@101', false)).toThrow()
    expect(() => parseVoiceSteps('C4@abc', false)).toThrow()
    expect(() => parseVoiceSteps('C4+', false)).toThrow()
    expect(() => parseVoiceSteps('Z', true)).toThrow()
    expect(() => parseVoiceSteps('-', true)).toThrow()
  })

  it('rejects mismatched voice lengths and excessive delay feedback', () => {
    const badLen: ModernSongData = {
      kind: 'modern',
      id: 'town',
      bpm: 100,
      stepsPerBar: 16,
      swing: 0.5,
      voices: [
        { id: 'lead', wave: 'pulse50', gain: 0.1, adsr: { attack: 0.01, decay: 0.1, sustain: 0.5, release: 0.1 } },
        { id: 'bass', wave: 'triangle', gain: 0.1, adsr: { attack: 0.01, decay: 0.1, sustain: 0.5, release: 0.1 } },
      ],
      order: ['A'],
      sections: {
        A: {
          bars: 1,
          voices: {
            lead: 'C4 - . . . . . . . . . . . . . .',
            bass: 'C3 - . . . . . .', // too short
          },
        },
      },
    }
    expect(() => compileModernSong(badLen)).toThrow(/expected 16 steps, got 8/)

    const badDelay: ModernSongData = {
      ...badLen,
      delay: { time: 0.2, feedback: 0.35, wet: 0.2 },
      sections: {
        A: {
          bars: 1,
          voices: {
            lead: 'C4 . . . . . . . . . . . . . . .',
            bass: 'C3 . . . . . . . . . . . . . . .',
          },
        },
      },
    }
    expect(() => compileModernSong(badDelay)).toThrow(/feedback/)
  })
})

describe('music scheduler', () => {
  it('plays intro once and loops seamlessly across boundaries', () => {
    const battle = compileSong(SONGS.battle)
    expect(battle.kind).toBe('modern')
    if (battle.kind !== 'modern') return

    const introSteps = battle.introSteps.length
    const loopSteps = battle.loopSteps.length
    expect(introSteps).toBe(32) // 2 bars

    let state = createSchedulerState()
    const totalHorizon = battle.introDurationSec + battle.loopDurationSec * 1.5
    const allSteps = []
    for (let now = 0; now < totalHorizon; now += 0.05) {
      const res = advanceScheduler(state, battle, now, { lookaheadSec: 0.2, startOffsetSec: 0, maxLagSec: 0.5 })
      expect(res.droppedLag).toBe(false)
      state = res.state
      allSteps.push(...res.steps)
    }

    // Steps must be strictly increasing in time and contiguous in stepIndex.
    for (let i = 1; i < allSteps.length; i++) {
      expect(allSteps[i]!.stepIndex).toBe(allSteps[i - 1]!.stepIndex + 1)
      expect(allSteps[i]!.time).toBeGreaterThan(allSteps[i - 1]!.time)
    }

    // Verify intro only happens at indices 0..introSteps-1 and loop wraps cleanly to loopSteps[0].
    const firstLoopStep = allSteps[introSteps]!
    const secondLoopStep = allSteps[introSteps + loopSteps]!
    expect(firstLoopStep.kind === 'modern' && secondLoopStep.kind === 'modern').toBe(true)
    if (firstLoopStep.kind === 'modern' && secondLoopStep.kind === 'modern') {
      expect(secondLoopStep.events).toEqual(firstLoopStep.events)
      expect(secondLoopStep.time - firstLoopStep.time).toBeCloseTo(battle.loopDurationSec, 4)
    }
  })

  it('applies swing offsets accurately on off-beat steps', () => {
    expect(stepOffsetInBarBeats(0, 16, 0.58)).toBeCloseTo(0, 5)
    expect(stepOffsetInBarBeats(2, 16, 0.58)).toBeCloseTo(0.58, 5)
    expect(stepOffsetInBarBeats(4, 16, 0.58)).toBeCloseTo(1, 5)
    expect(stepOffsetInBarBeats(6, 16, 0.58)).toBeCloseTo(1.58, 5)
    expect(stepOffsetInBarBeats(2, 16, 0.5)).toBeCloseTo(0.5, 5)
  })

  it('does not emit a catch-up burst when returning from background', () => {
    const town = compileSong(SONGS.town)
    let state = createSchedulerState()

    // Initial tick at t = 0
    const first = advanceScheduler(state, town, 0, { lookaheadSec: 0.2, startOffsetSec: 0.04, maxLagSec: 0.5 })
    state = first.state
    expect(first.droppedLag).toBe(false)
    expect(first.steps.length).toBeGreaterThan(0)
    expect(first.steps.length).toBeLessThan(6)

    // Tab suspended for 30 seconds, then resumed at t = 30.0
    const resumed = advanceScheduler(state, town, 30.0, { lookaheadSec: 0.2, startOffsetSec: 0.04, maxLagSec: 0.5 })
    expect(resumed.droppedLag).toBe(true)
    // Only schedules the normal 200ms lookahead window, never 30 seconds of backlog.
    expect(resumed.steps.length).toBeGreaterThan(0)
    expect(resumed.steps.length).toBeLessThan(6)
    expect(resumed.steps[0]!.time).toBeGreaterThanOrEqual(30.0)
  })
})

describe('song library and music theory checks', () => {
  it('compiles all 7 songs cleanly and preserves the 5 legacy songs', () => {
    const ids: SongId[] = ['town', 'battle', 'market', 'harbor', 'arcade', 'mountain', 'tower']
    for (const id of ids) {
      const compiled = compileSong(SONGS[id])
      expect(compiled.id).toBe(id)
      expect(compiled.loopDurationSec).toBeGreaterThan(5)
    }
    for (const legacyId of ['market', 'harbor', 'arcade', 'mountain', 'tower'] as const) {
      expect(SONGS[legacyId].kind).toBe('legacy')
    }
  })

  function verifySongHarmony(song: ModernSongData, scalePcs: readonly number[], rangeSec: [number, number]) {
    const compiled = compileModernSong(song)
    expect(compiled.loopDurationSec).toBeGreaterThanOrEqual(rangeSec[0])
    expect(compiled.loopDurationSec).toBeLessThanOrEqual(rangeSec[1])
    if (song.delay) expect(song.delay.feedback).toBeLessThanOrEqual(0.3)

    const voiceMap = new Map(song.voices.map((v) => [v.id, v]))
    const scaleSet = new Set(scalePcs)

    let strongBeatTotal = 0
    let strongBeatChordHits = 0
    let bassBarCount = 0
    let bassDownbeatChordHits = 0

    for (const [secName, section] of Object.entries(song.sections)) {
      const expectedSteps = section.bars * song.stepsPerBar
      expect(section.chords).toBeDefined()
      const chords = section.chords!
      expect(chords.length).toBe(section.bars)
      const chordPcsByBar = chords.map((sym) => new Set(parseChordPitchClasses(sym)))

      for (const [voiceId, raw] of Object.entries(section.voices)) {
        const cfg = voiceMap.get(voiceId)!
        const parsed = parseVoiceSteps(raw, cfg.wave === 'drums', `${song.id}.${secName}.${voiceId}`)
        expect(parsed.length).toBe(expectedSteps)
        if (cfg.wave === 'drums') continue

        let heldMidis: readonly number[] = []
        for (let i = 0; i < parsed.length; i++) {
          const bar = Math.floor(i / song.stepsPerBar)
          const stepInBar = i % song.stepsPerBar
          const chordSet = chordPcsByBar[bar]!
          const ev = parsed[i]!

          if (ev.kind === 'notes') {
            heldMidis = ev.midis
            for (const midi of ev.midis) {
              const pc = ((midi % 12) + 12) % 12
              const ok = chordSet.has(pc) || scaleSet.has(pc)
              expect(ok, `${song.id}.${secName}.${voiceId} bar ${bar + 1} step ${stepInBar} midi ${midi} not in scale or chord ${chords[bar]}`).toBe(true)
            }
          } else if (ev.kind === 'rest') {
            heldMidis = []
          }

          // Check lead strong beats (beats 1 and 3: steps 0 and 8).
          if (voiceId === 'lead' && (stepInBar === 0 || stepInBar === 8) && heldMidis.length > 0) {
            strongBeatTotal++
            const isChordTone = heldMidis.every((m) => chordSet.has(((m % 12) + 12) % 12))
            if (isChordTone) strongBeatChordHits++
          }

          // Check bass downbeat (beat 1 of every bar: step 0).
          if (voiceId === 'bass' && stepInBar === 0) {
            bassBarCount++
            expect(ev.kind, `${song.id}.${secName}.bass bar ${bar + 1} beat 1 must play a note`).toBe('notes')
            if (ev.kind === 'notes') {
              const isChordTone = ev.midis.every((m) => chordSet.has(((m % 12) + 12) % 12))
              expect(isChordTone, `${song.id}.${secName}.bass bar ${bar + 1} beat 1 must be a chord tone of ${chords[bar]}`).toBe(true)
              if (isChordTone) bassDownbeatChordHits++
            }
          }
        }
      }
    }

    expect(strongBeatTotal).toBeGreaterThan(0)
    expect(strongBeatChordHits / strongBeatTotal).toBeGreaterThanOrEqual(0.85)
    expect(bassDownbeatChordHits).toBe(bassBarCount)
  }

  it('verifies town song structure, harmony, strong-beat chord tones, and duration (60-90s)', () => {
    const town = SONGS.town
    expect(town.kind).toBe('modern')
    if (town.kind !== 'modern') return
    expect(town.bpm).toBeGreaterThanOrEqual(88)
    expect(town.bpm).toBeLessThanOrEqual(96)
    expect(town.swing).toBeGreaterThanOrEqual(0.56)
    expect(town.swing).toBeLessThanOrEqual(0.6)
    expect(town.order).toEqual(['A', 'A2', 'B', 'A3'])
    for (const sec of ['A', 'A2', 'B', 'A3']) expect(town.sections[sec]!.bars).toBe(8)
    // C major pitch classes: C D E F G A B
    verifySongHarmony(town, [0, 2, 4, 5, 7, 9, 11], [60, 90])
  })

  it('verifies battle song structure, harmony, strong-beat chord tones, and duration (45-70s)', () => {
    const battle = SONGS.battle
    expect(battle.kind).toBe('modern')
    if (battle.kind !== 'modern') return
    expect(battle.bpm).toBeGreaterThanOrEqual(160)
    expect(battle.bpm).toBeLessThanOrEqual(172)
    expect(battle.intro).toBe('Intro')
    expect(battle.sections.Intro!.bars).toBe(2)
    expect(battle.order).toEqual(['A', 'A2', 'B', 'C'])
    expect(battle.sections.C!.bars).toBeGreaterThanOrEqual(4)
    expect(battle.sections.C!.bars).toBeLessThanOrEqual(8)
    // A natural minor pitch classes: A B C D E F G (G# is checked via E chord tones)
    verifySongHarmony(battle, [9, 11, 0, 2, 4, 5, 7], [45, 70])
  })

  it('verifies note MIDI mapping sanity', () => {
    expect(parseNoteMidi('A4')).toBe(69)
    expect(parseNoteMidi('C4')).toBe(60)
    expect(parseNoteMidi('F#5')).toBe(78)
    expect(parseNoteMidi('Bb3')).toBe(58)
  })
})
