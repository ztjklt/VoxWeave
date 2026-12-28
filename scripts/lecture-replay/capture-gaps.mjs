// Read timestamp indexes only. A static renderer can legitimately submit no
// new frame for a while. These gaps measure capture cadence, not dropped frames.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { frameName } from './frame-store.mjs'

const sides = ['host', 'screen']
const round = (value) => Number(value.toFixed(4))

function lowerBound(length, before) {
  let lo = 0,
    hi = length
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (before(mid)) lo = mid + 1
    else hi = mid
  }
  return lo
}

function clockMap(clock) {
  if (!Array.isArray(clock) || clock.length < 2) throw Error('时钟至少需要两个锚点')
  for (const [i, row] of clock.entries()) {
    if (
      !Array.isArray(row) ||
      row.length !== 2 ||
      !row.every(Number.isFinite) ||
      (i && (row[0] <= clock[i - 1][0] || row[1] <= clock[i - 1][1]))
    ) {
      throw Error('时钟锚点非法或没有递增，行 ' + (i + 1))
    }
  }
  // Both axes use milliseconds. Interpolate only between observed anchors.
  return (value, axis) => {
    const j = lowerBound(clock.length, (i) => clock[i][axis] < value)
    if (clock[j]?.[axis] === value) return clock[j][1 - axis]
    if (!j || j === clock.length) throw Error('请求超出时钟覆盖范围')
    const a = clock[j - 1],
      b = clock[j]
    return a[1 - axis] + ((value - a[axis]) / (b[axis] - a[axis])) * (b[1 - axis] - a[1 - axis])
  }
}

function frameTimes(file) {
  const text = readFileSync(file, 'utf8')
  const lines = text.split('\n')
  const times = []
  for (const [i, line] of lines.entries()) {
    const cells = line.trimEnd().split('\t')
    const t = Number(cells[0])
    if (cells.length !== 2 || !cells[0].trim() || !Number.isFinite(t) || !frameName(cells[1])) {
      // A live append can end halfway through its last row.
      if (i === lines.length - 1) break
      throw Error(file + ' 无效帧索引，行 ' + (i + 1))
    }
    if (times.length && t <= times.at(-1)) throw Error(file + ' 帧时间未递增，行 ' + (i + 1))
    times.push(t)
  }
  return times
}

const frameIndex = (times, wall) => lowerBound(times.length, (i) => times[i] < wall)
function percentile(sorted, fraction) {
  const pos = (sorted.length - 1) * fraction
  const low = sorted[Math.floor(pos)]
  return round(low + (sorted[Math.ceil(pos)] - low) * (pos % 1))
}

function summarize(times, start, end, map) {
  const first = frameIndex(times, start),
    stop = frameIndex(times, end)
  const raw = [],
    gaps = []
  let previous = start,
    longest = 0,
    begin,
    finish,
    rawLongest = 0,
    rawEnd
  // Edge gaps are limited to the observed portion of the requested window.
  // Keep a fully silent window and never invent frames at its boundaries.
  for (let i = first; i <= stop; i++) {
    const next = i === stop ? end : times[i]
    const ms = next - previous
    if (ms > 0) gaps.push(ms)
    if (i > first && (i < stop || times[stop] === end)) {
      raw.push(ms)
      if (ms > rawLongest) {
        rawLongest = ms
        rawEnd = i
      }
    }
    if (ms > longest) {
      longest = ms
      begin = previous
      finish = next
    }
    previous = next
  }
  raw.sort((a, b) => a - b)
  const range = (a, b) => ({ fromSec: round(map(a, 0) / 1000), toSec: round(map(b, 0) / 1000) })
  return {
    frames: stop - first,
    captureHz: round(((stop - first) * 1000) / (end - start)),
    intervals: raw.length,
    p50Ms: raw.length ? percentile(raw, 0.5) : null,
    p95Ms: raw.length ? percentile(raw, 0.95) : null,
    maxMs: raw.length ? round(rawLongest) : null,
    over250ms: raw.filter((ms) => ms > 250).length,
    over500ms: raw.filter((ms) => ms > 500).length,
    longestGap: raw.length ? range(times[rawEnd - 1], times[rawEnd]) : null,
    includingEdges: {
      maxMs: round(longest),
      over250ms: gaps.filter((ms) => ms > 250).length,
      over500ms: gaps.filter((ms) => ms > 500).length,
      longestGap: {
        ...range(begin, finish),
        clippedStart: begin === start && times[first] !== start,
        clippedEnd: finish === end && times[stop] !== end,
      },
    },
  }
}

export function captureGaps(dir) {
  const read = (name) => JSON.parse(readFileSync(join(dir, name), 'utf8'))
  const clockFile = existsSync(join(dir, 'clock.json')) ? 'clock.json' : 'host.json'
  const clock = clockFile === 'clock.json' ? read(clockFile) : read(clockFile).clock
  const map = clockMap(clock)
  const metaFile = ['run.json', 'listen-mode.json'].find((f) => existsSync(join(dir, f)))
  const meta = metaFile && read(metaFile)
  const from = meta?.from != null ? meta.from * 1000 : Math.max(0, clock[0][1])
  const to = meta?.finish != null ? meta.finish * 1000 : clock.at(-1)[1]
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) throw Error('无效录像范围')
  const lo = Math.max(from, clock[0][1]),
    hi = Math.min(to, clock.at(-1)[1])
  const frames = Object.fromEntries(sides.map((side) => [side, frameTimes(join(dir, side, 'frames.tsv'))]))
  function windowStats(a, b) {
    const left = Math.max(a, lo),
      right = Math.min(b, hi)
    const result = { requestedSec: [a / 1000, b / 1000] }
    if (left >= right) return { ...result, coverage: 'none', observedSec: null, host: null, screen: null }
    const start = map(left, 1),
      end = map(right, 1)
    return {
      ...result,
      coverage: left === a && right === b ? 'full' : 'partial',
      observedSec: [left / 1000, right / 1000],
      wallDurationMs: round(end - start),
      ...Object.fromEntries(sides.map((side) => [side, summarize(frames[side], start, end, map)])),
    }
  }
  const firstSecond = Math.floor(lo / 1000)
  const perSecond = { firstSecond: hi > lo ? firstSecond : null, host: [], screen: [] }
  for (let s = firstSecond; s * 1000 < hi && hi > lo; s++) {
    const start = map(Math.max(lo, s * 1000), 1),
      end = map(Math.min(hi, (s + 1) * 1000), 1)
    for (const side of sides)
      perSecond[side].push(frameIndex(frames[side], end) - frameIndex(frames[side], start))
  }
  return {
    clockFile,
    units:
      '源时段和分秒计数均左闭右开。Hz 为帧数/覆盖墙钟秒数。间隔统计用两端均在覆盖区间内的相邻实帧（含右端点）；includingEdges 另计截到窗口边界的无帧时段。',
    all: windowStats(from, to),
    loss: windowStats(390000, 414000),
    promise: windowStats(490000, 509000),
    perSecond,
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw Error('用法: node scripts/lecture-replay/capture-gaps.mjs 录像目录')
    console.log(JSON.stringify(captureGaps(process.argv[2])))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
