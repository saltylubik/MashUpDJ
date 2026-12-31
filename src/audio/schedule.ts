import type { Clip } from '../state/types'
import { SAMPLE_RATE } from './sources'

/** Ears hear loudness on a curve, so squaring makes the slider feel even along its length. */
export const volumeToGain = (volume: number) => volume * volume

export interface ClipPlan {
  /** Seconds after playback begins. */
  delay: number
  /** Where in the song to begin. */
  offset: number
  duration: number
}

const toSample = (seconds: number) => Math.round(seconds * SAMPLE_RATE)

/**
 * What a clip has to do when playback begins at `from`, or null if it is already over.
 * Everything lands on whole samples, so pieces cut from one song join without a gap or an
 * overlap, either of which would be heard as a click.
 */
export function planClip(clip: Clip, from: number): ClipPlan | null {
  const start = toSample(clip.start) - toSample(from)
  const end = toSample(clip.start + clip.duration) - toSample(from)
  const skipped = Math.max(0, -start)
  const duration = end - start - skipped
  if (duration <= 0) return null
  return {
    delay: Math.max(0, start) / SAMPLE_RATE,
    offset: (toSample(clip.offset) + skipped) / SAMPLE_RATE,
    duration: duration / SAMPLE_RATE,
  }
}

/** Steps used to draw a fade's curve. Enough to sound smooth. */
const FADE_STEPS = 16

/**
 * How loud the clip is (0..1) at `time` seconds into it. The curve keeps the total
 * loudness steady when one song fades out while another fades in.
 */
export function fadeLevel(clip: Clip, time: number): number {
  const curve = (progress: number) => Math.sin((Math.max(0, Math.min(1, progress)) * Math.PI) / 2)
  const fadeIn = clip.fadeIn > 0 ? curve(time / clip.fadeIn) : 1
  const fadeOut = clip.fadeOut > 0 ? curve((clip.duration - time) / clip.fadeOut) : 1
  return Math.min(fadeIn, fadeOut)
}

/** Points along the clip's fades from `from` seconds into it, to be joined by straight lines. */
export function fadePoints(clip: Clip, from: number): { time: number; level: number }[] {
  const times = [from]
  for (let i = 0; i <= FADE_STEPS; i++) {
    if (clip.fadeIn > 0) times.push((clip.fadeIn * i) / FADE_STEPS)
    if (clip.fadeOut > 0) times.push(clip.duration - clip.fadeOut + (clip.fadeOut * i) / FADE_STEPS)
  }
  return [...new Set(times)]
    .filter((time) => time >= from)
    .sort((a, b) => a - b)
    .map((time) => ({ time, level: fadeLevel(clip, time) }))
}

/** Works on a live or an offline context, so an exported file sounds the same as playback. */
export function startClip(
  context: BaseAudioContext,
  buffer: AudioBuffer,
  clip: Clip,
  plan: ClipPlan,
  startAt: number,
  output: AudioNode,
): AudioBufferSourceNode {
  const begin = toSample(startAt + plan.delay) / SAMPLE_RATE
  const skipped = Math.max(0, plan.offset - clip.offset)
  const fades = new GainNode(context, { gain: fadeLevel(clip, skipped) })
  if (clip.fadeIn > 0 || clip.fadeOut > 0) {
    fadePoints(clip, skipped).forEach(({ time, level }, i) => {
      const at = begin + time - skipped
      if (i === 0) fades.gain.setValueAtTime(level, at)
      else fades.gain.linearRampToValueAtTime(level, at)
    })
  }
  const node = new AudioBufferSourceNode(context, { buffer })
  fades.connect(output)
  if (clip.bassCut) return startWithoutBass(context, node, fades, plan, begin)
  node.connect(fades)
  // Browsers sometimes play one sample too many when the end falls exactly on a sample.
  // Ending half a sample earlier gives exactly the intended number.
  node.start(begin, plan.offset, plan.duration - 0.5 / SAMPLE_RATE)
  return node
}

/** Two filters in a row that together leave everything above BASS_LIMIT as it was. */
const BASS_LIMIT = 200
const FILTER_SHAPES = [-5.33, 2.32]
/** Filters need a moment to settle, so they start on the music just before the clip. */
const SETTLE = 0.03

function startWithoutBass(
  context: BaseAudioContext,
  node: AudioBufferSourceNode,
  output: GainNode,
  plan: ClipPlan,
  begin: number,
): AudioBufferSourceNode {
  // Opens for exactly the clip's own samples, hiding the settling and the filters' echo.
  const half = 0.5 / SAMPLE_RATE
  const gate = new GainNode(context, { gain: 0 })
  gate.gain.setValueAtTime(1, Math.max(0, begin - half))
  gate.gain.setValueAtTime(0, begin + plan.duration - half)

  const early = toSample(Math.max(0, Math.min(SETTLE, plan.offset, begin - context.currentTime - 0.01))) / SAMPLE_RATE
  FILTER_SHAPES.reduce<AudioNode>((from, Q) => {
    return from.connect(new BiquadFilterNode(context, { type: 'highpass', frequency: BASS_LIMIT, Q }))
  }, node)
    .connect(gate)
    .connect(output)
  node.start(toSample(begin - early) / SAMPLE_RATE, plan.offset - early, plan.duration + early - half)
  return node
}

/** Several loud songs added together exceed what speakers can play. This tames the peaks. */
export function createLimiter(context: BaseAudioContext): DynamicsCompressorNode {
  return new DynamicsCompressorNode(context, { threshold: -3, knee: 0, ratio: 20, attack: 0.002, release: 0.1 })
}
