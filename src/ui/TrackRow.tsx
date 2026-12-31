import { memo, useRef, useState, type DragEvent, type PointerEvent } from 'react'
import { engine } from '../audio/engine'
import { loadFiles, setLoadStatus, useLoadStatus } from '../state/loadFile'
import { removeTrack, updateTrack } from '../state/project'
import { selectClip } from '../state/selection'
import { commit } from '../state/store'
import type { Source, Track } from '../state/types'
import { ClipView } from './ClipView'

interface Props {
  track: Track
  sources: Record<string, Source>
  audible: boolean
  /** Set only when the selected clip is on this track, so other tracks don't re-render. */
  selectedClipId: string | null
  zoom: number
  width: number
  visibleFrom: number
  visibleTo: number
}

export const TrackRow = memo(function TrackRow(props: Props) {
  const { track, sources, audible, selectedClipId, zoom, width, visibleFrom, visibleTo } = props
  const status = useLoadStatus(track.id)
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
    engine.seek((event.clientX - event.currentTarget.getBoundingClientRect().left) / zoom)
  }

  return (
    <section
      className={dropping ? 'track dropping' : 'track'}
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
            ✕
          </button>
        </div>
        <label className="volume">
          <span>Volume</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(track.volume * 100)}
            aria-label={`${track.name} volume`}
            onChange={(e) => {
              const volume = Number(e.target.value) / 100
              commit((p) => updateTrack(p, track.id, { volume }), `volume ${track.id}`)
            }}
          />
          <output>{Math.round(track.volume * 100)}%</output>
        </label>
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
        <input
          ref={fileInput}
          type="file"
          accept="audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus"
          multiple
          hidden
          aria-label={`${track.name} file`}
          onChange={(event) => {
            loadFiles(track.id, [...(event.target.files ?? [])])
            event.target.value = '' // lets the same file be picked again
          }}
        />
      </div>

      <div className={audible ? 'lane' : 'lane silent'} style={{ width }} onPointerDown={onLanePointerDown}>
        {track.clips.map((clip) => (
          <ClipView
            key={clip.id}
            clip={clip}
            source={sources[clip.sourceId]}
            selected={clip.id === selectedClipId}
            zoom={zoom}
            visibleFrom={visibleFrom}
            visibleTo={visibleTo}
          />
        ))}
        {(status || empty) && (
          <div className={empty ? 'lane-message' : 'lane-message over-clip'}>
            {status?.loading ? (
              <span role="status">Loading {status.loading}…</span>
            ) : status?.error ? (
              <>
                <span role="alert">{status.error}</span>
                <button
                  className="icon-button"
                  onClick={() => setLoadStatus(track.id, null)}
                  aria-label="Dismiss message"
                >
                  ✕
                </button>
              </>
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
