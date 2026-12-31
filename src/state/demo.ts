import { onAudioReady, stretchStatus } from '../audio/stretch'
import { createStore } from './createStore'
import { loadFiles } from './loadFile'
import { projectDuration } from './project'
import { autoMash } from './runAutoMash'
import { currentId, rename } from './savedProjects'
import { getProject } from './store'

/** Kept in public/demo. Credits are in public/licenses/index.html. */
const SONGS = [
  { name: 'Ashes and Dreams', file: 'ashes-and-dreams.mp3' },
  { name: 'Raving Energy', file: 'raving-energy.mp3' },
]

export interface DemoStatus {
  /** From 0 to 1 while downloading, then 1 while opening. */
  progress?: number
  error?: string
}

const status = createStore<DemoStatus | null>(null)
export const useDemoStatus = status.use

/** The mashup the tour is explaining, and which step it is at. */
export interface Tour {
  projectId: string
  step: number
}

const tour = createStore<Tour | null>(null)
export const useTour = tour.use
export const endTour = () => tour.set(null)
export const goToStep = (step: number) => tour.set({ ...tour.get()!, step })

/** The songs are only downloaded here, so nobody else waits for them. */
async function download(onProgress: (progress: number) => void): Promise<File[]> {
  const received = SONGS.map(() => 0)
  const sizes = SONGS.map(() => NaN)
  return Promise.all(
    SONGS.map(async ({ name, file }, index) => {
      const response = await fetch(`${import.meta.env.BASE_URL}demo/${file}`)
      if (!response.ok || !response.body) throw new Error(`${file}: ${response.status}`)
      sizes[index] = Number(response.headers.get('content-length')) || NaN
      const chunks: Uint8Array<ArrayBuffer>[] = []
      const reader = response.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
        received[index] += value.length
        const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
        // Unknown until both sizes are.
        onProgress(Math.min(1, sum(received) / sum(sizes)) || 0)
      }
      return new File(chunks, `${name}.mp3`, { type: 'audio/mpeg' })
    }),
  )
}

/** Resolves once every track can be heard at its new tempo and key. */
function audioReady(): Promise<void> {
  return new Promise((resolve) => {
    const check = () => {
      if (getProject().tracks.some((t) => stretchStatus(t) === 'working')) return
      stop()
      resolve()
    }
    const stop = onAudioReady(check)
    check()
  })
}

/** Opens a ready-made mashup in the empty project, then starts the tour. */
export async function openDemo() {
  if (status.get()?.progress !== undefined) return
  status.set({ progress: 0 })
  const projectId = currentId()
  const stillOpen = () => currentId() === projectId
  try {
    const files = await download((progress) => status.set({ progress }))
    status.set({ progress: 1 })
    // Someone may have loaded their own song or opened another mashup in the meantime.
    const { tracks } = getProject()
    if (!stillOpen() || tracks.length === 0 || projectDuration(tracks) > 0) return status.set(null)
    rename('Demo mashup')
    await loadFiles(tracks[0].id, files)
    if (stillOpen()) await autoMash()
    if (stillOpen()) await audioReady()
    if (stillOpen()) tour.set({ projectId, step: 0 })
    status.set(null)
  } catch (error) {
    console.error('Could not open the demo', error)
    status.set({ error: 'The demo couldn’t be downloaded. Check your connection and try again.' })
  }
}
