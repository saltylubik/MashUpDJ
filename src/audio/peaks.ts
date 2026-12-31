/**
 * A small summary of a song for drawing its waveform. Each level stores the lowest and
 * highest sample of every block, as [min, max, min, max, ...] scaled to -127..127.
 * Level 0 has BASE_BLOCK samples per block and each further level has 4 times more, so
 * drawing costs about the same at any zoom and never touches the full audio.
 */
export interface Peaks {
  sampleRate: number
  levels: Int8Array[]
}

export const BASE_BLOCK = 128
const LEVEL_STEP = 4
const LEVEL_COUNT = 6

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve))
const toInt8 = (value: number) => Math.round(Math.max(-1, Math.min(1, value)) * 127)

export async function computePeaks(channels: Float32Array[], sampleRate: number): Promise<Peaks> {
  const length = channels[0].length
  const base = new Int8Array(Math.ceil(length / BASE_BLOCK) * 2)
  let sliceStart = performance.now()

  for (let block = 0; block < base.length / 2; block++) {
    const from = block * BASE_BLOCK
    const to = Math.min(length, from + BASE_BLOCK)
    let min = Infinity
    let max = -Infinity
    for (const samples of channels) {
      for (let i = from; i < to; i++) {
        const value = samples[i]
        if (value < min) min = value
        if (value > max) max = value
      }
    }
    base[block * 2] = toInt8(min)
    base[block * 2 + 1] = toInt8(max)

    // Work in slices of a few milliseconds so the page stays responsive.
    if (block % 512 === 511 && performance.now() - sliceStart > 8) {
      await nextTask()
      sliceStart = performance.now()
    }
  }

  const levels: Int8Array[] = [base]
  while (levels.length < LEVEL_COUNT) levels.push(shrink(levels[levels.length - 1]))
  return { sampleRate, levels }
}

function shrink(level: Int8Array): Int8Array {
  const blocks = level.length / 2
  const result = new Int8Array(Math.ceil(blocks / LEVEL_STEP) * 2)
  for (let block = 0; block < result.length / 2; block++) {
    const [min, max] = rangeOf(level, block * LEVEL_STEP, Math.min(blocks, (block + 1) * LEVEL_STEP))
    result[block * 2] = min
    result[block * 2 + 1] = max
  }
  return result
}

function rangeOf(level: Int8Array, from: number, to: number): [number, number] {
  let min = 127
  let max = -127
  for (let i = from; i < to; i++) {
    if (level[i * 2] < min) min = level[i * 2]
    if (level[i * 2 + 1] > max) max = level[i * 2 + 1]
  }
  return [min, max]
}

/** Lowest and highest value (-1..1) for each of `columns` columns, starting at `startTime`. */
export function readPeaks(peaks: Peaks, startTime: number, secondsPerColumn: number, columns: number) {
  const samplesPerColumn = secondsPerColumn * peaks.sampleRate
  let index = 0
  while (index < peaks.levels.length - 1 && BASE_BLOCK * LEVEL_STEP ** (index + 1) <= samplesPerColumn) index++
  const level = peaks.levels[index]
  const blockSize = BASE_BLOCK * LEVEL_STEP ** index
  const blocks = level.length / 2
  const result = new Float32Array(columns * 2)

  for (let column = 0; column < columns; column++) {
    const startSample = startTime * peaks.sampleRate + column * samplesPerColumn
    const from = Math.max(0, Math.floor(startSample / blockSize))
    const to = Math.min(blocks, Math.max(from + 1, Math.floor((startSample + samplesPerColumn) / blockSize)))
    if (from >= to) continue
    const [min, max] = rangeOf(level, from, to)
    result[column * 2] = min / 127
    result[column * 2 + 1] = max / 127
  }
  return result
}
