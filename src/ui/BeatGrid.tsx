import { memo } from 'react'

interface Props {
  tempo: number
  zoom: number
  visibleFrom: number
  visibleTo: number
}

/** Lines on every beat, with a stronger one every fourth. Shows fewer when zoomed out. */
export const BeatGrid = memo(function BeatGrid({ tempo, zoom, visibleFrom, visibleTo }: Props) {
  const beat = (60 / tempo) * zoom
  const every = [1, 4, 16, 64].find((beats) => beats * beat >= 10) ?? 256
  const spacing = beat * every
  const lines = []
  for (let i = Math.floor(visibleFrom / spacing); i * spacing < visibleTo; i++) {
    lines.push(<i key={i} className={i % 4 === 0 ? 'beat strong' : 'beat'} style={{ left: i * spacing }} />)
  }
  return <>{lines}</>
})
