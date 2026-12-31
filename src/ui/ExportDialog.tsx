import { useEffect, useRef, useState } from 'react'
import { availableFormats, FORMATS, type FormatId } from '../audio/encode'
import { cancelExport, exportMashup, useExportStatus, type ExportStatus } from '../state/runExport'

const ALWAYS: FormatId[] = ['mp3', 'wav', 'flac']

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [format, setFormat] = useState<FormatId>('mp3')
  const [available, setAvailable] = useState(ALWAYS)
  const status = useExportStatus()
  const working = status?.step === 'mixing' || status?.step === 'saving'

  useEffect(() => {
    dialog.current!.showModal()
    availableFormats().then(setAvailable, (error) => console.error('Could not check formats', error))
    return cancelExport
  }, [])

  return (
    <dialog
      ref={dialog}
      className="dialog"
      aria-labelledby="export-title"
      onClose={onClose}
      // Space, S and Delete would otherwise still work on the timeline behind.
      onKeyDown={(e) => e.stopPropagation()}
    >
      <h2 id="export-title">Export mashup</h2>
      <fieldset className="formats" disabled={working}>
        <legend className="muted">Saves what you hear, as one file. Muted tracks are left out.</legend>
        {FORMATS.filter(({ id }) => available.includes(id)).map(({ id, name, about }) => (
          <label key={id} className="format">
            <input type="radio" name="format" checked={format === id} onChange={() => setFormat(id)} />
            <strong>{name}</strong>
            <span className="muted">{about}</span>
          </label>
        ))}
      </fieldset>
      <div className="export-status" role="status">
        {status && describe(status)}
        {working && <progress value={status.step === 'saving' ? status.progress : undefined} aria-label="Export progress" />}
      </div>
      <div className="dialog-actions">
        <button className="button" onClick={() => (working ? cancelExport() : dialog.current!.close())}>
          {working ? 'Cancel' : 'Close'}
        </button>
        <button className="button primary" disabled={working} onClick={() => void exportMashup(format)}>
          Export
        </button>
      </div>
    </dialog>
  )
}

function describe(status: ExportStatus): string {
  switch (status.step) {
    case 'mixing':
      return 'Mixing your tracks…'
    case 'saving':
      return 'Writing the file…'
    case 'done':
      return `Saved ${status.fileName} (${(status.bytes / 1e6).toFixed(1)} MB). Look in your downloads.`
    case 'failed':
      return 'The export didn’t work. Your mashup is unchanged. Try again, or try another format.'
  }
}
