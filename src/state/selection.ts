import { useSyncExternalStore } from 'react'
import { engine } from '../audio/engine'
import { deleteClip, splitAt } from './project'
import { isSnapping } from './snap'
import { commit, getProject } from './store'
import { snapTime } from './tempo'

let selectedClipId: string | null = null
const listeners = new Set<() => void>()

export function selectClip(id: string | null) {
  if (id === selectedClipId) return
  selectedClipId = id
  listeners.forEach((listener) => listener())
}

export const useSelectedClipId = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => selectedClipId,
  )

export function splitAtPlayhead() {
  const time = engine.getAudiblePosition()
  commit((p) => {
    const onBeat = isSnapping() ? splitAt(p, snapTime(time, p.tempo), selectedClipId) : p
    // The nearest beat can fall outside a short piece. Then cut exactly at the playhead.
    return onBeat === p ? splitAt(p, time, selectedClipId) : onBeat
  })
}

export function deleteSelected() {
  const id = selectedClipId
  if (id === null || !getProject().tracks.some((t) => t.clips.some((c) => c.id === id))) return
  commit((p) => deleteClip(p, id))
  selectClip(null)
}
