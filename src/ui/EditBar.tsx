import { setFadeIn, setFadeOut } from '../state/clip'
import { autoMash, canAutoMash, dismissAutoMash, useAutoMashStatus } from '../state/runAutoMash'
import { addTrack, findClip, projectDuration, updateClip } from '../state/project'
import { deleteSelected, splitAtPlayhead, useSelectedClipId } from '../state/selection'
import { commit, useProject } from '../state/store'
import { MAX_TEMPO, MIN_TEMPO, setSongBpm } from '../state/tempo'
import type { Clip, Source } from '../state/types'
import { Icon } from './Icon'
import { NumberField } from './NumberField'

export function EditBar() {
  const project = useProject()
  const clip = findClip(project, useSelectedClipId())
  const auto = useAutoMashStatus()
  const possible = canAutoMash(project)

  return (
    <footer className="footer">
      <div className="actions">
        <button className="button" onClick={() => commit(addTrack)}>
          <Icon name="plus" />
          Add track
        </button>
        <button
          className="button primary"
          data-tour="auto"
          onClick={() => void autoMash()}
          disabled={!possible || auto?.working}
          title={possible ? 'Arrange your songs into a mashup you can keep editing' : 'Load songs on two tracks first'}
        >
          <Icon name="sparkle" />
          Auto mashup
        </button>
        <button
          className="button"
          onClick={splitAtPlayhead}
          disabled={projectDuration(project.tracks) === 0}
          title="Cut at the playhead (S)"
        >
          <Icon name="split" />
          Split
        </button>
        <button className="button" onClick={deleteSelected} disabled={!clip} title="Delete the selected piece (Delete)">
          <Icon name="trash" />
          Delete
        </button>
      </div>
      <div className="details">
        {auto && (auto.working || !clip) && (
          <div className="notice" role="status">
            {auto.message}
            {!auto.working && (
              <button className="icon-button" onClick={dismissAutoMash} aria-label="Dismiss message">
                <Icon name="close" />
              </button>
            )}
          </div>
        )}
        {clip ? (
          <SelectedClip key={clip.id} clip={clip} source={project.sources[clip.sourceId]} />
        ) : auto ? null : (
          <span className="hint">
            Click a song to select it and place the playhead, then press S to split. Drag its edges to trim, or its top
            corners to fade.
          </span>
        )}
      </div>
    </footer>
  )
}

function SelectedClip({ clip, source }: { clip: Clip; source: Source }) {
  const setBpm = (bpm: number) => commit((p) => setSongBpm(p, source.id, bpm))
  const bpm = source.beats?.bpm
  return (
    <>
      <div className="field">
        Fade in
        <NumberField
          label="Fade in, seconds"
          value={clip.fadeIn}
          decimals={2}
          min={0}
          step={0.1}
          live
          onChange={(s) => commit((p) => updateClip(p, clip.id, (c) => setFadeIn(c, s)), `fadeIn ${clip.id}`)}
        />
        s
      </div>
      <div className="field">
        Fade out
        <NumberField
          label="Fade out, seconds"
          value={clip.fadeOut}
          decimals={2}
          min={0}
          step={0.1}
          live
          onChange={(s) => commit((p) => updateClip(p, clip.id, (c) => setFadeOut(c, s)), `fadeOut ${clip.id}`)}
        />
        s
      </div>
      <button
        className="toggle"
        aria-pressed={clip.bassCut}
        title="Leave out the bass and kick drum, to make room for another song’s"
        onClick={() => commit((p) => updateClip(p, clip.id, (c) => ({ ...c, bassCut: !c.bassCut })))}
      >
        Cut bass
      </button>
      <div className="field" title="The tempo found in the song. Correct it here if it's wrong.">
        Song’s own tempo
        <NumberField
          label="Song’s own tempo, BPM"
          value={bpm ?? NaN}
          decimals={2}
          min={MIN_TEMPO}
          max={MAX_TEMPO}
          step={1}
          placeholder="?"
          onChange={setBpm}
        />
        <button className="toggle" disabled={!bpm || bpm / 2 < MIN_TEMPO} onClick={() => setBpm(bpm! / 2)}>
          ½
        </button>
        <button className="toggle" disabled={!bpm || bpm * 2 > MAX_TEMPO} onClick={() => setBpm(bpm! * 2)}>
          ×2
        </button>
      </div>
    </>
  )
}
