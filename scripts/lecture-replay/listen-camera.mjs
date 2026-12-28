// The independent windows share the recorded source clock. Ignore any
// transform hidden by a cue or lens. Pauses over 250 ms separate flights,
// as in motion.mjs. These are observations, not interpolated render frames.
export function visibleCamera(samples, side, start = 0) {
  let last
  const flights = []
  for (const { time, [side]: frame } of samples) {
    const view = frame?.camera
    if (!view || view[3]) {
      last = undefined
      continue
    }
    const [x, y, k] = view
    if (last && x === last.x && y === last.y && k === last.k) continue
    const ms = Math.round((time + start) * 1000)
    const prior = flights.at(-1)
    if (!last || ms - prior.to > 250) {
      flights.push({ from: ms, to: ms, samples: 1 })
    } else {
      prior.to = ms
      prior.samples++
    }
    last = { x, y, k }
  }
  if (!flights.length) return null
  const moves = flights.filter((m) => m.samples > 1)
  const gaps = moves.slice(1).map((m, i) => m.from - moves[i].to)
  const median = (arr) => {
    const sorted = arr.slice().sort((a, b) => a - b)
    const n = sorted.length
    return n ? (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2 : null
  }
  return {
    segments: moves.length,
    medianDurationMs: median(moves.map((m) => m.to - m.from)),
    medianGapMs: median(gaps),
    shortestGapMs: gaps.length ? Math.min(...gaps) : null,
    underOneSecond: moves.slice(1).filter((_, i) => gaps[i] < 1000).map((m) => m.from),
    moves,
  }
}
