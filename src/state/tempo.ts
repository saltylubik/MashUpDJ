import type { Clip, Project, Source, Track } from './types'

// Tempo works with one steady grid for the whole project, starting at 0:00. Songs are
// matched to it by playing them faster or slower, and lined up by moving them.

export const MIN_SPEED = 0.5
export const MAX_SPEED = 2
export const MIN_TEMPO = 40
export const MAX_TEMPO = 240

const allowedSpeed = (speed: number) => speed >= MIN_SPEED && speed <= MAX_SPEED

export const snapTime = (time: number, tempo: number) => (Math.round((time * tempo) / 60) * 60) / tempo

/** The song on a track. Every clip of a track comes from the same one. */
export function trackSource(project: Pick<Project, 'sources'>, track: Track): Source | undefined {
  return track.clips.length ? project.sources[track.clips[0].sourceId] : undefined
}

/** Whether a song's beats land on the grid's, also counting double and half time. */
export function inTempo(track: Track, source: Source | undefined, tempo: number): boolean {
  if (!source?.beats) return false
  const octaves = Math.log2((source.beats.bpm * track.speed) / tempo)
  return Math.abs(octaves) < 1.001 && Math.abs(octaves - Math.round(octaves)) < 0.0002
}

/** The speed that fits a song to the tempo with the least change, or null if none can. */
export function matchingSpeed(source: Source, tempo: number): number | null {
  if (!source.beats) return null
  const speed = tempo / source.beats.bpm
  const [best] = [speed, speed / 2, speed * 2].sort((a, b) => Math.abs(Math.log2(a)) - Math.abs(Math.log2(b)))
  return allowedSpeed(best) ? best : null
}

/** Where to put a clip so its beats land on the grid, as near to `clip.start` as possible. */
export function snapStart(clip: Clip, track: Track, source: Source, tempo: number): number {
  let intoClip = 0
  if (source.beats) {
    const songBeat = 60 / (source.beats.bpm * track.speed)
    const phase = (source.beats.firstBeat / track.speed - clip.offset) / songBeat
    intoClip = (phase - Math.floor(phase + 1e-6)) * songBeat
  }
  const start = snapTime(clip.start + intoClip, tempo) - intoClip
  return start < -1e-9 ? start + 60 / tempo : Math.max(0, start)
}

const firstClip = (track: Track) => track.clips.reduce((a, b) => (b.start < a.start ? b : a))

/** Moves a track's clips together, so the first one's beats land on the grid. */
function alignTrack(track: Track, source: Source, tempo: number): Track {
  const first = firstClip(track)
  const shift = snapStart(first, track, source, tempo) - first.start
  return { ...track, clips: track.clips.map((c) => ({ ...c, start: Math.max(0, c.start + shift) })) }
}

/** Clips are measured in seconds as heard, so a new speed changes their lengths. */
function withSpeed(track: Track, speed: number, anchor: number): Track {
  const k = track.speed / speed
  const clips = track.clips.map((c) => ({
    ...c,
    start: anchor + (c.start - anchor) * k,
    offset: c.offset * k,
    duration: c.duration * k,
    fadeIn: c.fadeIn * k,
    fadeOut: c.fadeOut * k,
  }))
  return { ...track, speed, clips }
}

/** Changes how fast a track's song plays, keeping the place where it starts. */
export function setSpeed(project: Project, trackId: string, speed: number, align: boolean): Project {
  const track = project.tracks.find((t) => t.id === trackId)
  const source = track && trackSource(project, track)
  if (!source || !Number.isFinite(speed)) return project
  // Clear away rounding, so a song at its own tempo plays untouched.
  const limited = Math.min(MAX_SPEED, Math.max(MIN_SPEED, Math.abs(speed - 1) < 1e-4 ? 1 : speed))
  if (limited === track.speed && !align) return project
  let changed = withSpeed(track, limited, firstClip(track).start)
  if (align && inTempo(changed, source, project.tempo)) changed = alignTrack(changed, source, project.tempo)
  return { ...project, tracks: project.tracks.map((t) => (t === track ? changed : t)) }
}

/** Changes the project's tempo. Songs that were in time stay in time; others are left alone. */
export function setTempo(project: Project, tempo: number): Project {
  const next = Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, tempo))
  if (!Number.isFinite(tempo) || next === project.tempo) return project
  const tracks = project.tracks.map((track) => {
    if (!inTempo(track, trackSource(project, track), project.tempo)) return track
    const exact = (track.speed * next) / project.tempo
    const speed = Math.abs(exact - 1) < 1e-4 ? 1 : exact
    return allowedSpeed(speed) ? withSpeed(track, speed, 0) : track
  })
  return { ...project, tempo: next, tracks }
}

/** Corrects a song's detected tempo. If it is the only song, the grid follows it. */
export function setSongBpm(project: Project, sourceId: string, bpm: number): Project {
  const source = project.sources[sourceId]
  if (!source || !Number.isFinite(bpm) || bpm === source.beats?.bpm) return project
  const limited = Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, bpm))
  const beats = { bpm: limited, firstBeat: source.beats?.firstBeat ?? 0 }
  const sources = { ...project.sources, [sourceId]: { ...source, beats } }
  const owner = project.tracks.find((t) => t.clips.some((c) => c.sourceId === sourceId))
  const only = Object.keys(sources).length === 1 && owner
  return { ...project, sources, tempo: only ? limited * owner.speed : project.tempo }
}
