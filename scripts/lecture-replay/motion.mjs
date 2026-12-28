// Estimate flights from actual changes in each canvas transform. Treat over
// 250 ms without a change as a pause. Do not count isolated resize samples.

import fs from 'node:fs'
const dir =
  (process.env.ZHIYU_REPLAY_ROOT || 'output/原声随讲复测') + '/' + (process.argv[2] || '笔绘终版') + '/'
const read = (f) => JSON.parse(fs.readFileSync(dir + f + '.json'))
const [h, s] = fs.existsSync(dir + 'run.json') ? [read('host'), read('screen')] : read('checkpoint')
const clock = h.clock
function time(now) {
  const i = Math.min(
    clock.length - 2,
    Math.max(
      0,
      clock.findLastIndex((pair) => pair[0] <= now),
    ),
  )
  const [x, a] = clock[i],
    [y, b] = clock[i + 1]
  return (a + ((b - a) * (now - x)) / (y - x)) / 1000
}
for (const [which, tab, W, H] of [
  ['host', h, 1380, 900],
  ['screen', s, 1440, 900],
]) {
  const shots = []
  let last
  for (const [ts, x, y, k, covered] of tab.moves) {
    // The map can recenter behind a stationary reading card.
    if (covered) {
      last = null
      continue
    }
    const t = time(ts)
    const p = shots.at(-1)
    if (!p || !last || t - p.end > 0.25)
      shots.push({ t, end: t, start: k, low: k, high: k, n: 1, jump: 0, dt: 0 })
    else {
      const [before, a, b, r] = last
      const dist = Math.hypot(x + ((W / 2 - a) * k) / r - W / 2, y + ((H / 2 - b) * k) / r - H / 2)
      p.n++
      p.end = t
      p.low = Math.min(k, p.low)
      p.high = Math.max(k, p.high)
      if (dist > p.jump) {
        p.jump = dist
        p.dt = t - before
      }
    }
    last = [t, x, y, k]
  }
  const moves = shots.filter((p) => p.n > 1)
  const round = (n) => (Number.isFinite(n) ? +n.toFixed(3) : null)
  const median = (sorted) =>
    round((sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2)
  const durations = moves.map((p) => p.end - p.t).sort((a, b) => a - b)
  const gaps = moves
    .slice(1)
    .map((p, i) => p.t - moves[i].end)
    .sort((a, b) => a - b)
  const result = {
    segments: moves.length,
    median: median(durations),
    max: round(durations.at(-1)),
    smallGaps: gaps.filter((g) => g < 1).length,
    shortest: round(gaps[0]),
    medianGap: median(gaps),
    total: round(durations.reduce((x, y) => x + y, 0)),
  }
  console.log(which, result)
  if (process.argv[3] && which === 'screen')
    console.log(
      moves
        .filter((p) => p.t > +process.argv[3] && p.t < +process.argv[3] + 40)
        .map((p) => [p.t, p.end, p.low, p.high, p.jump, p.dt].map(round)),
    )
  if (fs.existsSync(dir + 'run.json'))
    fs.writeFileSync(dir + which + '-camera.json', JSON.stringify({ result, moves }, null, 2))
}
