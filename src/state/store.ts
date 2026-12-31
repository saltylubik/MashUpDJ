import { useSyncExternalStore } from 'react'
import { emptyProject } from './project'
import type { Project } from './types'

const MAX_UNDO_STEPS = 200
/** Removed songs that undo may keep in memory. Beyond this, the oldest steps are forgotten. */
const MAX_REMOVED_SONGS = 4
/** Changes to the same control closer together than this become one undo step. */
const MERGE_WINDOW = 800

let project = emptyProject()
let past: Project[] = []
let future: Project[] = []
let lastMerge = { key: '', time: 0 }
const listeners = new Set<() => void>()

export const getProject = () => project

function show(next: Project) {
  project = next
  listeners.forEach((listener) => listener())
}

/**
 * Changes the project and records an undo step. Give a `mergeKey` for controls that change
 * many times in a row, such as a slider, so that one drag is undone in one go.
 */
export function commit(change: (current: Project) => Project, mergeKey = '') {
  const next = change(project)
  if (next === project) return
  const now = performance.now()
  const merge = mergeKey !== '' && mergeKey === lastMerge.key && now - lastMerge.time < MERGE_WINDOW
  lastMerge = { key: mergeKey, time: now }
  if (!merge) past.push(project)
  future = []
  while (past.length > MAX_UNDO_STEPS || removedSongs(next) > MAX_REMOVED_SONGS) past.shift()
  show(next)
}

export function undo() {
  const previous = past.pop()
  if (!previous) return
  future.push(project)
  lastMerge.key = ''
  show(previous)
}

export function redo() {
  const next = future.pop()
  if (!next) return
  past.push(project)
  lastMerge.key = ''
  show(next)
}

/** Shows another project, with an undo history of its own. */
export function openProject(next: Project) {
  past = []
  future = []
  lastMerge.key = ''
  show(next)
}

/** Every song the project uses, or could use again after an undo or redo. */
export function reachableSources(current = project): Set<string> {
  return new Set([current, ...past, ...future].flatMap((p) => Object.keys(p.sources)))
}

const removedSongs = (current: Project) => reachableSources(current).size - Object.keys(current.sources).length

export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useProject = () => useSyncExternalStore(subscribe, getProject)
export const useCanUndo = () => useSyncExternalStore(subscribe, () => past.length > 0)
export const useCanRedo = () => useSyncExternalStore(subscribe, () => future.length > 0)
