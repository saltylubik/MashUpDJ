import type { Source } from '../state/types'
import { DETECT_RATE, type Beats } from './beats'
import { computePeaks } from './peaks'

/**
 * One sample rate for the whole app. Most music is 44.1 kHz already, so this avoids
 * needless conversion and uses less memory than the 48 kHz many computers default to.
 */
export const SAMPLE_RATE = 44100

// Decoded songs, about 20 MB per stereo minute. Clips refer to these by id and never copy them.
const buffers = new Map<string, AudioBuffer>()

export const getOriginal = (sourceId: string) => buffers.get(sourceId)

export function freeAudioExcept(usedIds: Set<string>) {
  for (const id of buffers.keys()) if (!usedIds.has(id)) buffers.delete(id)
}

/** Decodes a file. The audio is only held on to once the caller runs `keepAudio`. */
export async function decodeSource(file: File): Promise<{ source: Source; keepAudio: () => void }> {
  const decoder = new OfflineAudioContext(2, 1, SAMPLE_RATE)
  const buffer = await decoder.decodeAudioData(await file.arrayBuffer())
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i))
  const [peaks, beats] = await Promise.all([computePeaks(channels, buffer.sampleRate), findBeats(channels)])
  const source: Source = {
    id: crypto.randomUUID(),
    name: file.name.replace(/\.[^.]+$/, ''),
    duration: buffer.duration,
    peaks,
    beats,
  }
  return { source, keepAudio: () => buffers.set(source.id, buffer) }
}

function findBeats(channels: Float32Array[]): Promise<Beats | null> {
  const step = SAMPLE_RATE / DETECT_RATE
  const small = new Float32Array(Math.floor(channels[0].length / step))
  for (const samples of channels) {
    for (let i = 0; i < small.length; i++) {
      let sum = 0
      for (let j = 0; j < step; j++) sum += samples[i * step + j]
      small[i] += sum / step / channels.length
    }
  }
  return new Promise((resolve) => {
    const worker = new Worker(new URL('./beats.worker.ts', import.meta.url), { type: 'module' })
    const finish = (beats: Beats | null) => {
      worker.terminate()
      resolve(beats)
    }
    worker.onmessage = (event: MessageEvent<Beats | null>) => finish(event.data)
    // A song without known beats still plays, so this is no reason to refuse the file.
    worker.onerror = (event) => {
      console.error('Beat detection failed', event.message)
      finish(null)
    }
    worker.postMessage(small, [small.buffer])
  })
}
