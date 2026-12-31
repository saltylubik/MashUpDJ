import { encode, type FormatId } from '../audio/encode'
import { audibleTracks, renderMix } from '../audio/mixdown'
import { createStore } from './createStore'
import { getProjectName } from './savedProjects'
import { getProject } from './store'
import type { Project } from './types'

export type ExportStatus =
  | { step: 'mixing' }
  | { step: 'saving'; progress: number }
  | { step: 'done'; fileName: string; bytes: number }
  | { step: 'failed' }

const status = createStore<ExportStatus | null>(null)
export const useExportStatus = status.use

let current: AbortController | null = null

export const canExport = (project: Project) => audibleTracks(project.tracks).length > 0

/** A file name from the project's title or else the songs that are heard, without characters that disks refuse. */
export function mashupName({ tracks, sources }: Project, title: string | null = null): string {
  const songs = new Set(audibleTracks(tracks).flatMap((t) => t.clips.map((c) => sources[c.sourceId].name)))
  const name = (title ?? [...songs].join(' + ')).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
  const short = name.length > 100 ? `${name.slice(0, 100).trim()}…` : name
  return title ? short : `${short} (mashup)`
}

export function cancelExport() {
  current?.abort()
  current = null
  status.set(null)
}

export async function exportMashup(format: FormatId) {
  cancelExport()
  const controller = new AbortController()
  current = controller
  const { signal } = controller
  const report = (next: ExportStatus) => {
    if (!signal.aborted) status.set(next)
  }
  report({ step: 'mixing' })
  try {
    const name = mashupName(getProject(), getProjectName())
    const mix = await renderMix(signal)
    report({ step: 'saving', progress: 0 })
    const file = await encode(mix, format, name, signal, (progress) => report({ step: 'saving', progress }))
    const fileName = `${name}.${format}`
    download(file, fileName)
    report({ step: 'done', fileName, bytes: file.size })
  } catch (error) {
    if (signal.aborted) return
    console.error('Export failed', error)
    report({ step: 'failed' })
  }
}

function download(file: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = name
  link.click()
  // The browser needs the address until it has taken the file over.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
