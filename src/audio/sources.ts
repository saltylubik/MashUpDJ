import type { Source } from '../state/types'
import { findBeats } from './analysis'
import { computePeaks } from './peaks'

/**
 * One sample rate for the whole app. Most music is 44.1 kHz already, so this avoids
 * needless conversion and uses less memory than the 48 kHz many computers default to.
 */
export const SAMPLE_RATE = 44100

// Decoded songs, about 20 MB per stereo minute. Clips refer to these by id and never copy them.
const buffers = new Map<string, AudioBuffer>()

/** The same songs as files, for saving the project. */
const files = new Map<string, Blob>()

export const getOriginal = (sourceId: string) => buffers.get(sourceId)
export const getFile = (sourceId: string) => files.get(sourceId)

export function keepAudio(sourceId: string, buffer: AudioBuffer, file: Blob) {
  buffers.set(sourceId, buffer)
  files.set(sourceId, file)
}

export function freeAudioExcept(usedIds: Set<string>) {
  for (const id of buffers.keys()) {
    if (usedIds.has(id)) continue
    buffers.delete(id)
    files.delete(id)
  }
}

export function decodeAudio(bytes: ArrayBuffer): Promise<AudioBuffer> {
  return new OfflineAudioContext(2, 1, SAMPLE_RATE).decodeAudioData(bytes)
}

/** Decodes a file. The audio is only held on to once the caller runs `keepAudio`. */
export async function decodeSource(file: File): Promise<{ source: Source; keepAudio: () => void }> {
  const bytes = await file.arrayBuffer()
  // A copy, since the file on disk may be moved or changed before the project is saved.
  const copy = new Blob([bytes], { type: file.type })
  const buffer = await decodeAudio(bytes)
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i))
  const [peaks, beats] = await Promise.all([
    computePeaks(channels, buffer.sampleRate),
    // A song without known beats still plays, so this is no reason to refuse the file.
    findBeats(buffer).catch((error) => {
      console.error('Beat detection failed', error)
      return null
    }),
  ])
  const source: Source = {
    id: crypto.randomUUID(),
    name: file.name.replace(/\.[^.]+$/, ''),
    duration: buffer.duration,
    peaks,
    beats,
  }
  return { source, keepAudio: () => keepAudio(source.id, buffer, copy) }
}
