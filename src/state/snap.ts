import { createStore } from './createStore'

// A way of working rather than part of the mashup, so undo leaves it alone.
const snapping = createStore(true)

export const isSnapping = snapping.get
export const useSnapping = snapping.use
export const toggleSnapping = () => snapping.set(!snapping.get())
