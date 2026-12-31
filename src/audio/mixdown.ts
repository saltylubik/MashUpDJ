import { isAudible, projectDuration } from '../state/project'
import { getProject } from '../state/store'
import type { Track } from '../state/types'
import { createLimiter, planClip, startClip, volumeToGain } from './schedule'
import { SAMPLE_RATE } from './sources'
import { getAudio, onAudioReady, stretchStatus } from './stretch'

/** The limiter answers a few milliseconds late, so the end needs a little extra room. */
const TAIL = 0.02
/** Highest level in a file. Files can't hold louder peaks, and MP3 adds a little of its own. */
const CEILING = 0.97

export const audibleTracks = (tracks: Track[]) => tracks.filter((t) => t.clips.length > 0 && isAudible(t, tracks))

/** Resolves once every song that will be heard has its tempo and key applied. */
function tracksReady(signal: AbortSignal): Promise<Track[]> {
  return new Promise((resolve, reject) => {
    const check = () => {
      const tracks = audibleTracks(getProject().tracks)
      const statuses = tracks.map(stretchStatus)
      if (signal.aborted) reject(signal.reason)
      else if (statuses.includes('failed')) reject(new Error('A song could not be converted'))
      else if (statuses.includes('working')) return
      else resolve(tracks)
      stop()
      signal.removeEventListener('abort', check)
    }
    const stop = onAudioReady(check)
    signal.addEventListener('abort', check)
    check()
  })
}

/** Plays the whole mashup into memory, much faster than listening, using playback's own code. */
export async function renderMix(signal: AbortSignal): Promise<AudioBuffer> {
  const tracks = await tracksReady(signal)
  const length = Math.ceil((projectDuration(tracks) + TAIL) * SAMPLE_RATE)
  const context = new OfflineAudioContext(2, length, SAMPLE_RATE)
  const master = createLimiter(context)
  master.connect(context.destination)
  for (const track of tracks) {
    const gain = new GainNode(context, { gain: volumeToGain(track.volume) })
    gain.connect(master)
    for (const clip of track.clips) {
      const plan = planClip(clip, 0)
      if (plan) startClip(context, getAudio(clip.sourceId, track)!, clip, plan, 0, gain)
    }
  }
  const mix = await context.startRendering()
  signal.throwIfAborted()
  lowerPeaks([mix.getChannelData(0), mix.getChannelData(1)])
  return mix
}

/** Turns the whole mix down slightly if any peak is too loud for a file. Never turns it up. */
export function lowerPeaks(channels: Float32Array[]) {
  let peak = 0
  for (const samples of channels) for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]))
  if (peak <= CEILING) return
  const gain = CEILING / peak
  for (const samples of channels) for (let i = 0; i < samples.length; i++) samples[i] *= gain
}
