import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { engine } from '../audio/engine'
import { isAudible, projectDuration } from '../state/project'
import { useSelectedClipId } from '../state/selection'
import { isSnapping } from '../state/snap'
import { useProject } from '../state/store'
import { snapTime } from '../state/tempo'
import { BeatGrid } from './BeatGrid'
import { formatTime, rulerStep } from './format'
import { Slider } from './Slider'
import { TrackRow } from './TrackRow'
import { useFrame } from './useFrame'
import { TILE_WIDTH } from './Waveform'
import { Welcome } from './Welcome'
import { clampZoom, MAX_ZOOM, MIN_ZOOM } from './zoom'

/** Must match --header-width in styles.css. */
const HEADER_WIDTH = 260

export function Timeline({ zoom, onZoom }: { zoom: number; onZoom: (zoom: number) => void }) {
  const { tracks, sources, tempo } = useProject()
  const selectedClipId = useSelectedClipId()
  const scroller = useRef<HTMLDivElement>(null)
  const playhead = useRef<HTMLDivElement>(null)
  const lastPlayheadX = useRef(0)
  const [visible, setVisible] = useState({ from: 0, to: 4 * TILE_WIDTH })
  const [viewWidth, setViewWidth] = useState(1000)

  const empty = projectDuration(tracks) === 0

  // Room after the last clip, so there is always somewhere to drag a song to.
  const width = Math.max(viewWidth, (projectDuration(tracks) + 60) * zoom)

  // Rounded to whole waveform tiles, so scrolling only re-renders when a new tile appears.
  const updateVisible = useEffectEvent(() => {
    const el = scroller.current!
    const laneWidth = Math.max(0, el.clientWidth - HEADER_WIDTH)
    const from = Math.floor(el.scrollLeft / TILE_WIDTH) * TILE_WIDTH
    const to = Math.ceil((el.scrollLeft + laneWidth) / TILE_WIDTH) * TILE_WIDTH
    setVisible((v) => (v.from === from && v.to === to ? v : { from, to }))
    setViewWidth(laneWidth)
  })

  const onWheel = useEffectEvent((event: WheelEvent) => {
    // A trackpad pinch arrives as a wheel event with ctrlKey set.
    if (!event.ctrlKey && !event.metaKey) return
    event.preventDefault()
    onZoom(clampZoom(zoom * Math.exp(-event.deltaY * 0.01)))
  })

  useEffect(() => {
    const el = scroller.current!
    const observer = new ResizeObserver(() => updateVisible())
    const handleScroll = () => updateVisible()
    const handleWheel = (event: WheelEvent) => onWheel(event)
    observer.observe(el)
    el.addEventListener('scroll', handleScroll, { passive: true })
    el.addEventListener('wheel', handleWheel, { passive: false })
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', handleScroll)
      el.removeEventListener('wheel', handleWheel)
    }
  }, [])

  // Zoom around the middle of the view rather than the start of the timeline.
  const previousZoom = useRef(zoom)
  useLayoutEffect(() => {
    const el = scroller.current!
    const half = (el.clientWidth - HEADER_WIDTH) / 2
    if (previousZoom.current !== zoom && el.scrollLeft > 0) {
      el.scrollLeft = ((el.scrollLeft + half) / previousZoom.current) * zoom - half
    }
    previousZoom.current = zoom
    updateVisible()
  }, [zoom])

  useFrame(() => {
    engine.stopAtEnd()
    const el = scroller.current
    if (!el || !playhead.current) return
    const x = engine.getAudiblePosition() * zoom
    if (x === lastPlayheadX.current) return
    playhead.current.style.transform = `translateX(${x}px)`
    // Turn the page when the playhead runs off the right edge, unless the user scrolled away.
    const right = el.scrollLeft + el.clientWidth - HEADER_WIDTH
    if (engine.isPlaying() && lastPlayheadX.current <= right && x > right) el.scrollLeft = x - 40
    if (x === 0) el.scrollLeft = 0
    lastPlayheadX.current = x
  })

  const seekTo = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return
    const time = (event.clientX - event.currentTarget.getBoundingClientRect().left) / zoom
    engine.seek(isSnapping() ? snapTime(time, tempo) : time)
  }

  const step = rulerStep(zoom)
  const firstMark = Math.floor(visible.from / zoom / step)
  const markCount = Math.ceil((Math.min(visible.to, width) - visible.from) / zoom / step) + 1

  return (
    <div className="timeline" ref={scroller}>
      <div className="timeline-content" style={{ width: HEADER_WIDTH + width }}>
        <div className="ruler-row">
          <div className="ruler-corner">
            <label className="zoom">
              Zoom
              <Slider
                label="Zoom"
                min={Math.log(MIN_ZOOM)}
                max={Math.log(MAX_ZOOM)}
                step={0.01}
                value={Math.log(zoom)}
                onChange={(value) => onZoom(clampZoom(Math.exp(value)))}
              />
            </label>
          </div>
          <div className="ruler" style={{ width }} onPointerDown={seekTo} data-testid="ruler">
            {Array.from({ length: markCount }, (_, i) => (firstMark + i) * step).map((time) => (
              <span key={time} className="ruler-mark" style={{ left: time * zoom }}>
                {formatTime(time, step < 1 ? 1 : 0)}
              </span>
            ))}
          </div>
        </div>
        {tracks.map((track) => (
          <TrackRow
            key={track.id}
            track={track}
            sources={sources}
            tempo={tempo}
            audible={isAudible(track, tracks)}
            selectedClipId={track.clips.some((c) => c.id === selectedClipId) ? selectedClipId : null}
            zoom={zoom}
            width={width}
            visibleFrom={visible.from}
            visibleTo={visible.to}
          />
        ))}
        <div className="below-headers" />
        {empty && tracks.length === 1 && <Welcome trackId={tracks[0].id} />}
        <div className="playhead-area">
          {!empty && (
            <BeatGrid tempo={tempo} zoom={zoom} visibleFrom={visible.from} visibleTo={Math.min(visible.to, width)} />
          )}
          <div className="playhead" ref={playhead} data-testid="playhead" />
        </div>
      </div>
    </div>
  )
}
