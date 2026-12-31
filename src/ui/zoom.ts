/** Zoom is measured in pixels per second of music. */
export const MIN_ZOOM = 2
export const MAX_ZOOM = 300
export const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
