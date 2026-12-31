import { useRef, useState, useSyncExternalStore } from 'react'
import { engine } from '../audio/engine'
import { projectDuration } from '../state/project'
import { toggleSnapping, useSnapping } from '../state/snap'
import { canExport } from '../state/runExport'
import { titleOf, useProjectName, useSaveFailed } from '../state/savedProjects'
import { commit, redo, undo, useCanRedo, useCanUndo, useProject } from '../state/store'
import { MAX_TEMPO, MIN_TEMPO, setTempo } from '../state/tempo'
import { ExportDialog } from './ExportDialog'
import { formatTime } from './format'
import { Icon } from './Icon'
import { NumberField } from './NumberField'
import { ProjectsDialog } from './ProjectsDialog'
import { useFrame } from './useFrame'

export function Transport() {
  const playing = useSyncExternalStore(engine.subscribe, engine.isPlaying)
  const project = useProject()
  const { tracks, tempo } = project
  const name = useProjectName()
  const saveFailed = useSaveFailed()
  const [browsing, setBrowsing] = useState(false)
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
      <h1 className="brand">
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="8" />
          <path d="M9 13v6M14 8v16M19 11v10M24 14v4" />
        </svg>
        <span>MashUpDJ</span>
      </h1>
      <button
        className={saveFailed ? 'button project-button unsaved' : 'button project-button'}
        onClick={() => {
          engine.pause()
          setBrowsing(true)
        }}
        title={saveFailed ? 'The latest changes couldn’t be saved' : 'Name, open, start or delete mashups'}
      >
        <Icon name={saveFailed ? 'warning' : 'folder'} />
        <span>{titleOf(name, project.sources)}</span>
      </button>
      {browsing && <ProjectsDialog onClose={() => setBrowsing(false)} />}
      <div className="transport-main">
        <button className="button square" onClick={() => engine.seek(0)} aria-label="Back to start" title="Back to start">
          <Icon name="start" />
        </button>
        <button
          className="button primary play"
          data-tour="play"
          onClick={() => engine.toggle()}
          disabled={duration === 0}
        >
          <Icon name={playing ? 'pause' : 'play'} />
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
          <Icon name="snap" />
          Snap to beat
        </button>
        <button className="button square" aria-label="Undo" onClick={undo} disabled={!canUndo} title="Undo (⌘Z or Ctrl+Z)">
          <Icon name="undo" />
        </button>
        <button className="button square" aria-label="Redo" onClick={redo} disabled={!canRedo} title="Redo (⇧⌘Z or Ctrl+Y)">
          <Icon name="redo" />
        </button>
        <button
          className="button"
          data-tour="export"
          onClick={() => {
            engine.pause()
            setExporting(true)
          }}
          disabled={!canExport(project)}
          title="Save the mashup as an audio file"
        >
          <Icon name="export" />
          Export
        </button>
        {exporting && <ExportDialog onClose={() => setExporting(false)} />}
      </div>
    </header>
  )
}
