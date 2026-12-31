import { useSyncExternalStore } from 'react'
import { decodeSource, freeAudioExcept } from '../audio/sources'
import { addTrack, placeSource } from './project'
import { isSnapping } from './snap'
import { commit, getProject, reachableSources, subscribe } from './store'

// Once no undo step can bring a song back, let go of its decoded audio.
subscribe(() => freeAudioExcept(reachableSources()))

/** What a track's file is up to. Kept apart from the project, so undo doesn't replay it. */
export interface LoadStatus {
  working?: string
  error?: string
}

let statuses: Record<string, LoadStatus> = {}
const listeners = new Set<() => void>()

export function setLoadStatus(trackId: string, status: LoadStatus | null) {
  const { [trackId]: _, ...others } = statuses
  statuses = status ? { ...others, [trackId]: status } : others
  listeners.forEach((listener) => listener())
}

export function useLoadStatus(trackId: string): LoadStatus | undefined {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => statuses[trackId],
  )
}

// Files decode one at a time. Decoding is memory-hungry, and doing several full songs at
// once could exhaust a browser tab.
let queue: Promise<void> = Promise.resolve()

const latestLoad = new Map<string, symbol>()

function loadOntoTrack(trackId: string, file: File) {
  const token = Symbol()
  latestLoad.set(trackId, token)
  setLoadStatus(trackId, { working: `Loading ${file.name}…` })

  const replaced = () => latestLoad.get(trackId) !== token
  const trackGone = () => !getProject().tracks.some((t) => t.id === trackId)

  queue = queue.then(async () => {
    if (replaced()) return
    if (trackGone()) return setLoadStatus(trackId, null)
    try {
      const { source, keepAudio } = await decodeSource(file)
      if (replaced()) return
      if (!trackGone()) {
        keepAudio()
        commit((p) => placeSource(p, trackId, source, isSnapping()))
      }
      setLoadStatus(trackId, null)
    } catch (error) {
      console.error(`Could not load ${file.name}`, error)
      if (replaced()) return
      setLoadStatus(trackId, {
        error: `Your browser couldn't read “${file.name}”. Try an MP3, WAV, M4A or FLAC file.`,
      })
    }
  })
}

/** The first file goes on the given track; each further file gets a new track. Resolves when all are done. */
export function loadFiles(trackId: string, files: File[]): Promise<void> {
  files.forEach((file, index) => {
    if (index === 0) return loadOntoTrack(trackId, file)
    commit(addTrack)
    loadOntoTrack(getProject().tracks.at(-1)!.id, file)
  })
  return queue
}
