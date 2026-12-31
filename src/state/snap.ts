import { useSyncExternalStore } from 'react'

// A way of working rather than part of the mashup, so undo leaves it alone.
let snapping = true
const listeners = new Set<() => void>()

export const isSnapping = () => snapping

export function toggleSnapping() {
  snapping = !snapping
  listeners.forEach((listener) => listener())
}

export const useSnapping = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }, isSnapping)
