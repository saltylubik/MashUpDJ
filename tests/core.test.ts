import { describe, expect, it } from 'vitest'
import { computePeaks, readPeaks } from '../src/audio/peaks'
import { fadeLevel, fadePoints, planClip } from '../src/audio/schedule'
import { moveTo, setFadeIn, setFadeOut, splitClip, trimEnd, trimStart } from '../src/state/clip'
import {
  addTrack,
  deleteClip,
  emptyProject,
  isAudible,
  placeSource,
  projectDuration,
  removeTrack,
  splitAt,
  updateClip,
  updateTrack,
} from '../src/state/project'
import { commit, getProject, reachableSources, redo, undo } from '../src/state/store'
import type { Source } from '../src/state/types'
import { formatTime, rulerStep } from '../src/ui/format'

const song = (id: string, duration: number): Source => ({
  id,
  name: id,
  duration,
  peaks: { sampleRate: 44100, levels: [new Int8Array(2)] },
})

describe('tracks', () => {
  it('starts with one track and can add more', () => {
    const project = addTrack(addTrack(emptyProject()))
    expect(project.tracks.map((t) => t.name)).toEqual(['Track 1', 'Track 2', 'Track 3'])
  })

  it('never reuses the name of a track that is still there', () => {
    let project = addTrack(addTrack(emptyProject()))
    project = addTrack(removeTrack(project, project.tracks[0].id))
    expect(project.tracks.map((t) => t.name)).toEqual(['Track 2', 'Track 3', 'Track 4'])
  })

  it('leaves an empty track when the last one is removed, and drops its song', () => {
    let project = emptyProject()
    project = placeSource(project, project.tracks[0].id, song('a', 10))
    project = removeTrack(project, project.tracks[0].id)
    expect(project.tracks).toHaveLength(1)
    expect(project.tracks[0].clips).toEqual([])
    expect(project.sources).toEqual({})
  })

  it('replaces a song in place and drops the old one', () => {
    let project = emptyProject()
    const id = project.tracks[0].id
    project = placeSource(project, id, song('a', 10))
    project = updateClip(project, project.tracks[0].clips[0].id, (c) => moveTo(c, 7))
    project = placeSource(project, id, song('b', 20))
    expect(Object.keys(project.sources)).toEqual(['b'])
    expect(project.tracks[0].clips[0].start).toBe(7)
    expect(projectDuration(project.tracks)).toBe(27)
  })

  it('plays only soloed tracks, and never muted ones', () => {
    let project = addTrack(addTrack(emptyProject()))
    const [a, b] = project.tracks
    const audible = () => project.tracks.map((t) => isAudible(t, project.tracks))
    expect(audible()).toEqual([true, true, true])
    project = updateTrack(project, a.id, { muted: true })
    expect(audible()).toEqual([false, true, true])
    project = updateTrack(project, b.id, { soloed: true })
    expect(audible()).toEqual([false, true, false])
  })
})

const clip = { id: 'c', sourceId: 's', start: 10, offset: 2, duration: 30, fadeIn: 0, fadeOut: 0 }

describe('clip edits', () => {
  it('does not move before the start of the timeline', () => expect(moveTo(clip, -5).start).toBe(0))

  it('trims the start without shifting the music', () => {
    const trimmed = trimStart(clip, 15)
    expect(trimmed).toMatchObject({ start: 15, offset: 7, duration: 25 })
    expect(trimStart(trimmed, 0)).toMatchObject({ start: 8, offset: 0, duration: 32 })
  })

  it('trims the end within the song', () => {
    expect(trimEnd(clip, 20, 40).duration).toBe(10)
    expect(trimEnd(clip, 1000, 40).duration).toBe(38)
    expect(trimEnd(clip, 0, 40).duration).toBeGreaterThan(0)
  })

  it('keeps fades inside the clip', () => {
    const faded = setFadeOut(setFadeIn(clip, 20), 20)
    expect(faded).toMatchObject({ fadeIn: 20, fadeOut: 10 })
    expect(trimEnd(faded, 25, 40)).toMatchObject({ duration: 15, fadeIn: 15, fadeOut: 0 })
  })

  it('splits into two pieces that line up', () => {
    const [first, second] = splitClip({ ...clip, fadeIn: 1, fadeOut: 2 }, 22, 'd')!
    expect(first).toMatchObject({ id: 'c', start: 10, offset: 2, duration: 12, fadeIn: 1, fadeOut: 0 })
    expect(second).toMatchObject({ id: 'd', start: 22, offset: 14, duration: 18, fadeIn: 0, fadeOut: 2 })
    expect(splitClip(clip, 10)).toBeNull()
    expect(splitClip(clip, 50)).toBeNull()
  })

  it('splits the selected clip only, or everything under the playhead', () => {
    let project = addTrack(emptyProject())
    project = placeSource(project, project.tracks[0].id, song('a', 10))
    project = placeSource(project, project.tracks[1].id, song('b', 20))
    const counts = (p: typeof project) => p.tracks.map((t) => t.clips.length)
    const selected = project.tracks[0].clips[0].id
    expect(counts(splitAt(project, 5, selected))).toEqual([2, 1])
    expect(counts(splitAt(project, 5, null))).toEqual([2, 2])
    expect(counts(splitAt(project, 15, selected))).toEqual([1, 2])
    expect(splitAt(project, 25, null)).toBe(project)
  })
})

describe('fades', () => {
  const faded = { ...clip, fadeIn: 4, fadeOut: 6 }
  it('rises, holds and falls', () => {
    expect(fadeLevel(faded, 0)).toBe(0)
    expect(fadeLevel(faded, 2)).toBeCloseTo(Math.SQRT1_2)
    expect(fadeLevel(faded, 15)).toBe(1)
    expect(fadeLevel(faded, 30)).toBeCloseTo(0)
  })
  it('can be joined part way through', () => {
    const points = fadePoints(faded, 2)
    expect(points[0].time).toBe(2)
    expect(points[0].level).toBeCloseTo(Math.SQRT1_2)
    expect(points.at(-1)).toMatchObject({ time: 30 })
    expect(points.every((p, i) => i === 0 || p.time > points[i - 1].time)).toBe(true)
  })
})

describe('undo', () => {
  it('goes back and forward, and merges one slider drag into one step', () => {
    const id = getProject().tracks[0].id
    for (const volume of [0.9, 0.8, 0.7]) commit((p) => updateTrack(p, id, { volume }), 'volume')
    commit(addTrack)
    undo()
    expect(getProject().tracks).toHaveLength(1)
    expect(getProject().tracks[0].volume).toBe(0.7)
    undo()
    expect(getProject().tracks[0].volume).toBe(1)
    redo()
    expect(getProject().tracks[0].volume).toBe(0.7)
    commit(addTrack)
    redo()
    expect(getProject().tracks).toHaveLength(2)
  })

  it('keeps removed songs for undo, but not without limit', () => {
    const place = (name: string) => commit((p) => placeSource(p, p.tracks[0].id, song(name, 10)))
    place('first')
    commit((p) => deleteClip(p, p.tracks[0].clips[0].id))
    expect(reachableSources().has('first')).toBe(true)
    undo()
    expect(Object.keys(getProject().sources)).toEqual(['first'])
    for (let i = 0; i < 10; i++) place(`song ${i}`)
    expect(reachableSources().has('first')).toBe(false)
    expect(reachableSources().size).toBe(5)
  })
})

describe('planClip', () => {
  it('waits for a clip that has not begun', () =>
    expect(planClip(clip, 4)).toEqual({ delay: 6, offset: 2, duration: 30 }))
  it('joins a clip part way through', () =>
    expect(planClip(clip, 15)).toEqual({ delay: 0, offset: 7, duration: 25 }))
  it('skips a clip that is over', () => expect(planClip(clip, 40)).toBeNull())
})

describe('peaks', () => {
  it('finds a single loud sample at every zoom level', async () => {
    const samples = new Float32Array(44100 * 4)
    samples[44100 * 2 + 50] = 1
    const peaks = await computePeaks([new Float32Array(samples.length), samples], 44100)
    for (const columns of [40, 400, 4000]) {
      const values = readPeaks(peaks, 0, 4 / columns, columns)
      let loudest = 0
      for (let i = 0; i < columns; i++) if (values[i * 2 + 1] > values[loudest * 2 + 1]) loudest = i
      expect(values[loudest * 2 + 1]).toBe(1)
      expect((loudest / columns) * 4).toBeCloseTo(2, 0)
    }
  })
  it('is silent past the end of the song', async () => {
    const peaks = await computePeaks([new Float32Array(1000).fill(0.5)], 44100)
    expect([...readPeaks(peaks, 10, 0.01, 2)]).toEqual([0, 0, 0, 0])
  })
})

describe('format', () => {
  it('formats times', () => {
    expect(formatTime(75.32)).toBe('1:15.3')
    expect(formatTime(5, 0)).toBe('0:05')
    expect(formatTime(59.99)).toBe('0:59.9')
    expect(formatTime(0.29, 2)).toBe('0:00.29')
  })
  it('spaces out ruler labels', () => {
    expect(rulerStep(5)).toBe(15)
    expect(rulerStep(300)).toBe(0.5)
  })
})
