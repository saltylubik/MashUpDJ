import { useRef, useState } from 'react'
import { loadFiles } from '../state/loadFile'
import { FileInput } from './FileInput'
import { Icon } from './Icon'

/** Shown until the first song is loaded. */
export function Welcome({ trackId }: { trackId: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [dropping, setDropping] = useState(false)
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
        <h2>Start with two songs</h2>
        <p className="muted">Drop them here together, and each gets its own track.</p>
        <button className="button primary" onClick={() => input.current?.click()}>
          Choose songs
        </button>
        <p className="muted small">Then press Auto mashup, or arrange them yourself. Songs stay on your computer.</p>
        <FileInput ref={input} label="Songs" onFiles={load} />
      </div>
    </div>
  )
}
