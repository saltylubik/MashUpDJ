import { isAudible, projectDuration } from '../state/project'
import { getProject, subscribe } from '../state/store'
import type { Clip, Track } from '../state/types'
import { createLimiter, planClip, startClip, volumeToGain } from './schedule'
import { SAMPLE_RATE } from './sources'
import { getAudio, onAudioReady } from './stretch'

/** Head start that lets every track be scheduled before the first one sounds. */
const LEAD_TIME = 0.05
/** Tiny fade wherever audio is cut off or joined part way, to avoid a click. */
const FADE = 0.01

interface Voice {
  trackId: string
  clip: Clip
  node: AudioBufferSourceNode
  /** Its gain rises from 0 at `joinedAt` when the clip was joined part way through. */
  cut: GainNode
  joinedAt: number | null
}

/**
 * Plays the project. Every clip is scheduled against the audio hardware's own clock, so
 * tracks stay in sync to the sample regardless of what the page is doing.
 */
class AudioEngine {
  private context: AudioContext | null = null
  private master: AudioNode | null = null
  private trackGains = new Map<string, GainNode>()
  private voices = new Map<string, Voice>()
  private listeners = new Set<() => void>()

  private playing = false
  /** While playing, timeline second `position` is heard at context time `startedAt`. */
  private position = 0
  private startedAt = 0
  private request = 0

  constructor() {
    subscribe(() => this.sync())
    onAudioReady(() => this.sync())
  }

  isPlaying = () => this.playing

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getPosition(): number {
    if (!this.playing || !this.context) return this.position
    return this.position + Math.max(0, this.context.currentTime - this.startedAt)
  }

  /** The position being heard right now, allowing for the delay of speakers or headphones. */
  getAudiblePosition(): number {
    const latency = this.playing ? this.context?.outputLatency || 0 : 0
    return Math.max(Math.min(this.position, this.getPosition()), this.getPosition() - latency)
  }

  async play() {
    if (this.playing || projectDuration(getProject().tracks) === 0) return
    const request = ++this.request
    // Browsers only allow sound after a click or key press, so the context is made here.
    if (!this.context) {
      this.context = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: 'interactive' })
      this.master = createLimiter(this.context)
      this.master.connect(this.context.destination)
    }
    await this.context.resume()
    if (request !== this.request) return
    if (this.position >= projectDuration(getProject().tracks)) this.position = 0
    this.startedAt = this.context.currentTime + LEAD_TIME
    this.playing = true
    this.sync()
    this.notify()
  }

  pause() {
    this.request++
    if (!this.playing) return
    this.position = this.getPosition()
    this.playing = false
    this.stopAllVoices()
    this.notify()
  }

  toggle() {
    if (this.playing) this.pause()
    else void this.play()
  }

  seek(position: number) {
    this.position = Math.max(0, position)
    if (this.playing && this.context) {
      this.stopAllVoices()
      this.startedAt = this.context.currentTime + LEAD_TIME
      this.sync()
    }
    this.notify()
  }

  /** Called on every frame by the playhead. Stops playback after the last clip. */
  stopAtEnd() {
    if (this.playing && this.getPosition() >= projectDuration(getProject().tracks)) {
      this.pause()
      this.seek(0)
    }
  }

  /** Makes what is sounding match the project, touching only what changed. */
  private sync() {
    const { context, master } = this
    if (!context || !master) return
    const { tracks } = getProject()

    for (const [id, gain] of this.trackGains) {
      if (tracks.some((t) => t.id === id)) continue
      for (const [clipId, voice] of [...this.voices]) if (voice.trackId === id) this.stopVoice(clipId, context.currentTime)
      setTimeout(() => gain.disconnect(), 100)
      this.trackGains.delete(id)
    }

    for (const track of tracks) this.syncVolume(context, master, track, tracks)
    if (!this.playing) return

    // Old and new voices swap at the same instant. When an edit leaves the sound unchanged,
    // as a split does, the swap can't be heard.
    const swapAt = Math.max(this.startedAt, context.currentTime + LEAD_TIME)
    const clips = new Map(
      tracks.flatMap((track) => {
        return track.clips.map((clip) => [clip.id, { clip, track, buffer: getAudio(clip.sourceId, track) }] as const)
      }),
    )
    for (const [id, voice] of [...this.voices]) {
      const now = clips.get(id)
      // After a change of key only, the old sound plays on until the new one is ready.
      const same = now?.clip === voice.clip && (!now.buffer || now.buffer === voice.node.buffer)
      if (!same) this.stopVoice(id, swapAt)
    }
    for (const [id, { clip, track, buffer }] of clips) {
      if (buffer && !this.voices.has(id)) this.startVoice(context, clip, buffer, track.id, swapAt)
    }
  }

  private syncVolume(context: AudioContext, master: AudioNode, track: Track, tracks: Track[]) {
    const target = isAudible(track, tracks) ? volumeToGain(track.volume) : 0
    const existing = this.trackGains.get(track.id)
    if (existing) {
      existing.gain.setTargetAtTime(target, context.currentTime, 0.015)
      return
    }
    const gain = new GainNode(context, { gain: target })
    gain.connect(master)
    this.trackGains.set(track.id, gain)
  }

  private startVoice(context: AudioContext, clip: Clip, buffer: AudioBuffer, trackId: string, startAt: number) {
    // A clip changed mid-playback joins at the matching point in the song.
    const from = this.position + (startAt - this.startedAt)
    const plan = planClip(clip, from)
    if (!plan) return
    const cut = new GainNode(context)
    const joinedAt = from > clip.start ? startAt : null
    if (joinedAt !== null) {
      cut.gain.setValueAtTime(0, startAt)
      cut.gain.linearRampToValueAtTime(1, startAt + FADE)
    }
    cut.connect(this.trackGains.get(trackId)!)
    const node = startClip(context, buffer, clip, plan, startAt, cut)
    node.onended = () => cut.disconnect()
    this.voices.set(clip.id, { trackId, clip, node, cut, joinedAt })
  }

  private stopVoice(clipId: string, at: number) {
    const voice = this.voices.get(clipId)
    if (!voice) return
    const { gain } = voice.cut
    // After several quick edits, this voice may still be fading in, or not have begun.
    const level = voice.joinedAt === null ? 1 : Math.max(0, Math.min(1, (at - voice.joinedAt) / FADE))
    gain.cancelScheduledValues(at)
    if (level > 0 && level < 1) gain.linearRampToValueAtTime(level, at)
    else gain.setValueAtTime(level, at)
    gain.linearRampToValueAtTime(0, at + FADE)
    voice.node.stop(at + FADE)
    this.voices.delete(clipId)
  }

  private stopAllVoices() {
    for (const id of [...this.voices.keys()]) this.stopVoice(id, this.context!.currentTime)
  }

  private notify() {
    this.listeners.forEach((listener) => listener())
  }
}

export const engine = new AudioEngine()
