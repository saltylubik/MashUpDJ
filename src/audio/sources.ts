import type { Source } from '../state/types'
import { computePeaks } from './peaks'

/**
 * One sample rate for the whole app. Most music is 44.1 kHz already, so this avoids
 * needless conversion and uses less memory than the 48 kHz many computers default to.
 */
export const SAMPLE_RATE = 44100

// Decoded songs, about 20 MB per stereo minute. Clips refer to these by id and never copy them.
const buffers = new Map<string, AudioBuffer>()

export const getAudio = (sourceId: string) => buffers.get(sourceId)

export function freeAudioExcept(usedIds: Set<string>) {
  for (const id of buffers.keys()) if (!usedIds.has(id)) buffers.delete(id)
}

/** Decodes a file. The audio is only held on to once the caller runs `keepAudio`. */
export async function decodeSource(file: File): Promise<{ source: Source; keepAudio: () => void }> {
  const decoder = new OfflineAudioContext(2, 1, SAMPLE_RATE)
  const buffer = await decoder.decodeAudioData(await file.arrayBuffer())
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i))
  const source: Source = {
    id: crypto.randomUUID(),
    name: file.name.replace(/\.[^.]+$/, ''),
    duration: buffer.duration,
    peaks: await computePeaks(channels, buffer.sampleRate),
  }
  return { source, keepAudio: () => buffers.set(source.id, buffer) }
}
