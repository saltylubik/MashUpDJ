import type { Beats } from '../audio/beats'
import type { Peaks } from '../audio/peaks'

/** A loaded song. The decoded audio itself lives in audio/sources.ts, outside UI state. */
export interface Source {
  id: string
  name: string
  duration: number
  peaks: Peaks
  /** Null when no steady beat was found. */
  beats: Beats | null
}

/**
 * A piece of a song placed on the timeline. All times are in seconds as heard, so after
 * any change of speed.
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
  /** Leaves out the bass and kick drum, to make room for another song's. */
  bassCut: boolean
}

export interface Track {
  id: string
  name: string
  /** Slider position from 0 to 1. See volumeToGain for the loudness it gives. */
  volume: number
  muted: boolean
  /** While any track is soloed, only soloed tracks are heard. */
  soloed: boolean
  /** How fast the song plays, where 1 is unchanged. The pitch stays the same. */
  speed: number
  /** How far the song's key is shifted. */
  semitones: number
  clips: Clip[]
}

/** Everything undo can bring back. Never modified in place, only replaced. */
export interface Project {
  tracks: Track[]
  sources: Record<string, Source>
  /** Beats per minute of the grid that songs snap to. */
  tempo: number
}
