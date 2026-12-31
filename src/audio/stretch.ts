import { useSyncExternalStore } from 'react'
import { getProject, subscribe } from '../state/store'
import type { Track } from '../state/types'
import { getOriginal, SAMPLE_RATE } from './sources'

// A track with a changed tempo or key plays a converted copy of its song. The copy is made
// once, in the background, so playback itself stays as light and exact as for any other
// song. Copies take as much memory as songs, so only those in use are kept.

const copies = new Map<string, AudioBuffer>()
const failed = new Set<string>()
const listeners = new Set<() => void>()
let working = false

interface Wanted {
  key: string
  sourceId: string
  speed: number
  semitones: number
}

/** The copies this track needs, or none if it plays its song unchanged. */
function copiesFor(track: Track): Wanted[] {
  const { speed, semitones } = track
  if (speed === 1 && semitones === 0) return []
  const sourceIds = [...new Set(track.clips.map((c) => c.sourceId))]
  return sourceIds.map((sourceId) => ({ key: `${sourceId} ${speed} ${semitones}`, sourceId, speed, semitones }))
}

/** The audio a track plays for a song, or undefined while its copy is being made. */
export function getAudio(sourceId: string, { speed, semitones }: Track): AudioBuffer | undefined {
  if (speed === 1 && semitones === 0) return getOriginal(sourceId)
  return copies.get(`${sourceId} ${speed} ${semitones}`)
}

export type StretchStatus = 'ready' | 'working' | 'failed'

export function onAudioReady(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function stretchStatus(track: Track): StretchStatus {
  const wanted = copiesFor(track)
  if (wanted.some(({ key }) => failed.has(key))) return 'failed'
  return wanted.every(({ key }) => copies.has(key)) ? 'ready' : 'working'
}

export const useStretchStatus = (track: Track) => useSyncExternalStore(onAudioReady, () => stretchStatus(track))

const allWanted = () => getProject().tracks.flatMap(copiesFor)

function dropUnused() {
  const keys = new Set(allWanted().map((w) => w.key))
  for (const key of copies.keys()) if (!keys.has(key)) copies.delete(key)
}

/** Makes missing copies one by one, looking again each time at what is still wanted. */
async function work() {
  dropUnused()
  if (working) return
  working = true
  for (;;) {
    const next = allWanted().find(({ key }) => !copies.has(key) && !failed.has(key))
    if (!next) break
    try {
      copies.set(next.key, await stretch(getOriginal(next.sourceId)!, next.speed, next.semitones))
    } catch (error) {
      console.error('Could not change tempo or key', error)
      failed.add(next.key)
    }
    dropUnused()
    listeners.forEach((listener) => listener())
  }
  working = false
}
subscribe(() => void work())

/** `speed` 1.1 is 10% faster at the same pitch. 12 semitones is an octave. */
export async function stretch(song: AudioBuffer, speed: number, semitones: number): Promise<AudioBuffer> {
  const { default: createStretchNode } = await import('signalsmith-stretch')
  const channels = Array.from({ length: song.numberOfChannels }, (_, i) => song.getChannelData(i).slice())
  const context = new OfflineAudioContext(channels.length, Math.round(song.length / speed), SAMPLE_RATE)
  const node = await createStretchNode(context, {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [channels.length],
  })
  await node.addBuffers(channels)
  await node.schedule({ active: true, input: 0, output: 0, rate: speed, semitones })
  node.connect(context.destination)
  return context.startRendering()
}
