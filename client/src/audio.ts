/** Every sound is synthesised with WebAudio: no audio files. */
const MUTE_KEY = 'qrm.muted'

type Wave = OscillatorType
type Song = { tempo: number; lead: string; bass: string }

// One character pair per step: note name and octave, or ".." for a rest.
const SONGS: Record<'town' | 'battle' | 'market' | 'harbor' | 'arcade' | 'mountain' | 'tower', Song> = {
  town: {
    tempo: 104,
    lead: 'e5..g5..a5g5e5..d5..c5..d5e5g4......f5..a5..c6a5g5..e5..d5..c5d5e5......e5..g5..a5g5e5..d5..c5..a4c5d5......c5..e5..g5e5d5..b4..d5..c5......',
    bass: 'c3..g3..c3..g3..a2..e3..c3..g3..f2..c3..f2..c3..g2..d3..c3..g3..c3..g3..c3..g3..a2..e3..d3..a3..f2..c3..a2..e3..g2..d3..c3..g3..',
  },
  market: {
    tempo: 124,
    lead: 'd5..e5g5a5..g5e5d5..a4..d5e5g5..a5..g5e5d5..e5..g5..a5..d6..a5..g5..a5g5e5..d5..e5..g5e5d5..a4..c5..d5e5g5..e5..d5......',
    bass: 'd3..a3..d3..a3..g2..d3..a2..e3..d3..a3..b2..g3..a2..e3..d3..a3..g2..d3..e2..b2..a2..e3..d3..a3..c3..g3..a2..e3..d3..a3..',
  },
  harbor: {
    tempo: 92,
    lead: 'g4..c5..e5..g5..f5..e5..d5......a4..d5..f5..a5..g5..f5..e5......g4..c5..e5..a5..g5..e5..d5..c5..d5..e5..d5..b4..c5..........',
    bass: 'c3....g3..c3....g3..f2....c3..g2....d3..a2....e3..d3....a3..g2....d3..c3....g3..f2....c3..c3....g3..g2....d3..c3....g3....',
  },
  arcade: {
    tempo: 138,
    lead: 'e5e5..b5..a5g5..e5..g5a5..b5..d6b5..a5..e5e5..b5..a5g5..a5..b5d6e6..d6b5a5g5......c5c5..g5..f5e5..c5..e5f5..g5..b5g5..f5..',
    bass: 'e3e3b2..e3e3b2..g2g2d3..a2a2e3..e3e3b2..e3e3b2..g2g2d3..b2b2f3..c3c3g3..c3c3g3..d3d3a3..d3d3a3..e3e3b2..e3e3b2..b2b2f3..',
  },
  mountain: {
    tempo: 84,
    lead: 'a4....c5..d5..e5........g5..e5..d5..c5..d5....e5..a4............c5....d5..e5..g5..a5....g5..e5..d5....c5..d5..e5....a4......',
    bass: 'a2......e3......a2......e3......f2......c3......g2......d3......a2......e3......f2......c3......g2......d3......a2......e3..',
  },
  tower: {
    tempo: 112,
    lead: 'a4..a4c5e5....d5..c5..b4..a4..b4..c5e5..f5..e5......d5..d5..f5a5....g5..f5..e5..d5..e5..c5b4..g4..a4......',
    bass: 'a2..a2..a2..a2..f2..f2..g2..g2..a2..a2..a2..a2..d3..d3..e3..e3..d3..d3..d3..d3..c3..c3..b2..b2..e3..e3..a2..a2..',
  },
  battle: {
    tempo: 152,
    lead: 'a4a4c5a4e5..d5c5a4a4c5a4g5..e5..f4f4a4f4c5..a4f4g4g4b4g4d5e5d5b4a4a4c5a4e5..g5e5a5..g5e5d5..c5d5f5e5d5c5b4..g4..a4..e5..a5......',
    bass: 'a2a3a2a3a2a3a2a3a2a3a2a3a2a3a2a3f2f3f2f3f2f3f2f3g2g3g2g3g2g3g2g3a2a3a2a3a2a3a2a3a2a3a2a3a2a3a2a3d2d3d2d3g2g3g2g3a2a3a2a3a2e3a3e3',
  },
}

const SEMITONES: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }
const frequency = (note: string) => 440 * 2 ** ((SEMITONES[note[0]!]! - 9) / 12 + (Number(note[1]) - 4))

export type Sfx = 'blip' | 'confirm' | 'cancel' | 'hit' | 'super' | 'faint' | 'heal' | 'throw' | 'pebble' | 'cookie' | 'shake' | 'catch' | 'level' | 'evolve' | 'encounter' | 'step' | 'buy'

const EFFECTS: Record<Sfx, Array<[from: number, to: number, start: number, length: number, wave: Wave | 'noise']>> = {
  blip: [[880, 880, 0, 0.04, 'square']],
  confirm: [[660, 660, 0, 0.06, 'square'], [990, 990, 0.06, 0.09, 'square']],
  cancel: [[520, 330, 0, 0.1, 'square']],
  hit: [[0, 0, 0, 0.12, 'noise'], [220, 60, 0, 0.12, 'square']],
  super: [[0, 0, 0, 0.2, 'noise'], [440, 55, 0, 0.22, 'sawtooth'], [880, 220, 0.04, 0.12, 'square']],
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
  step: [[0, 0, 0, 0.04, 'noise']],
  buy: [[1319, 1319, 0, 0.06, 'square'], [1760, 1760, 0.06, 0.16, 'square']],
}

class Sound {
  muted = localStorage.getItem(MUTE_KEY) === '1'
  private context: AudioContext | null = null
  private out!: GainNode
  private noise!: AudioBuffer
  private song: keyof typeof SONGS | null = null
  private timer: number | undefined
  private step = 0
  private due = 0

  /** Browsers only allow audio after a user gesture. */
  unlock() {
    if (this.context) {
      void this.context.resume()
      return
    }
    this.context = new AudioContext()
    this.out = this.context.createGain()
    this.out.gain.value = this.muted ? 0 : 1
    this.out.connect(this.context.destination)
    this.noise = this.context.createBuffer(1, this.context.sampleRate / 4, this.context.sampleRate)
    const samples = this.noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    this.schedule()
  }

  toggleMute() {
    this.muted = !this.muted
    localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0')
    if (this.context) this.out.gain.value = this.muted ? 0 : 1
  }

  private tone(from: number, to: number, at: number, length: number, wave: Wave | 'noise', volume: number) {
    const context = this.context!
    const gain = context.createGain()
    gain.gain.setValueAtTime(volume, at)
    gain.gain.exponentialRampToValueAtTime(0.001, at + length)
    gain.connect(this.out)
    let source: AudioScheduledSourceNode
    if (wave === 'noise') {
      const buffer = context.createBufferSource()
      buffer.buffer = this.noise
      source = buffer
    } else {
      const oscillator = context.createOscillator()
      oscillator.type = wave
      oscillator.frequency.setValueAtTime(from, at)
      oscillator.frequency.exponentialRampToValueAtTime(to, at + length)
      source = oscillator
    }
    source.connect(gain)
    source.start(at)
    source.stop(at + length)
  }

  play(effect: Sfx) {
    if (!this.context || this.muted) return
    for (const [from, to, start, length, wave] of EFFECTS[effect]) {
      this.tone(from, to, this.context.currentTime + start, length, wave, effect === 'step' ? 0.02 : 0.09)
    }
  }

  music(song: keyof typeof SONGS | null) {
    if (song === this.song) return
    this.song = song
    this.step = 0
    this.schedule()
  }

  /** Queues notes slightly ahead of the audio clock, which stays accurate when timers drift. */
  private schedule() {
    window.clearInterval(this.timer)
    if (!this.context || !this.song) return
    const { tempo, lead, bass } = SONGS[this.song]
    const length = 60 / tempo / 2
    this.due = this.context.currentTime + 0.05
    this.timer = window.setInterval(() => {
      while (this.due < this.context!.currentTime + 0.2) {
        for (const [line, wave, volume] of [[lead, 'square', 0.035], [bass, 'triangle', 0.09]] as const) {
          const note = line.slice((this.step % (line.length / 2)) * 2).slice(0, 2)
          if (note !== '..' && !this.muted) this.tone(frequency(note), frequency(note), this.due, length * 0.9, wave, volume)
        }
        this.step += 1
        this.due += length
      }
    }, 50)
  }
}

export const sound = new Sound()
