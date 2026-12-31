import { useEffect, useRef, type ReactNode } from 'react'
import { endTour, goToStep, useTour } from '../state/demo'
import { currentId } from '../state/savedProjects'
import { useProject } from '../state/store'
import { useFrame } from './useFrame'

interface Step {
  /** The element it points at, marked with data-tour. */
  target: string
  title: string
  text: ReactNode
}

const steps: Step[] = [
  {
    target: 'play',
    title: 'Two songs, one mashup',
    text: (
      <>
        This is <em>Ashes and Dreams</em> by JeffSpeed68 with DustyZonda, mixed with <em>Raving Energy</em> by Kevin
        MacLeod. Press Play and listen while you look around.
      </>
    ),
  },
  {
    target: 'tempo-key',
    title: 'Same speed, matching key',
    text: 'Songs only fit together when their beats and notes agree. Raving Energy was sped up a little and moved up in key to fit the singing. You can change both here.',
  },
  {
    target: 'clip',
    title: 'Move the pieces around',
    text: 'Each block is a piece of a song. Drag it to move it, or drag its edges to trim it. To cut it in two, click where you want the cut and press S.',
  },
  {
    target: 'auto',
    title: 'Let the app arrange it',
    text: 'Auto mashup made this arrangement. Press it again to hear another idea. Undo always brings you back.',
  },
  {
    target: 'export',
    title: 'Keep it, or make your own',
    text: 'Export saves the mashup as an audio file. To use your own songs, open the folder button at the top left and choose New mashup.',
  },
]

const GAP = 12
const MARGIN = 12
const limit = (value: number, max: number) => Math.max(MARGIN, Math.min(value, max - MARGIN))

/** Explains the demo one control at a time. Everything behind it keeps working. */
export function Tour() {
  const tour = useTour()
  useProject() // so the check below also runs when another mashup is opened
  const active = tour !== null && tour.projectId === currentId()

  useEffect(() => {
    if (tour && !active) endTour()
  }, [tour, active])

  return active ? <TourStep key={tour.step} index={tour.step} /> : null
}

function TourStep({ index }: { index: number }) {
  const { target, title, text } = steps[index]
  const card = useRef<HTMLDivElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const last = index === steps.length - 1

  useEffect(() => {
    // The card, not a button, so that Space still plays the mashup.
    card.current!.focus({ preventScroll: true })
    document.querySelector(`[data-tour="${target}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [target])

  // Follows its target, which moves when the window or the timeline does.
  useFrame(() => {
    const box = document.querySelector(`[data-tour="${target}"]`)?.getBoundingClientRect()
    const { offsetWidth: width, offsetHeight: height } = card.current!
    ring.current!.hidden = !box
    if (!box) {
      card.current!.style.translate = `${limit((innerWidth - width) / 2, innerWidth - width)}px ${innerHeight - height - 80}px`
      return
    }
    const left = Math.max(4, box.left - 4)
    const right = Math.min(innerWidth - 4, box.right + 4)
    ring.current!.style.translate = `${left}px ${box.top - 4}px`
    ring.current!.style.width = `${right - left}px`
    ring.current!.style.height = `${box.height + 8}px`
    const below = box.bottom + GAP + height + MARGIN <= innerHeight
    const x = limit((left + right - width) / 2, innerWidth - width)
    const y = limit(below ? box.bottom + GAP : box.top - GAP - height, innerHeight - height)
    card.current!.style.translate = `${x}px ${y}px`
  })

  return (
    <>
      <div className="tour-ring" ref={ring} />
      <div
        className="tour"
        ref={card}
        role="dialog"
        aria-labelledby="tour-title"
        aria-describedby="tour-text"
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape') endTour()
        }}
      >
        <h2 id="tour-title">{title}</h2>
        <p id="tour-text">{text}</p>
        <div className="tour-actions">
          <span className="muted small">
            {index + 1} of {steps.length}
          </span>
          {index > 0 && (
            <button className="button" onClick={() => goToStep(index - 1)}>
              Back
            </button>
          )}
          {!last && (
            <button className="button" onClick={endTour}>
              Skip
            </button>
          )}
          <button className="button primary" onClick={() => (last ? endTour() : goToStep(index + 1))}>
            {last ? 'Done' : 'Next'}
          </button>
        </div>
      </div>
    </>
  )
}
