import { useSyncExternalStore } from 'react'
import { engine } from '../audio/engine'
import { deleteClip, splitAt } from './project'
import { commit, getProject } from './store'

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
  commit((p) => splitAt(p, engine.getAudiblePosition(), selectedClipId))
}

export function deleteSelected() {
  const id = selectedClipId
  if (id === null || !getProject().tracks.some((t) => t.clips.some((c) => c.id === id))) return
  commit((p) => deleteClip(p, id))
  selectClip(null)
}
