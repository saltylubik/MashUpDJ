import { useEffect, useRef, useState } from 'react'
import type { SavedProject } from '../state/database'
import { projectDuration } from '../state/project'
import {
  currentId, open, refreshList, remove, rename, save, startNew, titleOf, useProjectName, useSavedProjects,
  useSaveFailed,
} from '../state/savedProjects'
import { useProject } from '../state/store'
import { closeDialog, Dialog } from './Dialog'
import { formatTime } from './format'
import { Icon } from './Icon'

export function ProjectsDialog({ onClose }: { onClose: () => void }) {
  const { sources } = useProject()
  const name = useProjectName()
  const projects = useSavedProjects()
  const saveFailed = useSaveFailed()
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const list = useRef<HTMLUListElement>(null)

  useEffect(() => {
    void save().then(refreshList)
  }, [])

  const run = async (label: string, work: () => Promise<string | null>, closeAfter: boolean) => {
    setBusy(label)
    setMessage(null)
    const problem = await work()
    setBusy('')
    setMessage(problem)
    if (!problem && closeAfter) list.current?.closest('dialog')?.close()
  }

  return (
    <Dialog title="Your mashups" onClose={onClose}>
      <p className="muted dialog-intro">
        Saved as you work, in this browser on this computer. Clearing the browser’s data deletes them.
      </p>
      <label className="project-name">
        <span className="muted">Name of the open mashup</span>
        <input
          type="text"
          maxLength={100}
          placeholder={titleOf(null, sources)}
          value={name ?? ''}
          disabled={busy !== ''}
          onChange={(event) => rename(event.target.value)}
          onBlur={() => void save().then(refreshList)}
        />
      </label>
      <ul className="projects" ref={list}>
        {projects.map((project) => (
          <li key={project.id} className="project" aria-current={project.id === currentId() || undefined}>
            <div className="project-text">
              <strong>{titleOf(project.name, project.sources)}</strong>
              <span className="muted small">{describe(project)}</span>
            </div>
            {deleting === project.id ? (
              <>
                <button
                  className="button danger"
                  disabled={busy !== ''}
                  onClick={() => {
                    setDeleting(null)
                    void run('Deleting…', () => remove(project.id), false)
                  }}
                >
                  Delete for good
                </button>
                <button className="button" onClick={() => setDeleting(null)}>
                  Keep
                </button>
              </>
            ) : (
              <>
                {project.id === currentId() ? (
                  <span className="muted small">Open now</span>
                ) : (
                  <button
                    className="button"
                    disabled={busy !== ''}
                    onClick={() => void run('Opening…', () => open(project.id), true)}
                  >
                    Open
                  </button>
                )}
                <button
                  className="icon-button"
                  disabled={busy !== ''}
                  onClick={() => setDeleting(project.id)}
                  aria-label={`Delete ${titleOf(project.name, project.sources)}`}
                >
                  <Icon name="trash" />
                </button>
              </>
            )}
          </li>
        ))}
        {projects.length === 0 && <li className="muted">A mashup is saved here once it has a song.</li>}
      </ul>
      <div className="dialog-status" role="status">
        {busy || message || (saveFailed && 'The latest changes couldn’t be saved. Your browser may be out of space.')}
      </div>
      <div className="dialog-actions">
        <a className="muted small" href="./licenses/index.html" target="_blank">
          Credits and licences
        </a>
        <button className="button" onClick={closeDialog}>
          Close
        </button>
        <button
          className="button primary"
          disabled={busy !== '' || Object.keys(sources).length === 0}
          onClick={() => void run('Starting…', startNew, true)}
        >
          <Icon name="plus" />
          New mashup
        </button>
      </div>
    </Dialog>
  )
}

const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function describe({ sources, tracks, savedAt }: SavedProject): string {
  const songs = Object.keys(sources).length
  return `${songs} ${songs === 1 ? 'song' : 'songs'}, ${formatTime(projectDuration(tracks), 0)}, ${dates.format(savedAt)}`
}
