import { memo, useRef, useState, type CSSProperties, type DragEvent, type PointerEvent } from 'react'
import { engine } from '../audio/engine'
import { useStretchStatus } from '../audio/stretch'
import { loadFiles, setLoadStatus, useLoadStatus } from '../state/loadFile'
import { removeTrack, updateTrack } from '../state/project'
import { selectClip } from '../state/selection'
import { isSnapping } from '../state/snap'
import { commit } from '../state/store'
import { inTempo, matchingSpeed, MAX_TEMPO, MIN_TEMPO, setSpeed, snapTime, trackSource } from '../state/tempo'
import type { Source, Track } from '../state/types'
import { ClipView } from './ClipView'
import { FileInput } from './FileInput'
import { Icon } from './Icon'
import { NumberField } from './NumberField'
import { Slider } from './Slider'
import { trackColor } from './trackColor'

interface Props {
  track: Track
  sources: Record<string, Source>
  tempo: number
  audible: boolean
  /** Set only when the selected clip is on this track, so other tracks don't re-render. */
  selectedClipId: string | null
  zoom: number
  width: number
  visibleFrom: number
  visibleTo: number
}

export const TrackRow = memo(function TrackRow(props: Props) {
  const { track, sources, tempo, audible, selectedClipId, zoom, width, visibleFrom, visibleTo } = props
  const loadStatus = useLoadStatus(track.id)
  const stretchStatus = useStretchStatus(track)
  const source = trackSource({ sources }, track)
  const status =
    loadStatus ??
    (stretchStatus === 'working'
      ? { working: 'Changing tempo or key…' }
      : stretchStatus === 'failed'
        ? { error: 'This browser couldn’t change the tempo or key. Undo to hear the song again.' }
        : undefined)
  const fileInput = useRef<HTMLInputElement>(null)
  const [dropping, setDropping] = useState(false)
  const chooseFile = () => fileInput.current?.click()
  const empty = track.clips.length === 0

  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    setDropping(false)
    loadFiles(track.id, [...event.dataTransfer.files])
  }

  const onLanePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.target !== event.currentTarget) return
    selectClip(null)
    const time = (event.clientX - event.currentTarget.getBoundingClientRect().left) / zoom
    engine.seek(isSnapping() ? snapTime(time, tempo) : time)
  }

  return (
    <section
      className={dropping ? 'track dropping' : 'track'}
      style={{ '--track': trackColor(track.name) } as CSSProperties}
      aria-label={track.name}
      onDragOver={(event) => {
        event.preventDefault()
        setDropping(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false)
      }}
      onDrop={onDrop}
    >
      <div className="track-header">
        <div className="track-title">
          <strong>{track.name}</strong>
          <button
            className="icon-button"
            onClick={() => commit((p) => removeTrack(p, track.id))}
            aria-label={`Remove ${track.name}`}
            title="Remove track"
          >
            <Icon name="close" />
          </button>
        </div>
        <label className="volume">
          <span>Volume</span>
          <Slider
            label={`${track.name} volume`}
            min={0}
            max={100}
            value={Math.round(track.volume * 100)}
            onChange={(percent) => {
              commit((p) => updateTrack(p, track.id, { volume: percent / 100 }), `volume ${track.id}`)
            }}
          />
          <output>{Math.round(track.volume * 100)}%</output>
        </label>
        <TempoAndKey track={track} source={source} tempo={tempo} />
        <div className="track-actions">
          <button className="link-button" onClick={chooseFile}>
            {empty ? 'Load a song' : 'Replace song'}
          </button>
          <button
            className="toggle"
            aria-pressed={track.muted}
            onClick={() => commit((p) => updateTrack(p, track.id, { muted: !track.muted }))}
          >
            Mute
          </button>
          <button
            className="toggle"
            aria-pressed={track.soloed}
            title="Hear only soloed tracks"
            onClick={() => commit((p) => updateTrack(p, track.id, { soloed: !track.soloed }))}
          >
            Solo
          </button>
        </div>
        <FileInput ref={fileInput} label={`${track.name} file`} onFiles={(files) => loadFiles(track.id, files)} />
      </div>

      <div className={audible ? 'lane' : 'lane silent'} style={{ width }} onPointerDown={onLanePointerDown}>
        {track.clips.map((clip) => (
          <ClipView
            key={clip.id}
            clip={clip}
            track={track}
            source={sources[clip.sourceId]}
            tempo={tempo}
            selected={clip.id === selectedClipId}
            zoom={zoom}
            visibleFrom={visibleFrom}
            visibleTo={visibleTo}
          />
        ))}
        {(status || empty) && (
          <div className={empty ? 'lane-message' : 'lane-message over-clip'}>
            {status?.error ? (
              <>
                <span role="alert">{status.error}</span>
                {loadStatus && (
                  <button
                    className="icon-button"
                    onClick={() => setLoadStatus(track.id, null)}
                    aria-label="Dismiss message"
                  >
                    <Icon name="close" />
                  </button>
                )}
              </>
            ) : status?.working ? (
              <span role="status">{status.working}</span>
            ) : (
              <button className="link-button" onClick={chooseFile}>
                Drop a song here, or choose a file
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  )
})

function TempoAndKey({ track, source, tempo }: { track: Track; source: Source | undefined; tempo: number }) {
  const bpm = source?.beats?.bpm
  const speed = source ? matchingSpeed(source, tempo) : null
  const shift = (by: number) => commit((p) => updateTrack(p, track.id, { semitones: track.semitones + by }))

  return (
    <div className="tempo-key" data-tour={track.speed !== 1 ? 'tempo-key' : undefined}>
      <NumberField
        label={`${track.name} tempo, BPM`}
        value={bpm ? bpm * track.speed : NaN}
        decimals={2}
        min={MIN_TEMPO}
        max={MAX_TEMPO}
        step={1}
        placeholder="–"
        disabled={!bpm}
        onChange={(value) => commit((p) => setSpeed(p, track.id, value / bpm!, isSnapping()))}
      />
      {speed === null || inTempo(track, source, tempo) ? (
        <span>BPM</span>
      ) : (
        <button
          className="toggle match"
          title={`Play this song at the mashup’s ${Number(tempo.toFixed(2))} BPM`}
          onClick={() => commit((p) => setSpeed(p, track.id, speed, true))}
        >
          Match
        </button>
      )}
      <span className="key">Key</span>
      <button
        className="toggle square"
        aria-label={`Lower ${track.name} key`}
        disabled={!source || track.semitones <= -12}
        onClick={() => shift(-1)}
      >
        <Icon name="minus" />
      </button>
      <output title="Semitones">{track.semitones > 0 ? `+${track.semitones}` : track.semitones}</output>
      <button
        className="toggle square"
        aria-label={`Raise ${track.name} key`}
        disabled={!source || track.semitones >= 12}
        onClick={() => shift(1)}
      >
        <Icon name="plus" />
      </button>
    </div>
  )
}
