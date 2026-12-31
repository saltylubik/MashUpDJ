import { useRef, useState, useSyncExternalStore } from 'react'
import { engine } from '../audio/engine'
import { projectDuration } from '../state/project'
import { toggleSnapping, useSnapping } from '../state/snap'
import { canExport } from '../state/runExport'
import { commit, redo, undo, useCanRedo, useCanUndo, useProject } from '../state/store'
import { MAX_TEMPO, MIN_TEMPO, setTempo } from '../state/tempo'
import { ExportDialog } from './ExportDialog'
import { formatTime } from './format'
import { NumberField } from './NumberField'
import { useFrame } from './useFrame'
import { clampZoom, MAX_ZOOM, MIN_ZOOM } from './zoom'

export function Transport({ zoom, onZoom }: { zoom: number; onZoom: (zoom: number) => void }) {
  const playing = useSyncExternalStore(engine.subscribe, engine.isPlaying)
  const project = useProject()
  const { tracks, tempo } = project
  const [exporting, setExporting] = useState(false)
  const duration = projectDuration(tracks)
  const snapping = useSnapping()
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
        <div className="field" title="Tempo of the mashup. Songs that are in time follow it.">
          <NumberField
            label="Mashup tempo, BPM"
            value={tempo}
            decimals={2}
            min={MIN_TEMPO}
            max={MAX_TEMPO}
            step={1}
            onChange={(bpm) => commit((p) => setTempo(p, bpm))}
          />
          BPM
        </div>
        <button
          className="button"
          aria-pressed={snapping}
          onClick={toggleSnapping}
          title="Line up songs, cuts and trims with the beat"
        >
          Snap to beat
        </button>
        <button className="button" onClick={undo} disabled={!canUndo} title="Undo (⌘Z or Ctrl+Z)">
          Undo
        </button>
        <button className="button" onClick={redo} disabled={!canRedo} title="Redo (⇧⌘Z or Ctrl+Y)">
          Redo
        </button>
        <button
          className="button"
          onClick={() => {
            engine.pause()
            setExporting(true)
          }}
          disabled={!canExport(project)}
          title="Save the mashup as an audio file"
        >
          Export
        </button>
        {exporting && <ExportDialog onClose={() => setExporting(false)} />}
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
