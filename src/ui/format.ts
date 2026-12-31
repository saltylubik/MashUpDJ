/** 75.32 becomes "1:15.3" */
export function formatTime(seconds: number, decimals = 1): string {
  const factor = 10 ** decimals
  const total = Math.floor(Math.max(0, seconds) * factor + 1e-6) / factor
  const minutes = Math.floor(total / 60)
  return `${minutes}:${(total - minutes * 60).toFixed(decimals).padStart(decimals ? decimals + 3 : 2, '0')}`
}

/** Seconds between ruler labels, chosen so labels stay at least 70 pixels apart. */
export function rulerStep(pixelsPerSecond: number): number {
  return [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find((step) => step * pixelsPerSecond >= 70) ?? 600
}
