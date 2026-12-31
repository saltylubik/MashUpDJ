import type { AudioCodec, AudioEncodingConfig, OutputFormat } from 'mediabunny'
import { SAMPLE_RATE } from './sources'

// Mediabunny writes the files. It and the encoders are large, so they are only downloaded
// when someone exports.

export const FORMATS = [
  { id: 'mp3', name: 'MP3', about: 'Plays everywhere, small file' },
  { id: 'wav', name: 'WAV', about: 'Full quality, large file. Good for other music software' },
  { id: 'flac', name: 'FLAC', about: 'Full quality, smaller than WAV' },
  { id: 'm4a', name: 'M4A', about: 'AAC sound, small file. Suits Apple devices' },
  { id: 'ogg', name: 'OGG', about: 'Opus sound, smallest file' },
] as const

export type FormatId = (typeof FORMATS)[number]['id']

/** Compressed formats, in bits per second. High enough that the loss is hard to hear. */
const BITRATES = { mp3: 320_000, m4a: 256_000, ogg: 192_000 }

const CODECS: Record<FormatId, AudioCodec> = { mp3: 'mp3', wav: 'pcm-s16', flac: 'flac', m4a: 'aac', ogg: 'opus' }
/** Opus only works at 48 kHz. */
const rateOf = (id: FormatId) => (id === 'ogg' ? 48000 : SAMPLE_RATE)

/** MP3, WAV and FLAC work in any browser. The others rely on what the browser brings along. */
export async function availableFormats(): Promise<FormatId[]> {
  const { canEncodeAudio, Quality } = await import('mediabunny')
  const usable = async (id: FormatId) => {
    if (id !== 'm4a' && id !== 'ogg') return true
    const quality = new Quality({ bitrate: BITRATES[id] })
    return canEncodeAudio(CODECS[id], { numberOfChannels: 2, sampleRate: rateOf(id), quality })
  }
  const checks = await Promise.all(FORMATS.map(({ id }) => usable(id)))
  return FORMATS.map(({ id }) => id).filter((_, i) => checks[i])
}

/** Seconds of music handed over at a time, which is also how often progress moves. */
const CHUNK = 2

export async function encode(
  mix: AudioBuffer,
  id: FormatId,
  title: string,
  signal: AbortSignal,
  onProgress: (fraction: number) => void,
): Promise<Blob> {
  // Naming what is used lets the build leave the rest of the library out.
  const {
    AudioBufferSource, BufferTarget, FlacOutputFormat, Mp3OutputFormat, Mp4OutputFormat, OggOutputFormat, Output,
    Quality, WavOutputFormat,
  } = await import('mediabunny')
  if (id === 'mp3') (await import('@mediabunny/mp3-encoder')).registerMp3Encoder()
  if (id === 'flac') (await import('@mediabunny/flac-encoder')).registerFlacEncoder()

  const formats: Record<FormatId, () => OutputFormat> = {
    mp3: () => new Mp3OutputFormat(),
    wav: () => new WavOutputFormat(),
    flac: () => new FlacOutputFormat(),
    m4a: () => new Mp4OutputFormat({ fastStart: 'in-memory' }),
    ogg: () => new OggOutputFormat(),
  }
  const config: AudioEncodingConfig = { codec: CODECS[id] }
  if (id === 'mp3' || id === 'm4a' || id === 'ogg') config.quality = new Quality({ bitrate: BITRATES[id] })
  if (id === 'flac') config.transform = { sampleFormat: 's16' }
  if (id === 'ogg') config.transform = { sampleRate: rateOf(id) }

  const target = new BufferTarget()
  const output = new Output({ format: formats[id](), target })
  const source = new AudioBufferSource(config)
  output.addAudioTrack(source)
  output.setMetadataTags({ title })
  try {
    await output.start()
    const step = CHUNK * SAMPLE_RATE
    for (let from = 0; from < mix.length; from += step) {
      signal.throwIfAborted()
      const length = Math.min(step, mix.length - from)
      const chunk = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: SAMPLE_RATE })
      for (const channel of [0, 1]) {
        chunk.copyToChannel(mix.getChannelData(channel).subarray(from, from + length), channel)
      }
      await source.add(chunk)
      onProgress((from + length) / mix.length)
    }
    await output.finalize()
    signal.throwIfAborted()
  } catch (error) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {})
    throw error
  }
  return new Blob([target.buffer!], { type: id === 'm4a' ? 'audio/mp4' : output.format.mimeType })
}
