import { useState } from 'react'
import { setFadeIn, setFadeOut } from '../state/clip'
import { addTrack, findClip, projectDuration, updateClip } from '../state/project'
import { deleteSelected, splitAtPlayhead, useSelectedClipId } from '../state/selection'
import { commit, useProject } from '../state/store'

export function EditBar() {
  const project = useProject()
  const clip = findClip(project, useSelectedClipId())

  return (
    <footer className="footer">
      <button className="button" onClick={() => commit(addTrack)}>
        + Add track
      </button>
      <button
        className="button"
        onClick={splitAtPlayhead}
        disabled={projectDuration(project.tracks) === 0}
        title="Cut at the playhead (S)"
      >
        Split
      </button>
      <button className="button" onClick={deleteSelected} disabled={!clip} title="Delete the selected piece (Delete)">
        Delete
      </button>
      {clip ? (
        <div className="fades">
          <SecondsField
            key={`in ${clip.id}`}
            label="Fade in"
            value={clip.fadeIn}
            onChange={(s) => commit((p) => updateClip(p, clip.id, (c) => setFadeIn(c, s)), `fadeIn ${clip.id}`)}
          />
          <SecondsField
            key={`out ${clip.id}`}
            label="Fade out"
            value={clip.fadeOut}
            onChange={(s) => commit((p) => updateClip(p, clip.id, (c) => setFadeOut(c, s)), `fadeOut ${clip.id}`)}
          />
        </div>
      ) : (
        <span className="hint">
          Click a song to select it and place the playhead, then press S to split. Drag its edges to trim, or its top
          corners to fade.
        </span>
      )}
    </footer>
  )
}

interface FieldProps {
  label: string
  value: number
  onChange: (seconds: number) => void
}

function SecondsField({ label, value, onChange }: FieldProps) {
  // What is being typed, which may not be a number yet. Null when not typing.
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <label className="seconds">
      {label}
      <input
        type="number"
        min={0}
        step={0.1}
        value={draft ?? String(Math.round(value * 100) / 100)}
        onChange={(event) => {
          setDraft(event.target.value)
          const seconds = event.target.valueAsNumber
          if (Number.isFinite(seconds)) onChange(seconds)
        }}
        onBlur={() => setDraft(null)}
      />
      s
    </label>
  )
}
