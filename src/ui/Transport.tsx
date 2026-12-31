import { useRef, useSyncExternalStore } from 'react'
import { engine } from '../audio/engine'
import { projectDuration } from '../state/project'
import { redo, undo, useCanRedo, useCanUndo, useProject } from '../state/store'
import { formatTime } from './format'
import { useFrame } from './useFrame'
import { clampZoom, MAX_ZOOM, MIN_ZOOM } from './zoom'

export function Transport({ zoom, onZoom }: { zoom: number; onZoom: (zoom: number) => void }) {
  const playing = useSyncExternalStore(engine.subscribe, engine.isPlaying)
  const duration = projectDuration(useProject().tracks)
  const canUndo = useCanUndo()
  const canRedo = useCanRedo()
  const clock = useRef<HTMLSpanElement>(null)

  useFrame(() => {
    const text = formatTime(engine.getAudiblePosition())
    if (clock.current && clock.current.textContent !== text) clock.current.textContent = text
  })

  return (
    <header className="transport">
      <h1 className="brand">MashUpDJ</h1>
      <div className="transport-main">
        <button className="button" onClick={() => engine.seek(0)} aria-label="Back to start" title="Back to start">
          ⏮
        </button>
        <button className="button play" onClick={() => engine.toggle()} disabled={duration === 0}>
          {playing ? 'Pause' : 'Play'}
        </button>
        <div className="clock">
          <span ref={clock} data-testid="clock" /> <span className="muted">/ {formatTime(duration)}</span>
        </div>
        <button className="button" onClick={undo} disabled={!canUndo} title="Undo (⌘Z or Ctrl+Z)">
          Undo
        </button>
        <button className="button" onClick={redo} disabled={!canRedo} title="Redo (⇧⌘Z or Ctrl+Y)">
          Redo
        </button>
      </div>
      <label className="zoom">
        Zoom
        <input
          type="range"
          min={Math.log(MIN_ZOOM)}
          max={Math.log(MAX_ZOOM)}
          step={0.01}
          value={Math.log(zoom)}
          onChange={(e) => onZoom(clampZoom(Math.exp(Number(e.target.value))))}
        />
      </label>
    </header>
  )
}
