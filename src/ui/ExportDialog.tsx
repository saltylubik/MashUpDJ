import { useEffect, useState } from 'react'
import { availableFormats, FORMATS, type FormatId } from '../audio/encode'
import { cancelExport, exportMashup, useExportStatus, type ExportStatus } from '../state/runExport'
import { closeDialog, Dialog } from './Dialog'

const ALWAYS: FormatId[] = ['mp3', 'wav', 'flac']

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const [format, setFormat] = useState<FormatId>('mp3')
  const [available, setAvailable] = useState(ALWAYS)
  const status = useExportStatus()
  const working = status?.step === 'mixing' || status?.step === 'saving'

  useEffect(() => {
    availableFormats().then(setAvailable, (error) => console.error('Could not check formats', error))
    return cancelExport
  }, [])

  return (
    <Dialog title="Export mashup" onClose={onClose}>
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
      <div className="dialog-status" role="status">
        {status && describe(status)}
        {working && <progress value={status.step === 'saving' ? status.progress : undefined} aria-label="Export progress" />}
      </div>
      <div className="dialog-actions">
        <button className="button" onClick={working ? cancelExport : closeDialog}>
          {working ? 'Cancel' : 'Close'}
        </button>
        <button className="button primary" disabled={working} onClick={() => void exportMashup(format)}>
          Export
        </button>
      </div>
    </Dialog>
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
