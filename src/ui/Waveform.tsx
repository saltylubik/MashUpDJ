import { memo, useLayoutEffect, useRef } from 'react'
import { readPeaks, type Peaks } from '../audio/peaks'

/**
 * Waveforms are drawn in tiles of this many pixels, and only tiles in view exist. A whole
 * song zoomed in would be wider than browsers allow a single canvas to be.
 */
export const TILE_WIDTH = 512
const HEIGHT = 124

interface Props {
  peaks: Peaks
  /** Pixel width of the whole song, and how much of its beginning the clip leaves out. */
  songWidth: number
  skipped: number
  zoom: number
  speed: number
  color: string
  /** The part of the clip in view. */
  visibleFrom: number
  visibleTo: number
}

/** Tiles belong to the song, not the clip, so trimming slides them and never redraws them. */
export function Waveform({ peaks, songWidth, skipped, zoom, speed, color, visibleFrom, visibleTo }: Props) {
  const first = Math.floor((skipped + visibleFrom) / TILE_WIDTH)
  const last = Math.ceil(Math.min(songWidth, skipped + visibleTo) / TILE_WIDTH)
  const tiles = []
  for (let i = first; i < last; i++) {
    tiles.push(
      <Tile
        key={i}
        peaks={peaks}
        startTime={((i * TILE_WIDTH) / zoom) * speed}
        width={Math.min(TILE_WIDTH, Math.ceil(songWidth - i * TILE_WIDTH))}
        zoom={zoom / speed}
        left={i * TILE_WIDTH}
        color={color}
      />,
    )
  }
  return (
    <div className="tiles" style={{ transform: `translateX(${-skipped}px)` }}>
      {tiles}
    </div>
  )
}

interface TileProps {
  peaks: Peaks
  startTime: number
  left: number
  width: number
  /** Pixels per second of the original song. */
  zoom: number
  color: string
}

const Tile = memo(function Tile({ peaks, startTime, left, width, zoom, color }: TileProps) {
  const ref = useRef<HTMLCanvasElement>(null)

  useLayoutEffect(() => {
    const canvas = ref.current!
    const ratio = window.devicePixelRatio || 1
    canvas.width = Math.round(width * ratio)
    canvas.height = HEIGHT * ratio
    const context = canvas.getContext('2d')!
    const values = readPeaks(peaks, startTime, 1 / (zoom * ratio), canvas.width)
    const middle = canvas.height / 2
    context.fillStyle = color
    context.beginPath()
    for (let x = 0; x < canvas.width; x++) {
      const top = middle - values[x * 2 + 1] * middle
      const bottom = middle - values[x * 2] * middle
      context.rect(x, top, 1, Math.max(1, bottom - top))
    }
    context.fill()
  }, [peaks, startTime, width, zoom, color])

  return <canvas ref={ref} className="tile" style={{ left, width, height: HEIGHT }} />
})
