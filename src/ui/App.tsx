import { useEffect, useState } from 'react'
import { engine } from '../audio/engine'
import { deleteSelected, splitAtPlayhead } from '../state/selection'
import { useStarting } from '../state/savedProjects'
import { redo, undo } from '../state/store'
import { EditBar } from './EditBar'
import { Timeline } from './Timeline'
import { Tour } from './Tour'
import { Transport } from './Transport'

function onKeyDown(event: KeyboardEvent) {
  const target = event.target as HTMLElement
  const key = event.key.toLowerCase()

  if (event.metaKey || event.ctrlKey) {
    if (key === 'z') {
      event.preventDefault()
      if (event.shiftKey) redo()
      else undo()
    } else if (key === 'y') {
      event.preventDefault()
      redo()
    }
    return
  }
  // Leave typing in a number field alone.
  if (event.altKey || target.matches('input[type="number"]')) return

  if (event.code === 'Space') {
    // Space on a focused button should press that button, not also start playback.
    if (target.closest('button')) return
    event.preventDefault()
    if (!event.repeat) engine.toggle()
  } else if (key === 's' && !event.repeat) {
    splitAtPlayhead()
  } else if (key === 'delete' || key === 'backspace') {
    event.preventDefault()
    if (!event.repeat) deleteSelected()
  }
}

export function App() {
  /** Pixels per second of music. */
  const [zoom, setZoom] = useState(5)
  const starting = useStarting()

  useEffect(() => {
    // A file dropped outside a track would otherwise replace the app with that file.
    const ignoreDrop = (event: DragEvent) => event.preventDefault()
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('dragover', ignoreDrop)
    window.addEventListener('drop', ignoreDrop)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('dragover', ignoreDrop)
      window.removeEventListener('drop', ignoreDrop)
    }
  }, [])

  if (starting) {
    return (
      <div className="app starting" role="status">
        Opening your mashup…
      </div>
    )
  }

  return (
    <div className="app">
      <Transport />
      <Timeline zoom={zoom} onZoom={setZoom} />
      <EditBar />
      <Tour />
    </div>
  )
}
