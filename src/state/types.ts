import type { Peaks } from '../audio/peaks'

/** A loaded song. The decoded audio itself lives in audio/sources.ts, outside UI state. */
export interface Source {
  id: string
  name: string
  duration: number
  peaks: Peaks
}

/**
 * A piece of a song placed on the timeline. All times are in seconds.
 * `offset` and `duration` select the part of the song that plays, so trimming and
 * splitting only change these numbers and never the song itself.
 */
export interface Clip {
  id: string
  sourceId: string
  start: number
  offset: number
  duration: number
  /** Length of each fade. Together they never exceed `duration`. */
  fadeIn: number
  fadeOut: number
}

export interface Track {
  id: string
  name: string
  /** Slider position from 0 to 1. See volumeToGain for the loudness it gives. */
  volume: number
  muted: boolean
  /** While any track is soloed, only soloed tracks are heard. */
  soloed: boolean
  clips: Clip[]
}

/** Everything undo can bring back. Never modified in place, only replaced. */
export interface Project {
  tracks: Track[]
  sources: Record<string, Source>
}
