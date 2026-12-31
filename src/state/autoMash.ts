import { PHRASE_BEATS, type Phrase } from '../audio/songMap'
import type { Clip, Project, Source } from './types'
import { matchingSpeed } from './tempo'

// Builds a mashup the way a DJ might: line up blocks of 8 bars, let one song carry the bass
// at a time, avoid two singers at once, and keep adding and removing layers.

export interface Song {
  trackId: string
  source: Source
  phrases: Phrase[]
}

/** Which block of each song plays during one 8-bar slot of the mashup. */
type Slot = Map<Song, number>

export interface Arrangement {
  tempo: number
  score: number
  base: Song
  slots: Slot[]
  tracks: { song: Song; speed: number; semitones: number; volume: number; clips: Omit<Clip, 'id'>[] }[]
}

const TARGET_SECONDS = 180
const MAX_SHIFT = 3
/** How many unfinished arrangements to keep improving at each step. */
const MAX_BEAM = 300

/** Arrangements from best to worst, each built around a different song. */
export function arrange(songs: Song[]): Arrangement[] {
  const usable = songs.filter((s) => s.source.beats && s.phrases.length > 0)
  return usable
    .map((base) => {
      const tempo = base.source.beats!.bpm
      return arrangeAround(
        base,
        usable.filter((s) => s !== base && matchingSpeed(s.source, tempo) !== null),
        tempo,
      )
    })
    .filter((a) => a !== null)
    .sort((a, b) => b.score - a.score)
}

function arrangeAround(base: Song, others: Song[], tempo: number): Arrangement | null {
  if (others.length === 0) return null
  const songs = [base, ...others]
  const shifts = chooseShifts(songs)
  const { slots, score } = chooseSlots(base, others, shifts, tempo)
  if (new Set(slots.flatMap((slot) => [...slot.keys()])).size < 2) return null
  const volumes = balance(songs)
  const bass = chooseBass(slots, base)
  return {
    tempo,
    score,
    base,
    slots,
    tracks: songs.map((song) => {
      const speed = matchingSpeed(song.source, tempo)!
      return {
        song,
        speed,
        semitones: shifts.get(song)!,
        volume: volumes.get(song)!,
        clips: makeClips(song, slots, bass, speed, tempo),
      }
    }),
  }
}

/** How well two blocks sound together, from -1 to 1, by the notes they have in common. */
function harmony(a: Phrase, shiftA: number, b: Phrase, shiftB: number): number {
  let sum = 0
  for (let note = 0; note < 12; note++) {
    sum += a.notes[(note - shiftA + 24) % 12] * b.notes[(note - shiftB + 24) % 12]
  }
  return sum
}

const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / Math.max(1, values.length)

/**
 * Moves songs into a matching key. The one with the most singing stays as it is, because
 * shifted voices sound unnatural soonest.
 */
function chooseShifts(songs: Song[]): Map<Song, number> {
  const singing = (song: Song) => average(song.phrases.map((p) => p.vocal))
  const anchor = songs.reduce((a, b) => (singing(b) > singing(a) ? b : a))
  const shifts = new Map([[anchor, 0]])
  for (const song of songs) {
    if (song === anchor) continue
    let best = 0
    let bestFit = -Infinity
    for (let shift = -MAX_SHIFT; shift <= MAX_SHIFT; shift++) {
      const fits = anchor.phrases.flatMap((a) => song.phrases.map((b) => harmony(a, 0, b, shift)))
      const fit = average(fits) - Math.abs(shift) * 0.03
      if (fit > bestFit) [bestFit, best] = [fit, shift]
    }
    shifts.set(song, best)
  }
  return shifts
}

interface Draft {
  slots: Option[]
  score: number
}

/** A possible slot, with what is needed again and again to rate it. */
interface Option {
  parts: Slot
  /** Which songs play, whatever the block. */
  layers: string
  bass: number
  score: number
}

/** Tries many arrangements slot by slot, always continuing from the most promising ones. */
function chooseSlots(base: Song, others: Song[], shifts: Map<Song, number>, tempo: number) {
  const slotSeconds = (PHRASE_BEATS * 60) / tempo
  const available = [base, ...others].reduce((sum, s) => sum + s.phrases.length, 0)
  const count = Math.max(3, Math.min(Math.round(TARGET_SECONDS / slotSeconds), Math.floor(available * 0.7)))

  const parts: Slot[] = base.phrases.map((_, i) => new Map([[base, i]]))
  for (const song of others) {
    song.phrases.forEach((_, j) => {
      parts.push(new Map([[song, j]]))
      base.phrases.forEach((_, i) => parts.push(new Map([[base, i], [song, j]]))) // prettier-ignore
    })
  }
  const rate = slotRater(base, shifts)
  const options: Option[] = parts.map((slot) => ({
    parts: slot,
    layers: [...slot.keys()].map((song) => song.trackId).join(),
    bass: Math.max(...[...slot].map(([song, i]) => bassOf(song, i))),
    score: rate(slot),
  }))
  const beam = Math.max(30, Math.min(MAX_BEAM, Math.round(150_000 / options.length)))

  let drafts: Draft[] = [{ slots: [], score: 0 }]
  for (let index = 0; index < count; index++) {
    const next: { draft: Draft; option: Option; score: number }[] = []
    for (const draft of drafts) {
      for (const option of options) {
        const flow = rateFlow(draft.slots, option, index, count)
        if (flow !== null) next.push({ draft, option, score: draft.score + option.score + flow })
      }
    }
    if (next.length === 0) break
    next.sort((a, b) => b.score - a.score)
    drafts = next.slice(0, beam).map(({ draft, option, score }) => ({ slots: [...draft.slots, option], score }))
  }
  return { slots: drafts[0].slots.map((option) => option.parts), score: drafts[0].score / count }
}

/** Bass loudness of a block compared with the song's loudest, from 0 to 1. */
function bassOf(song: Song, index: number): number {
  return song.phrases[index].low / Math.max(1e-6, ...song.phrases.map((p) => p.low))
}

/** How good a slot sounds on its own, whatever comes before or after. */
function slotRater(base: Song, shifts: Map<Song, number>) {
  return (slot: Slot): number => {
    const parts = [...slot].map(([song, i]) => ({ song, phrase: song.phrases[i], bass: bassOf(song, i) }))
    const vocal = Math.max(...parts.map((p) => p.phrase.vocal))
    const bass = Math.max(...parts.map((p) => p.bass))
    const interest = 0.3 * vocal + 0.3 * bass
    if (parts.length === 1) return 0.35 + interest + (parts[0].song === base ? 0.05 : 0)
    const [a, b] = parts
    const fit = harmony(a.phrase, shifts.get(a.song)!, b.phrase, shifts.get(b.song)!)
    return 0.8 + interest + 0.7 * fit - 1.1 * a.phrase.vocal * b.phrase.vocal
  }
}

/** How well a slot follows the ones before it, or null if it can't. */
function rateFlow(before: Option[], slot: Option, index: number, count: number): number | null {
  const previous = before.at(-1)
  const layered = slot.parts.size > 1
  let score = 0

  for (const [song, i] of slot.parts) {
    if (before.some((s) => s.parts.get(song) === i)) return null
    const last = previous?.parts.get(song)
    // Letting a song run on sounds natural. Jumping around within it does not.
    if (last !== undefined) score += i === last + 1 ? 0.35 : -0.5
    else if (before.some((s) => (s.parts.get(song) ?? -1) > i)) score -= 0.15
    if (!before.some((s) => s.parts.has(song))) score += 0.3
  }

  // Begin and end with a single song.
  if ((index === 0 || index === count - 1) && layered) score -= 1.5
  if (previous) {
    let same = 0
    for (let i = before.length - 1; i >= 0 && before[i].layers === slot.layers; i--) same++
    if (same === 0) score += 0.1
    if (same >= (layered ? 3 : 1)) score -= 0.5 * (same - (layered ? 2 : 0))
    // The drop: a quiet moment, then everything comes in.
    if (layered && previous.bass < 0.35 && slot.bass > 0.7) score += 0.4
  }
  return score
}

/** For each slot, the song that keeps its bass. Two basslines at once turn to mud. */
function chooseBass(slots: Slot[], base: Song): Song[] {
  let owner = base
  return slots.map((slot) => {
    const strength = ([song, i]: [Song, number]) => bassOf(song, i) + (song === owner ? 0.2 : 0)
    owner = [...slot].reduce((a, b) => (strength(b) > strength(a) ? b : a))[0]
    return owner
  })
}

/** Turns louder songs down to the level of the quietest, going by voices and melody. */
function balance(songs: Song[]): Map<Song, number> {
  const loudness = new Map(songs.map((s) => [s, average(s.phrases.map((p) => p.mid))]))
  const quietest = Math.min(...loudness.values())
  // The slider's loudness is its position squared, see volumeToGain.
  return new Map(songs.map((s) => [s, Math.round(Math.max(0.5, Math.sqrt(quietest / loudness.get(s)!)) * 100) / 100]))
}

const JOIN_FADE = 0.01

/** Makes as few clips as possible: one for as long as a song runs on unchanged. */
function makeClips(song: Song, slots: Slot[], bass: Song[], speed: number, tempo: number): Omit<Clip, 'id'>[] {
  const beat = 60 / tempo
  const slotSeconds = PHRASE_BEATS * beat
  const cutsBass = (slot: number) => slots[slot].size > 1 && bass[slot] !== song
  const clips: Omit<Clip, 'id'>[] = []

  for (let first = 0; first < slots.length; first++) {
    const phrase = slots[first].get(song)
    if (phrase === undefined) continue
    let last = first
    while (
      last + 1 < slots.length &&
      slots[last + 1].get(song) === phrase + (last + 1 - first) &&
      cutsBass(last + 1) === cutsBass(first)
    ) {
      last++
    }
    const offset = song.phrases[phrase].start / speed
    const joinsBefore = first > 0 && slots[first - 1].has(song)
    const joinsAfter = last + 1 < slots.length && slots[last + 1].has(song)
    // A new layer fades in over the beat before its block, which also catches words that
    // start a little early.
    const lead = first > 0 && !joinsBefore ? Math.min(beat, offset) : 0
    clips.push({
      sourceId: song.source.id,
      start: first * slotSeconds - lead,
      offset: offset - lead,
      duration: (last + 1 - first) * slotSeconds + lead,
      fadeIn: lead || JOIN_FADE,
      fadeOut: joinsAfter ? JOIN_FADE : last + 1 === slots.length ? 8 * beat : beat,
      bassCut: cutsBass(first),
    })
    first = last
  }
  return clips
}

/** Puts an arrangement into the project. Other tracks are kept, but muted. */
export function applyArrangement(project: Project, { tempo, tracks }: Arrangement): Project {
  return {
    ...project,
    tempo,
    tracks: project.tracks.map((track) => {
      const part = tracks.find((t) => t.song.trackId === track.id)
      if (!part) return track.clips.length ? { ...track, muted: true, soloed: false } : track
      const { speed, semitones, volume } = part
      const clips = part.clips.map((clip) => ({ ...clip, id: crypto.randomUUID() }))
      return { ...track, speed, semitones, volume, muted: false, soloed: false, clips }
    }),
  }
}
