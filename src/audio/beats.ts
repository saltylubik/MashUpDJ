/** A song's steady pulse: beats fall at `firstBeat`, then every 60 / bpm seconds. */
export interface Beats {
  bpm: number
  /** Seconds into the song, always within the first beat's length. */
  firstBeat: number
}

/** Detection works on a small mono copy: rhythm survives, and it is far quicker. */
export const DETECT_RATE = 11025

const WINDOW = 512
const HOP = 64
const FRAME_RATE = DETECT_RATE / HOP
/** Bins up to about 150 Hz, where the kick drum is. */
const LOW_BINS = 7
/** A hit registers in the window that begins this many seconds before it. */
const ONSET_DELAY = 0.036
const MIN_BPM = 70
const MAX_BPM = 180
const MIN_CLARITY = 8

/**
 * Finds the tempo and beat positions of a song with a steady tempo, or null if there is
 * no clear pulse. Songs that speed up and slow down only get an average.
 */
export function detectBeats(samples: Float32Array): Beats | null {
  const onsets = onsetStrength(samples)
  if (onsets.length < FRAME_RATE * 4) return null

  // How strongly the whole song pulses at exactly this tempo. The longer the song, the
  // sharper the peak, which is what makes the result precise enough not to drift.
  const strength = (bpm: number) =>
    [1, 2, 4].reduce((sum, harmonic) => sum + Math.hypot(...pulse(onsets, (bpm / 60) * harmonic)), 0) * usualness(bpm)

  let best = 0
  let bestStrength = 0
  for (const rough of roughTempos(onsets)) {
    let center = rough
    for (let range = rough * 0.02, step = 0.05; step > 0.0005; range = step * 2, step /= 5) {
      let localBest = 0
      const middle = center
      for (let bpm = middle - range; bpm <= middle + range; bpm += step) {
        const value = strength(bpm)
        if (value > localBest) [localBest, center] = [value, bpm]
      }
      if (localBest > bestStrength) [bestStrength, best] = [localBest, center]
    }
  }
  // What random noise would reach. A real beat is far above it.
  const noise = Math.sqrt(onsets.reduce((sum, value) => sum + value * value, 0))
  if (noise === 0 || bestStrength < noise * MIN_CLARITY) return null

  // Produced music is nearly always at a whole tempo.
  const bpm = Math.abs(best - Math.round(best)) < 0.04 ? Math.round(best) : Math.round(best * 1000) / 1000

  const beat = 60 / bpm
  const [re, im] = pulse(onsets, bpm / 60)
  const time = (-Math.atan2(im, re) / (2 * Math.PI)) * beat + ONSET_DELAY
  return { bpm, firstBeat: ((time % beat) + beat) % beat }
}

/** The part of the signal repeating at `frequency` per second, as a complex number. */
function pulse(onsets: Float32Array, frequency: number): [number, number] {
  const angle = (2 * Math.PI * frequency) / FRAME_RATE
  const stepRe = Math.cos(angle)
  const stepIm = -Math.sin(angle)
  let re = 0
  let im = 0
  let turnRe = 1
  let turnIm = 0
  for (const onset of onsets) {
    re += onset * turnRe
    im += onset * turnIm
    const next = turnRe * stepRe - turnIm * stepIm
    turnIm = turnRe * stepIm + turnIm * stepRe
    turnRe = next
  }
  return [re, im]
}

/** Half and double tempo fit a song too, so lean towards the usual range around 120. */
const usualness = (bpm: number) => Math.exp(-0.5 * (Math.log2(bpm / 122) / 0.7) ** 2)

/** Compares the song with delayed copies of itself. It matches well whole beats apart. */
function roughTempos(onsets: Float32Array): number[] {
  const match = (lag: number) => {
    const whole = Math.round(lag)
    let sum = 0
    for (let i = whole; i < onsets.length; i++) sum += onsets[i] * onsets[i - whole]
    return sum / (onsets.length - whole)
  }
  const tempos: { bpm: number; score: number }[] = []
  for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm *= 1.005) {
    const lag = (60 / bpm) * FRAME_RATE
    tempos.push({ bpm, score: (match(lag) + match(lag * 2) + match(lag * 4)) * usualness(bpm) })
  }
  return tempos
    .filter(({ score }, i) => score > (tempos[i - 1]?.score ?? 0) && score >= (tempos[i + 1]?.score ?? 0))
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(({ bpm }) => bpm)
}

/** How much new sound begins at each moment, counting low drums double. */
function onsetStrength(samples: Float32Array): Float32Array {
  const frames = Math.max(0, Math.floor((samples.length - WINDOW) / HOP) + 1)
  const raw = new Float32Array(frames)
  const taper = Float32Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW))
  const re = new Float32Array(WINDOW)
  const im = new Float32Array(WINDOW)
  const bins = WINDOW / 2
  let previous = new Float32Array(bins)
  let current = new Float32Array(bins)

  for (let frame = 0; frame < frames; frame++) {
    for (let i = 0; i < WINDOW; i++) re[i] = samples[frame * HOP + i] * taper[i]
    im.fill(0)
    fft(re, im)
    let low = 0
    let all = 0
    for (let bin = 1; bin < bins; bin++) {
      current[bin] = Math.log1p(10 * Math.hypot(re[bin], im[bin]))
      const rise = Math.max(0, current[bin] - previous[bin])
      all += rise
      if (bin <= LOW_BINS) low += rise
    }
    if (frame > 0) raw[frame] = all / bins + (2 * low) / LOW_BINS
    ;[previous, current] = [current, previous]
  }

  // Compare with the surrounding second, so loud and quiet sections count alike.
  const half = Math.round(FRAME_RATE / 2)
  const result = new Float32Array(frames)
  let sum = 0
  for (let i = -half; i < frames; i++) {
    if (i + half < frames) sum += raw[i + half]
    if (i - half - 1 >= 0) sum -= raw[i - half - 1]
    if (i >= 0) result[i] = Math.max(0, raw[i] - sum / (2 * half + 1))
  }
  let mean = 0
  for (const value of result) mean += value / frames
  return result.map((value) => value - mean)
}

/** In-place fast Fourier transform. The length must be a power of two. */
export function fft(re: Float32Array, im: Float32Array) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j], re[i]]
      ;[im[i], im[j]] = [im[j], im[i]]
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const angle = (-2 * Math.PI) / size
    for (let k = 0; k < size / 2; k++) {
      const cos = Math.cos(angle * k)
      const sin = Math.sin(angle * k)
      for (let a = k; a < n; a += size) {
        const b = a + size / 2
        const real = re[b] * cos - im[b] * sin
        const imag = re[b] * sin + im[b] * cos
        re[b] = re[a] - real
        im[b] = im[a] - imag
        re[a] += real
        im[a] += imag
      }
    }
  }
}
