import { SAMPLE_RATE } from '../audio/sources'
import type { Clip } from './types'

// Edits to a single clip. Each returns a new clip that is always valid: it stays inside its
// song and on the timeline, and its fades fit within it.

/** The shortest a clip can become, in seconds. */
export const MIN_CLIP = 0.05

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export const clipEnd = (clip: Clip) => clip.start + clip.duration

export const contains = (clip: Clip, time: number) =>
  time - clip.start >= MIN_CLIP && clipEnd(clip) - time >= MIN_CLIP

export function moveTo(clip: Clip, start: number): Clip {
  return { ...clip, start: Math.max(0, start) }
}

function fitFades(clip: Clip): Clip {
  const fadeIn = Math.min(clip.fadeIn, clip.duration)
  return { ...clip, fadeIn, fadeOut: Math.min(clip.fadeOut, clip.duration - fadeIn) }
}

/** Moves the left edge to `time`. The music under the rest of the clip stays where it is. */
export function trimStart(clip: Clip, time: number): Clip {
  const start = clamp(time, Math.max(0, clip.start - clip.offset), clipEnd(clip) - MIN_CLIP)
  const change = start - clip.start
  return fitFades({ ...clip, start, offset: clip.offset + change, duration: clip.duration - change })
}

/** Moves the right edge to `time`. */
export function trimEnd(clip: Clip, time: number, sourceDuration: number): Clip {
  return fitFades({ ...clip, duration: clamp(time - clip.start, MIN_CLIP, sourceDuration - clip.offset) })
}

export function setFadeIn(clip: Clip, seconds: number): Clip {
  return { ...clip, fadeIn: clamp(seconds, 0, clip.duration - clip.fadeOut) }
}

export function setFadeOut(clip: Clip, seconds: number): Clip {
  return { ...clip, fadeOut: clamp(seconds, 0, clip.duration - clip.fadeIn) }
}

/** Two clips that together play the same as the original, or null if `time` is not inside it. */
export function splitClip(clip: Clip, time: number, newId = ''): [Clip, Clip] | null {
  if (!contains(clip, time)) return null
  // Cut between two samples, so no fraction of one is lost or played twice.
  const firstDuration = Math.round((time - clip.start) * SAMPLE_RATE) / SAMPLE_RATE
  const first = fitFades({ ...clip, duration: firstDuration, fadeOut: 0 })
  const second = fitFades({
    ...clip,
    id: newId,
    start: clip.start + firstDuration,
    offset: clip.offset + firstDuration,
    duration: clip.duration - firstDuration,
    fadeIn: 0,
  })
  return [first, second]
}
