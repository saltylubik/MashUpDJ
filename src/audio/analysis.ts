import type { AnalysisRequest } from './analysis.worker'
import { DETECT_RATE, type Beats } from './beats'
import type { Phrase } from './songMap'

/** A small copy of a song: what both speakers share, and what differs between them. */
function shrink(song: AudioBuffer) {
  const step = song.sampleRate / DETECT_RATE
  const left = song.getChannelData(0)
  const right = song.getChannelData(song.numberOfChannels > 1 ? 1 : 0)
  const mid = new Float32Array(Math.floor(song.length / step))
  const side = new Float32Array(mid.length)
  for (let i = 0; i < mid.length; i++) {
    for (let j = i * step; j < (i + 1) * step; j++) {
      mid[i] += (left[j] + right[j]) / 2 / step
      side[i] += (left[j] - right[j]) / 2 / step
    }
  }
  return { mid, side }
}

function run<Result>(request: AnalysisRequest): Promise<Result> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<Result>) => {
      worker.terminate()
      resolve(event.data)
    }
    worker.onerror = (event) => {
      worker.terminate()
      reject(new Error(event.message))
    }
    const { mid } = request
    worker.postMessage(request, request.task === 'map' ? [mid.buffer, request.side.buffer] : [mid.buffer])
  })
}

export const findBeats = (song: AudioBuffer) => run<Beats | null>({ task: 'beats', mid: shrink(song).mid })

export const findPhrases = (song: AudioBuffer, beats: Beats) => run<Phrase[]>({ task: 'map', ...shrink(song), beats })
