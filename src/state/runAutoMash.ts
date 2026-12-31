import { findPhrases } from '../audio/analysis'
import type { Phrase } from '../audio/songMap'
import { getOriginal } from '../audio/sources'
import { applyArrangement, arrange, type Arrangement, type Song } from './autoMash'
import { createStore } from './createStore'
import { selectClip } from './selection'
import { commit, getProject } from './store'
import { trackSource } from './tempo'
import type { Project, Source } from './types'

export interface AutoMashStatus {
  working: boolean
  message: string
}

const status = createStore<AutoMashStatus | null>(null)
export const useAutoMashStatus = status.use
export const dismissAutoMash = () => status.set(null)

const tracksWithSongs = (project: Project) => project.tracks.filter((t) => t.clips.length > 0)
export const canAutoMash = (project: Project) => tracksWithSongs(project).length >= 2

// Songs are described once. A corrected tempo makes a new source, and so a new description.
const phrases = new WeakMap<Source, Phrase[]>()

async function describe(source: Source): Promise<Phrase[]> {
  const audio = getOriginal(source.id)
  if (!source.beats || !audio) return []
  const known = phrases.get(source)
  if (known) return known
  const found = await findPhrases(audio, source.beats)
  phrases.set(source, found)
  return found
}

/** What was last arranged, so that pressing the button again gives the next idea. */
let last = { songs: '', index: 0 }

export async function autoMash() {
  if (status.get()?.working) return
  status.set({ working: true, message: 'Listening to your songs…' })
  try {
    const before = getProject()
    const songs: Song[] = []
    for (const track of tracksWithSongs(before)) {
      const source = trackSource(before, track)!
      songs.push({ trackId: track.id, source, phrases: await describe(source) })
    }
    const ideas = arrange(songs)
    const now = getProject()
    const unchanged = songs.every(({ trackId, source }) => {
      const track = now.tracks.find((t) => t.id === trackId)
      return track !== undefined && trackSource(now, track) === source
    })
    if (!unchanged) return status.set({ working: false, message: 'The songs changed meanwhile. Press Auto mashup again.' })
    if (ideas.length === 0) {
      return status.set({
        working: false,
        message: 'These songs couldn’t be matched. It takes two songs with a steady beat and similar tempos.',
      })
    }
    const key = songs.map((s) => `${s.trackId} ${s.source.id}`).join()
    last = { songs: key, index: last.songs === key ? (last.index + 1) % ideas.length : 0 }
    const idea = ideas[last.index]
    selectClip(null)
    commit((p) => applyArrangement(p, idea))
    status.set({ working: false, message: describeIdea(idea, songs, ideas.length) })
  } catch (error) {
    console.error('Auto mashup failed', error)
    status.set({ working: false, message: 'Auto mashup didn’t work this time. Your tracks are unchanged.' })
  }
}

function describeIdea({ base, tracks, tempo }: Arrangement, songs: Song[], ideas: number): string {
  const others = tracks.filter((t) => t.song !== base && t.clips.length > 0).map((t) => t.song.source.name)
  const shifted = tracks
    .filter((t) => t.semitones !== 0 && t.clips.length > 0)
    .map((t) => `${t.song.source.name} moved ${t.semitones > 0 ? 'up' : 'down'} ${Math.abs(t.semitones)} in key`)
  const unused = songs.filter((s) => !tracks.some((t) => t.song === s)).map((s) => s.source.name)
  return [
    `Built around ${base.source.name}, with ${others.join(' and ')}, at ${Number(tempo.toFixed(1))} BPM.`,
    ...shifted.map((text) => `${text}.`),
    ...(unused.length ? [`${unused.join(' and ')} didn’t fit and is muted.`] : []),
    ideas > 1 ? 'Press again for another idea, or undo to go back.' : 'Undo to go back.',
  ].join(' ')
}
