import { useRef, useState } from 'react'
import { openDemo, useDemoStatus } from '../state/demo'
import { loadFiles } from '../state/loadFile'
import { useStartProblem } from '../state/savedProjects'
import { FileInput } from './FileInput'
import { Icon } from './Icon'

/** Shown until the first song is loaded. */
export function Welcome({ trackId }: { trackId: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [dropping, setDropping] = useState(false)
  const startProblem = useStartProblem()
  const demo = useDemoStatus()
  const problem = demo?.error ?? startProblem
  const opening = demo?.progress !== undefined
  const load = (files: File[]) => loadFiles(trackId, files)

  return (
    <div
      className={dropping ? 'welcome dropping' : 'welcome'}
      onDragOver={(event) => {
        event.preventDefault()
        setDropping(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        setDropping(false)
        load([...event.dataTransfer.files])
      }}
    >
      <div className="welcome-card">
        <span className="welcome-icon">
          <Icon name="music" />
        </span>
        {problem && <p role="alert">{problem}</p>}
        <h2>Start with two songs</h2>
        <p className="muted">Drop them here together, and each gets its own track.</p>
        <div className="welcome-actions">
          <button className="button primary" onClick={() => input.current?.click()}>
            Choose songs
          </button>
          <button
            className="button"
            onClick={() => void openDemo()}
            disabled={opening}
            title="Opens a ready-made mashup with a short tour. Downloads 10 MB."
          >
            <Icon name="play" />
            {opening ? `Opening the demo… ${Math.round(demo.progress! * 100)}%` : 'Try the demo'}
          </button>
        </div>
        <p className="muted small">Then press Auto mashup, or arrange them yourself. Songs stay on your computer.</p>
        <p className="muted small">
          <a href="./licenses/index.html">Credits and licences</a>
        </p>
        <FileInput ref={input} label="Songs" onFiles={load} />
      </div>
    </div>
  )
}
