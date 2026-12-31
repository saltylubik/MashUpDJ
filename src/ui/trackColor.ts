/** Colors that are easy to tell apart, about equally bright on the dark background. */
const COLORS = ['#b9b0ff', '#6fd8cb', '#ffbe85', '#f7a1cf', '#8cc4ff', '#b8dc86']

/** Follows the number in the track's name, so removing a track never recolors the others. */
export function trackColor(name: string): string {
  const number = Number(/\d+$/.exec(name)?.[0] ?? 1)
  return COLORS[(number - 1) % COLORS.length]
}
