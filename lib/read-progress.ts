/** How far through a piece the reader is, 0 to 100. A piece that fits on the screen is all in view. */
export function readPercent({ height, top, viewport }: { height: number; top: number; viewport: number }) {
  const total = height - viewport
  if (total <= 0) return 100
  return Math.min(100, Math.round((Math.max(0, -top) / total) * 100))
}

/** Enough time for the words at about 200 a minute, with some slack; at least 8 seconds. */
export function isFullRead({ words, seconds }: { words: number; seconds: number }) {
  return seconds >= Math.max(10, Math.round(words / 3.3)) * 0.8
}
