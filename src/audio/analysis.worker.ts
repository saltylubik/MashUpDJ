import { detectBeats, type Beats } from './beats'
import { mapSong } from './songMap'

export type AnalysisRequest =
  | { task: 'beats'; mid: Float32Array }
  | { task: 'map'; mid: Float32Array; side: Float32Array; beats: Beats }

// Runs in the background, because each task takes up to a second.
self.onmessage = ({ data }: MessageEvent<AnalysisRequest>) => {
  self.postMessage(data.task === 'beats' ? detectBeats(data.mid) : mapSong(data.mid, data.side, data.beats))
}
