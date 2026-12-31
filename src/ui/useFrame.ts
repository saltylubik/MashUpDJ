import { useEffect, useEffectEvent } from 'react'

/** Runs on every screen refresh. Used to move the playhead without re-rendering React. */
export function useFrame(callback: () => void) {
  const onFrame = useEffectEvent(callback)
  useEffect(() => {
    let handle = requestAnimationFrame(function tick() {
      onFrame()
      handle = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(handle)
  }, [])
}
