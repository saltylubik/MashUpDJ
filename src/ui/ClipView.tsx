import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { engine } from '../audio/engine'
import { fadeLevel } from '../audio/schedule'
import { clipEnd, moveTo, setFadeIn, setFadeOut, trimEnd, trimStart } from '../state/clip'
import { updateClip } from '../state/project'
import { selectClip } from '../state/selection'
import { isSnapping } from '../state/snap'
import { commit } from '../state/store'
import { snapStart, snapTime } from '../state/tempo'
import type { Clip, Source, Track } from '../state/types'
import { formatTime } from './format'
import { trackColor } from './trackColor'
import { Waveform } from './Waveform'

interface Props {
  clip: Clip
  track: Track
  source: Source
  tempo: number
  selected: boolean
  zoom: number
  visibleFrom: number
  visibleTo: number
}

const snapped = (time: number, tempo: number) => (isSnapping() ? snapTime(time, tempo) : time)

/** What a drag does to a clip, given how many seconds the pointer has moved. */
const drags = {
  move: (clip: Clip, moved: number, { track, source, tempo }: Props) => {
    const next = moveTo(clip, clip.start + moved)
    return isSnapping() ? moveTo(next, snapStart(next, track, source, tempo)) : next
  },
  trimStart: (clip: Clip, moved: number, { tempo }: Props) => trimStart(clip, snapped(clip.start + moved, tempo)),
  trimEnd: (clip: Clip, moved: number, { track, source, tempo }: Props) =>
    trimEnd(clip, snapped(clipEnd(clip) + moved, tempo), source.duration / track.speed),
  fadeIn: (clip: Clip, moved: number) => setFadeIn(clip, clip.fadeIn + moved),
  fadeOut: (clip: Clip, moved: number) => setFadeOut(clip, clip.fadeOut - moved),
}
type DragKind = keyof typeof drags

/** Pointer movement below this many pixels is a click, not a drag. */
const CLICK_DISTANCE = 3
/** Below this width there is no room for the fade handles. */
const MIN_WIDTH_FOR_FADES = 50

export function ClipView(props: Props) {
  const { clip: saved, track, source, tempo, selected, zoom, visibleFrom, visibleTo } = props
  // While dragging, the changed clip lives only here. The project, and so the audio, changes
  // once on release, which also makes a whole drag a single undo step.
  const [draft, setDraft] = useState<Clip | null>(null)
  const drag = useRef<{ kind: DragKind; pointerX: number; moving: boolean } | null>(null)
  const clip = draft ?? saved
  const left = clip.start * zoom
  const width = clip.duration * zoom

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    const handle = (event.target as HTMLElement).closest<HTMLElement>('[data-drag]')
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { kind: (handle?.dataset.drag as DragKind) ?? 'move', pointerX: event.clientX, moving: false }
    selectClip(saved.id)
  }

  const dragged = (event: PointerEvent) => {
    const { kind, pointerX } = drag.current!
    return drags[kind](saved, (event.clientX - pointerX) / zoom, props)
  }

  const onPointerMove = (event: PointerEvent) => {
    if (!drag.current) return
    if (Math.abs(event.clientX - drag.current.pointerX) >= CLICK_DISTANCE) drag.current.moving = true
    if (drag.current.moving) setDraft(dragged(event))
  }

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    if (drag.current.moving) {
      const result = dragged(event)
      commit((p) => updateClip(p, saved.id, () => result))
    } else if (drag.current.kind === 'move') {
      const time = saved.start + (event.clientX - event.currentTarget.getBoundingClientRect().left) / zoom
      engine.seek(snapped(time, tempo))
    }
    drag.current = null
    setDraft(null)
  }

  const onPointerCancel = () => {
    drag.current = null
    setDraft(null)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
    if (!direction || event.metaKey || event.ctrlKey || event.altKey) return
    event.preventDefault()
    const step = direction * (event.shiftKey ? 1 : 0.01)
    commit((p) => updateClip(p, saved.id, (c) => moveTo(c, c.start + step)), `nudge ${saved.id}`)
  }

  return (
    <div
      data-tour="clip"
      className={`clip ${selected ? 'selected' : ''} ${draft ? 'dragging' : ''}`}
      style={{ transform: `translateX(${left}px)`, width }}
      tabIndex={0}
      role="group"
      aria-label={`${source.name}, starts at ${formatTime(clip.start, 2)}`}
      onFocus={() => selectClip(saved.id)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onKeyDown={onKeyDown}
    >
      <Waveform
        peaks={source.peaks}
        songWidth={(source.duration / track.speed) * zoom}
        skipped={clip.offset * zoom}
        zoom={zoom}
        speed={track.speed}
        color={trackColor(track.name)}
        visibleFrom={Math.max(0, visibleFrom - left)}
        visibleTo={Math.min(width, visibleTo - left)}
      />
      <FadeShade clip={clip} from={0} length={clip.fadeIn} zoom={zoom} />
      <FadeShade clip={clip} from={clip.duration - clip.fadeOut} length={clip.fadeOut} zoom={zoom} />
      <div className="clip-label">
        {source.name} <span className="muted">starts {formatTime(clip.start, 2)}{clip.bassCut && ', bass cut'}</span>
      </div>
      <div className="trim" data-drag="trimStart" title="Drag to trim the start" />
      <div className="trim end" data-drag="trimEnd" title="Drag to trim the end" />
      {width >= MIN_WIDTH_FOR_FADES && (
        <>
          <div
            className="fade-handle"
            data-drag="fadeIn"
            title={`Fade in: ${clip.fadeIn.toFixed(1)} s`}
            style={{ left: Math.max(10, Math.min(width - 24, clip.fadeIn * zoom)) }}
          />
          <div
            className="fade-handle"
            data-drag="fadeOut"
            title={`Fade out: ${clip.fadeOut.toFixed(1)} s`}
            style={{ left: Math.min(width - 10, Math.max(24, width - clip.fadeOut * zoom)) }}
          />
        </>
      )}
    </div>
  )
}

/** Darkens the part of a clip that a fade silences, following the same curve that is heard. */
function FadeShade({ clip, from, length, zoom }: { clip: Clip; from: number; length: number; zoom: number }) {
  if (length <= 0) return null
  const points = Array.from({ length: 25 }, (_, i) => `${i / 24},${1 - fadeLevel(clip, from + (length * i) / 24)}`)
  return (
    <svg className="fade" viewBox="0 0 1 1" preserveAspectRatio="none" style={{ left: from * zoom, width: length * zoom }}>
      <polygon points={`0,0 ${points.join(' ')} 1,0`} />
      <polyline points={points.join(' ')} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
