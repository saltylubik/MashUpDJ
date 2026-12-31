import { describe, expect, it } from 'vitest'
import { DETECT_RATE, detectBeats, type Beats } from '../src/audio/beats'
import { lowerPeaks } from '../src/audio/mixdown'
import { computePeaks, readPeaks } from '../src/audio/peaks'
import { PHRASE_BEATS, type Phrase } from '../src/audio/songMap'
import { fadeLevel, fadePoints, planClip } from '../src/audio/schedule'
import { applyArrangement, arrange } from '../src/state/autoMash'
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
import { canExport, mashupName } from '../src/state/runExport'
import { inTempo, matchingSpeed, setSongBpm, setSpeed, setTempo, snapStart } from '../src/state/tempo'
import type { Source } from '../src/state/types'
import { formatTime, rulerStep } from '../src/ui/format'

const song = (id: string, duration: number, beats: Beats | null = null): Source => ({
  beats,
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

const clip = { id: 'c', sourceId: 's', start: 10, offset: 2, duration: 30, fadeIn: 0, fadeOut: 0, bassCut: false }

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

describe('beat detection', () => {
  /** A kick on every beat and a quiet hat in between. */
  const drums = (bpm: number, firstBeat: number) => {
    const samples = new Float32Array(DETECT_RATE * 40)
    for (let time = firstBeat; time < 39; time += 60 / bpm) {
      const kick = Math.round(time * DETECT_RATE)
      const hat = Math.round((time + 30 / bpm) * DETECT_RATE)
      for (let i = 0; i < 1500; i++) samples[kick + i] += Math.exp(-i / 300) * Math.sin((2 * Math.PI * 60 * i) / DETECT_RATE)
      for (let i = 0; i < 300; i++) samples[hat + i] += 0.3 * Math.exp(-i / 60) * Math.sin(i * i)
    }
    return samples
  }
  it.each([
    [98.5, 0.05],
    [124, 0.2],
    [140, 0.3],
    [174, 0.1],
  ])('finds %d BPM and its first beat', (bpm, firstBeat) => {
    const beats = detectBeats(drums(bpm, firstBeat))!
    expect(beats.bpm).toBeCloseTo(bpm, 1)
    expect(Math.abs(beats.firstBeat - firstBeat)).toBeLessThan(0.01)
  })
  it('does not invent a beat', () => {
    expect(detectBeats(new Float32Array(DETECT_RATE * 20))).toBeNull()
    let seed = 1
    const noise = Float32Array.from({ length: DETECT_RATE * 20 }, () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5)
    expect(detectBeats(noise)).toBeNull()
  })
})

describe('tempo', () => {
  const onGrid = (time: number, tempo: number) => {
    const beats = (time * tempo) / 60
    expect(Math.abs(beats - Math.round(beats))).toBeLessThan(1e-6)
  }
  const two = () => {
    let project = addTrack(emptyProject())
    project = placeSource(project, project.tracks[0].id, song('a', 100, { bpm: 120, firstBeat: 0.2 }), true)
    return placeSource(project, project.tracks[1].id, song('b', 100, { bpm: 100, firstBeat: 0.5 }), true)
  }

  it('takes its tempo from the first song and puts beats on the grid', () => {
    const project = two()
    expect(project.tempo).toBe(120)
    const [a, b] = project.tracks.map((t) => t.clips[0].start)
    onGrid(a + 0.2, 120)
    onGrid(b + 0.5, 120)
    expect(Math.min(a, b)).toBeGreaterThanOrEqual(0)
  })

  it('matches a song to the tempo and keeps its pieces together', () => {
    let project = two()
    const b = project.tracks[1]
    project = splitAt(project, 50, b.clips[0].id)
    project = setSpeed(project, b.id, matchingSpeed(project.sources.b, 120)!, true)
    const [first, second] = project.tracks[1].clips
    expect(project.tracks[1].speed).toBeCloseTo(1.2)
    expect(first.duration + second.duration).toBeCloseTo(100 / 1.2)
    expect(second.start).toBeCloseTo(first.start + first.duration)
    expect(second.offset).toBeCloseTo(first.duration)
    onGrid(first.start + 0.5 / 1.2, 120)
    expect(inTempo(project.tracks[1], project.sources.b, 120)).toBe(true)
  })

  it('prefers half or double time over a large change', () => {
    expect(matchingSpeed(song('x', 1, { bpm: 70, firstBeat: 0 }), 140)).toBe(1)
    expect(matchingSpeed(song('x', 1, { bpm: 174, firstBeat: 0 }), 90)).toBeCloseTo(180 / 174)
  })

  it('takes matched songs along when the tempo changes, and leaves the others', () => {
    let project = two()
    project = setTempo(project, 126)
    const [a, b] = project.tracks
    expect(a.speed).toBeCloseTo(1.05)
    expect(b.speed).toBe(1)
    onGrid(a.clips[0].start + 0.2 / 1.05, 126)
    expect(setTempo(project, 120).tracks[0].speed).toBe(1)
  })

  it('snaps a trimmed clip by the beats inside it', () => {
    const project = two()
    const trimmed = { ...clip, offset: 10.1, start: 3.33 }
    const start = snapStart(trimmed, project.tracks[0], project.sources.a, 120)
    onGrid(start + (10.2 - 10.1), 120)
    expect(Math.abs(start - 3.33)).toBeLessThanOrEqual(0.25)
  })

  it('lets the tempo of a lone song be corrected', () => {
    let project = emptyProject()
    project = placeSource(project, project.tracks[0].id, song('a', 100, { bpm: 150, firstBeat: 0.1 }))
    expect(setSongBpm(project, 'a', 75).tempo).toBe(75)
    expect(setSongBpm(two(), 'b', 50).tempo).toBe(120)
  })
})

describe('auto mashup', () => {
  const phrase = (index: number, bpm: number, change: Partial<Phrase> = {}): Phrase => ({
    start: 0.1 + (index * PHRASE_BEATS * 60) / bpm,
    low: 1,
    mid: 1,
    high: 1,
    vocal: 0,
    notes: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1],
    ...change,
  })
  const setup = (bpms: number[], change: (track: number, index: number) => Partial<Phrase> = () => ({})) => {
    let project = emptyProject()
    while (project.tracks.length < bpms.length) project = addTrack(project)
    const songs = bpms.map((bpm, t) => {
      const phrases = Array.from({ length: 12 }, (_, i) => phrase(i, bpm, change(t, i)))
      const source = song(`song ${t}`, phrases[11].start + (PHRASE_BEATS * 60) / bpm + 1, { bpm, firstBeat: 0.1 })
      project = placeSource(project, project.tracks[t].id, source)
      return { trackId: project.tracks[t].id, source, phrases }
    })
    return { project, songs }
  }

  it('makes valid, beat-aligned pieces from both songs, starting and ending with one', () => {
    const { project, songs } = setup([128, 120])
    const [idea] = arrange(songs)
    const result = applyArrangement(project, idea)
    expect(result.tracks.every((t) => t.clips.length > 0)).toBe(true)
    expect(idea.slots[0].size).toBe(1)
    expect(idea.slots.at(-1)!.size).toBe(1)
    expect(idea.slots.some((s) => s.size === 2)).toBe(true)
    for (const track of result.tracks) {
      const source = result.sources[track.clips[0].sourceId]
      expect(inTempo(track, source, result.tempo)).toBe(true)
      const sorted = [...track.clips].sort((a, b) => a.start - b.start)
      sorted.forEach((c, i) => {
        expect(c.offset).toBeGreaterThanOrEqual(0)
        expect(c.offset + c.duration).toBeLessThanOrEqual(source.duration / track.speed)
        expect(c.fadeIn + c.fadeOut).toBeLessThanOrEqual(c.duration)
        expect(snapStart(c, track, source, result.tempo)).toBeCloseTo(c.start, 4)
        if (i > 0) expect(c.start).toBeGreaterThanOrEqual(sorted[i - 1].start + sorted[i - 1].duration - 1e-6)
      })
    }
  })

  it('lets only one song have the bass at a time', () => {
    const { songs } = setup([128, 128])
    const { slots, tracks } = arrange(songs)[0]
    const slotSeconds = (PHRASE_BEATS * 60) / 128
    slots.forEach((slot, i) => {
      const middle = (i + 0.5) * slotSeconds
      const playing = tracks.flatMap((t) => t.clips.filter((c) => c.start < middle && c.start + c.duration > middle))
      expect(playing).toHaveLength(slot.size)
      expect(playing.filter((c) => !c.bassCut)).toHaveLength(1)
    })
  })

  it('avoids two singers at once', () => {
    const { songs } = setup([128, 128], (_, i) => ({ vocal: i % 6 < 3 ? 1 : 0 }))
    for (const idea of arrange(songs)) {
      const clashes = idea.slots.filter((s) => s.size === 2 && [...s].every(([x, i]) => x.phrases[i].vocal === 1))
      expect(clashes).toHaveLength(0)
    }
  })

  it('moves the less sung song into the key of the other', () => {
    const lower = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, -1].map((_, n) => (n === 10 ? 1 : n === 9 ? -1 : 0))
    const { songs } = setup([128, 128], (t) => (t === 0 ? { vocal: 0.5 } : { notes: lower }))
    const { tracks } = arrange(songs)[0]
    expect(tracks.find((t) => t.song === songs[0])!.semitones).toBe(0)
    expect(tracks.find((t) => t.song === songs[1])!.semitones).toBe(2)
  })

  it('leaves out and mutes songs it cannot use', () => {
    const { project, songs } = setup([128, 128, 90])
    const idea = arrange(songs).find((a) => a.base === songs[0])!
    expect(applyArrangement(project, idea).tracks.map((t) => t.muted)).toEqual([false, false, idea.tracks.length < 3])
    expect(arrange(songs.slice(0, 1))).toEqual([])
  })
})

describe('export', () => {
  const loaded = () => {
    let project = addTrack(emptyProject())
    project = placeSource(project, project.tracks[0].id, song('One: a/b', 10))
    return placeSource(project, project.tracks[1].id, song('Two', 10))
  }

  it('names the file after the songs that are heard', () => {
    const project = loaded()
    expect(mashupName(project)).toBe('One- a-b + Two (mashup)')
    expect(mashupName(updateTrack(project, project.tracks[0].id, { muted: true }))).toBe('Two (mashup)')
    expect(mashupName(project, 'My: mix')).toBe('My- mix')
  })

  it('needs something to be heard', () => {
    expect(canExport(emptyProject())).toBe(false)
    expect(canExport(loaded())).toBe(true)
    const project = loaded()
    expect(canExport(project.tracks.reduce((p, t) => updateTrack(p, t.id, { muted: true }), project))).toBe(false)
  })

  it('turns down a mix that is too loud, and leaves others alone', () => {
    const loud = [Float32Array.of(0.5, -1.94), Float32Array.of(0.97, 0)]
    lowerPeaks(loud)
    expect(loud[0][0]).toBeCloseTo(0.25)
    expect(loud[0][1]).toBeCloseTo(-0.97)
    expect(loud[1][0]).toBeCloseTo(0.485)
    const quiet = [Float32Array.of(0.5, -0.2)]
    lowerPeaks(quiet)
    expect(quiet[0]).toEqual(Float32Array.of(0.5, -0.2))
  })
})
