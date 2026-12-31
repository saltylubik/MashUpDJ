import { DETECT_RATE, fft, type Beats } from './beats'

/** Dance and pop music is mostly built from blocks of 8 bars. */
export const PHRASE_BEATS = 32

/** What one block of a song is like. */
export interface Phrase {
  /** Seconds into the song. */
  start: number
  /** Loudness of the bass and kick drum, of voices and melody, and of cymbals. */
  low: number
  mid: number
  high: number
  /** How likely someone is singing, from 0 to 1. A guess, see below. */
  vocal: number
  /** How strongly each of the 12 notes sounds, from C up to B, centred on zero. */
  notes: number[]
}

const WINDOW = 1024
const HOP = 256
const FRAME_RATE = DETECT_RATE / HOP
const NOTE_WINDOW = 4096
const NOTE_HOP = 2048

/**
 * Finds where a song's blocks begin and describes each. Expects copies at DETECT_RATE of
 * what both speakers share (`mid`) and of what differs between them (`side`).
 */
export function mapSong(samples: Float32Array, side: Float32Array, { bpm, firstBeat }: Beats): Phrase[] {
  const beat = 60 / bpm
  const beatCount = Math.floor((samples.length / DETECT_RATE - firstBeat) / beat)
  if (beatCount < PHRASE_BEATS) return []
  const { low, mid, high, center } = bandEnergies(samples, side)
  const notes = noteEnergies(samples)

  const averageOver = (values: Float32Array, from: number, to: number) => {
    const first = Math.max(0, Math.round(from * FRAME_RATE))
    const last = Math.min(values.length, Math.max(first + 1, Math.round(to * FRAME_RATE)))
    let sum = 0
    for (let i = first; i < last; i++) sum += values[i]
    return sum / Math.max(1, last - first)
  }
  const notesOver = (from: number, to: number) => {
    const total = new Array<number>(12).fill(0)
    const first = Math.max(0, Math.floor((from * DETECT_RATE) / NOTE_HOP))
    const last = Math.min(notes.length, Math.ceil((to * DETECT_RATE) / NOTE_HOP))
    for (let i = first; i < last; i++) for (let n = 0; n < 12; n++) total[n] += notes[i][n]
    const mean = total.reduce((a, b) => a + b, 0) / 12
    const size = Math.hypot(...total.map((v) => v - mean)) || 1
    return total.map((v) => (v - mean) / size)
  }

  const beats = Array.from({ length: beatCount }, (_, i) => {
    const from = firstBeat + i * beat
    const bands = [low, mid, high].map((band) => Math.log10(1e-4 + averageOver(band, from, from + beat)))
    return [...bands, ...notesOver(from, from + beat).map((v) => v * 0.3)]
  })
  const offset = phraseOffset(beats)

  const phrases: Phrase[] = []
  for (let i = offset; i + PHRASE_BEATS <= beatCount; i += PHRASE_BEATS) {
    const start = firstBeat + i * beat
    const end = start + PHRASE_BEATS * beat
    phrases.push({
      start,
      low: Math.sqrt(averageOver(low, start, end)),
      mid: Math.sqrt(averageOver(mid, start, end)),
      high: Math.sqrt(averageOver(high, start, end)),
      vocal: vocalLikelihood(center, start, end, bpm),
      notes: notesOver(start, end),
    })
  }
  return phrases
}

/**
 * Songs change most where a new block begins: drums enter, chords turn over. So compare
 * the music before and after every beat, and see which count of 32 collects most change.
 */
function phraseOffset(beats: number[][]): number {
  const span = 8
  const change = beats.map((_, i) => {
    if (i < span || i + span > beats.length) return 0
    let sum = 0
    for (let k = 0; k < beats[0].length; k++) {
      let difference = 0
      for (let j = 0; j < span; j++) difference += beats[i + j][k] - beats[i - 1 - j][k]
      sum += (difference / span) ** 2
    }
    return Math.sqrt(sum)
  })
  const scores = new Array<number>(PHRASE_BEATS).fill(0)
  change.forEach((value, i) => (scores[i % PHRASE_BEATS] += value ** 2))
  return scores.indexOf(Math.max(...scores))
}

/**
 * Singing and rap rise and fall a few times a second, following syllables, while loops
 * and drums repeat every bar. This measures how much of the movement in the voice range is
 * quick but not repeating. It can't tell a voice from an instrument that plays like one.
 */
function vocalLikelihood(center: Float32Array, from: number, to: number, bpm: number): number {
  const first = Math.round(from * FRAME_RATE)
  const count = Math.min(center.length, Math.round(to * FRAME_RATE)) - first
  const wave = Array.from({ length: count }, (_, i) => Math.log(1e-3 + center[first + i]))
  const mean = wave.reduce((a, b) => a + b, 0) / count
  const barsPerSecond = bpm / 240
  let syllables = 0
  let all = 0
  for (let rate = 0.5; rate < 12; rate += 0.02) {
    const angle = (2 * Math.PI * rate) / FRAME_RATE
    let re = 0
    let im = 0
    for (let i = 0; i < count; i++) {
      const value = (wave[i] - mean) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / count))
      re += value * Math.cos(angle * i)
      im += value * Math.sin(angle * i)
    }
    const power = re * re + im * im
    all += power
    const repeating = Math.abs(rate / barsPerSecond - Math.round(rate / barsPerSecond)) * barsPerSecond < 0.14
    if (rate > 1.5 && rate < 8 && !repeating) syllables += power
  }
  return all > 0 ? Math.max(0, Math.min(1, (syllables / all - 0.04) / 0.22)) : 0
}

function bandEnergies(samples: Float32Array, side: Float32Array) {
  const frames = Math.max(0, Math.floor((samples.length - WINDOW) / HOP) + 1)
  const band = () => new Float32Array(frames)
  const bands = { low: band(), mid: band(), high: band(), center: band() }
  const bin = (hertz: number) => Math.round((hertz * WINDOW) / DETECT_RATE)
  const sum = (power: Float32Array, from: number, to: number) => {
    let total = 0
    for (let i = from; i < to; i++) total += power[i]
    return total
  }
  const sidePower: Float32Array[] = []
  const [voiceFrom, voiceTo] = [bin(300), bin(3000)]
  eachSpectrum(side, WINDOW, HOP, (_, power) => sidePower.push(power.slice(voiceFrom, voiceTo)))
  eachSpectrum(samples, WINDOW, HOP, (frame, power) => {
    bands.low[frame] = sum(power, bin(30), bin(150))
    bands.mid[frame] = sum(power, voiceFrom, voiceTo)
    bands.high[frame] = sum(power, voiceTo, WINDOW / 2)
    // Lead vocals are nearly always in the middle, so leave out what is off to the sides.
    let center = 0
    for (let i = voiceFrom; i < voiceTo; i++) {
      center += Math.max(0, Math.sqrt(power[i]) - 1.5 * Math.sqrt(sidePower[frame][i - voiceFrom])) ** 2
    }
    bands.center[frame] = center
  })
  return bands
}

function noteEnergies(samples: Float32Array): Float32Array[] {
  const frames: Float32Array[] = []
  const noteOfBin = Array.from({ length: NOTE_WINDOW / 2 }, (_, i) => {
    const hertz = (i * DETECT_RATE) / NOTE_WINDOW
    if (hertz < 130 || hertz > 2000) return -1
    return (((Math.round(12 * Math.log2(hertz / 440)) + 9) % 12) + 12) % 12
  })
  eachSpectrum(samples, NOTE_WINDOW, NOTE_HOP, (_, power) => {
    const notes = new Float32Array(12)
    let total = 1e-9
    noteOfBin.forEach((note, i) => {
      if (note < 0) return
      const strength = Math.sqrt(power[i])
      notes[note] += strength
      total += strength
    })
    frames.push(notes.map((v) => v / total))
  })
  return frames
}

function eachSpectrum(
  samples: Float32Array,
  size: number,
  hop: number,
  visit: (frame: number, power: Float32Array) => void,
) {
  const taper = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size))
  const re = new Float32Array(size)
  const im = new Float32Array(size)
  const power = new Float32Array(size / 2)
  for (let frame = 0; frame * hop + size <= samples.length; frame++) {
    for (let i = 0; i < size; i++) re[i] = samples[frame * hop + i] * taper[i]
    im.fill(0)
    fft(re, im)
    for (let i = 0; i < size / 2; i++) power[i] = (re[i] * re[i] + im[i] * im[i]) / size
    visit(frame, power)
  }
}
