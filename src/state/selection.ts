import { engine } from '../audio/engine'
import { createStore } from './createStore'
import { deleteClip, findClip, splitAt } from './project'
import { isSnapping } from './snap'
import { commit, getProject } from './store'
import { snapTime } from './tempo'

const selected = createStore<string | null>(null)

export const selectClip = selected.set
export const useSelectedClipId = selected.use

export function splitAtPlayhead() {
  const time = engine.getAudiblePosition()
  commit((p) => {
    const onBeat = isSnapping() ? splitAt(p, snapTime(time, p.tempo), selected.get()) : p
    // The nearest beat can fall outside a short piece. Then cut exactly at the playhead.
    return onBeat === p ? splitAt(p, time, selected.get()) : onBeat
  })
}

export function deleteSelected() {
  const clip = findClip(getProject(), selected.get())
  if (!clip) return
  commit((p) => deleteClip(p, clip.id))
  selectClip(null)
}
