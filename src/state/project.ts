import { splitClip } from './clip'
import { snapStart } from './tempo'
import type { Clip, Project, Source, Track } from './types'

// Pure functions: each takes a project and returns a new one. That keeps them easy to
// test, and undo only has to keep earlier projects (see store.ts).

const newId = () => crypto.randomUUID()

function newTrack(number: number): Track {
  return { id: newId(), name: `Track ${number}`, volume: 1, muted: false, soloed: false, speed: 1, semitones: 0, clips: [] }
}

function nextTrackNumber(tracks: Track[]): number {
  return Math.max(0, ...tracks.map((t) => Number(/^Track (\d+)$/.exec(t.name)?.[1] ?? 0))) + 1
}

export function emptyProject(): Project {
  return { tracks: [newTrack(1)], sources: {}, tempo: 120 }
}

export function addTrack(project: Project): Project {
  return { ...project, tracks: [...project.tracks, newTrack(nextTrackNumber(project.tracks))] }
}

export function updateTrack(project: Project, id: string, change: Partial<Omit<Track, 'id'>>): Project {
  return { ...project, tracks: project.tracks.map((t) => (t.id === id ? { ...t, ...change } : t)) }
}

/** Drops songs that no clip uses any more, so their memory can be freed. */
function dropUnusedSources(project: Project): Project {
  const used = new Set(project.tracks.flatMap((t) => t.clips.map((c) => c.sourceId)))
  const kept = Object.entries(project.sources).filter(([id]) => used.has(id))
  if (kept.length === Object.keys(project.sources).length) return project
  return { ...project, sources: Object.fromEntries(kept) }
}

/** Removing the last track leaves a fresh empty one, so there is always a line to load onto. */
export function removeTrack(project: Project, id: string): Project {
  const tracks = project.tracks.filter((t) => t.id !== id)
  return dropUnusedSources({ ...project, tracks: tracks.length ? tracks : [newTrack(1)] })
}

/**
 * Puts a whole song on a track, replacing what was there but keeping its position. The
 * first song with a beat sets the project's tempo. With `snap`, the song's beats are put
 * on the grid.
 */
export function placeSource(project: Project, trackId: string, source: Source, snap = false): Project {
  const track = project.tracks.find((t) => t.id === trackId)
  if (!track) return project
  const clip: Clip = {
    id: newId(),
    sourceId: source.id,
    start: track.clips.length ? Math.min(...track.clips.map((c) => c.start)) : 0,
    offset: 0,
    duration: source.duration,
    fadeIn: 0,
    fadeOut: 0,
    bassCut: false,
  }
  const placed = { ...track, speed: 1, semitones: 0, clips: [clip] }
  const next = dropUnusedSources({
    ...project,
    sources: { ...project.sources, [source.id]: source },
    tracks: project.tracks.map((t) => (t === track ? placed : t)),
  })
  const firstBeat = source.beats && !Object.values(next.sources).some((s) => s !== source && s.beats)
  if (firstBeat) next.tempo = source.beats!.bpm
  if (snap) clip.start = snapStart(clip, placed, source, next.tempo)
  return next
}

/** Replaces each clip with whatever `change` returns: itself, a new version, or several clips. */
function changeClips(project: Project, change: (clip: Clip) => Clip | Clip[]): Project {
  let changed = false
  const tracks = project.tracks.map((track) => {
    const clips = track.clips.flatMap(change)
    if (clips.length === track.clips.length && clips.every((c, i) => c === track.clips[i])) return track
    changed = true
    return { ...track, clips }
  })
  return changed ? { ...project, tracks } : project
}

export function updateClip(project: Project, clipId: string, change: (clip: Clip) => Clip): Project {
  return changeClips(project, (clip) => (clip.id === clipId ? change(clip) : clip))
}

export function deleteClip(project: Project, clipId: string): Project {
  return dropUnusedSources(changeClips(project, (clip) => (clip.id === clipId ? [] : clip)))
}

/**
 * Cuts at `time`. If the selected clip is there, only that one is cut. Otherwise every
 * clip under that moment is, across all tracks.
 */
export function splitAt(project: Project, time: number, selectedId: string | null): Project {
  const selected = findClip(project, selectedId)
  const onlySelected = selected !== undefined && splitClip(selected, time) !== null
  return changeClips(project, (clip) =>
    onlySelected && clip.id !== selectedId ? clip : (splitClip(clip, time, newId()) ?? clip),
  )
}

export function findClip(project: Project, clipId: string | null): Clip | undefined {
  return project.tracks.flatMap((t) => t.clips).find((c) => c.id === clipId)
}

export function isAudible(track: Track, tracks: Track[]): boolean {
  return !track.muted && (track.soloed || !tracks.some((t) => t.soloed))
}

export function projectDuration(tracks: Track[]): number {
  return Math.max(0, ...tracks.flatMap((t) => t.clips.map((c) => c.start + c.duration)))
}
