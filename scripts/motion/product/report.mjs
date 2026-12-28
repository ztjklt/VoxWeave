// Aggregate time-stamped, content-free observations from the offscreen desktop.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = process.argv[2]
if (!dir) throw Error('Pass a product recording directory')
const events = readFileSync(join(dir, 'events.ndjson'), 'utf8')
  .trim()
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line))
const by = (name) => events.filter((e) => e.event === name)
const asr = by('asr')
const finals = asr.filter((e) => e.final)
const frames = by('result').at(-1) || by('audio').at(-1)
const camera = by('camera').filter((e) => e.focus)
const api = by('api'),
  outline = api.filter((e) => e.action === 'outline')
const graphs = by('graph').filter((e) => e.points)
const screens = by('screen')
const maxTime = events.find((e) => e.capture === 'end')?.captureMs || events.at(-1)?.captureMs || 0
const millis = (type, key) => type.find(key)?.captureMs ?? null
const aggregate = (series, prop) => series.reduce((n, row) => n + (row[prop] || 0), 0)
const counts = (list, key) => {
  const tally = {}
  for (const row of list) if (row[key]) tally[row[key]] = (tally[row[key]] || 0) + 1
  return tally
}
const percentiles = (series, key) => {
  const sorted = series
    .map((e) => e[key])
    .filter(Number.isFinite)
    .sort((a, b) => a - b)
  const p = (q) => sorted[Math.ceil(q * sorted.length) - 1] ?? null
  return { median: p(0.5), p95: p(0.95), max: p(1) }
}
const activeTime = (list, condition) =>
  list.reduce(
    (total, row, i) =>
      total +
      (condition(row)
        ? Math.max(0, Math.min(maxTime, list[i + 1]?.captureMs ?? maxTime) - row.captureMs)
        : 0),
    0,
  )
const last = graphs.at(-1) || {}
const changes = camera.filter((e, i) => e.focus !== camera[i - 1]?.focus)
const previews = screens.filter((e, i) => e.livePicture && e.livePicture !== screens[i - 1]?.livePicture)
const settled = events.find((e) => e.capture === 'finish')
function intervals(rows) {
  const marks = [0, ...rows.map((e) => e.captureMs).filter((t) => t > 0 && t < maxTime), maxTime]
  const periods = marks.slice(1).map((to, i) => ({ from: marks[i], to, ms: to - marks[i] }))
  return {
    ...percentiles(periods, 'ms'),
    over15s: periods.filter((p) => p.ms >= 15000).length,
    slowest: periods.sort((a, b) => b.ms - a.ms).slice(0, 3),
  }
}
const transitions = screens.filter((e, i) => e.livePicture !== screens[i - 1]?.livePicture)
const layout = screens.filter((e, i) => e.narration !== screens[i - 1]?.narration)
const afterFirst = graphs[0]?.captureMs ?? maxTime
const unmarkedMs = layout.reduce(
  (sum, e, i) =>
    sum +
    (e.narration === false
      ? Math.max(
          0,
          Math.min(maxTime, layout[i + 1]?.captureMs ?? maxTime) - Math.max(e.captureMs, afterFirst),
        )
      : 0),
  0,
)
const result = {
  complete: !!events.find((e) => e.capture === 'done') && !!frames?.complete && !by('incomplete').length,
  incomplete: by('incomplete').at(-1),
  audioMs: frames?.audioMs,
  sentSeconds: (frames?.sentFrames || 0) / 10,
  videoMs: settled?.captureMs,
  frames: settled?.frames,
  images: settled?.images,
  gaps: frames?.gaps,
  gapMs: frames?.gapMs,
  partials: frames?.partials,
  finals: finals.length,
  finalCharacters: aggregate(finals, 'characters'),
  finalIntervalsMs: intervals(finals),
  captions: frames?.captions,
  firstMs: {
    caption: millis(screens, (e) => e.caption),
    illustration: millis(screens, (e) => e.plate),
    final: finals[0]?.captureMs,
    request: by('sent')[0]?.captureMs,
    model: outline[0]?.captureMs,
    points: graphs[0]?.captureMs,
  },
  longestFinalMs: percentiles(
    finals.map((e, i) => ({ gap: e.captureMs - (finals[i - 1]?.captureMs || 0) })),
    'gap',
  ).max,
  asrAudioDeltaMs: percentiles(finals, 'lagMs'),
  outlineMs: percentiles(outline, 'durationMs'),
  actions: counts(api, 'action'),
  status: counts(api, 'status'),
  writers: counts(outline, 'writerModel'),
  warnings: api.filter((e) => e.warning).length,
  warningMs: api.filter((e) => e.warning).map((e) => e.captureMs),
  failed: frames?.failedRequests,
  callsInFlight: frames?.pending,
  turnsSent: aggregate(by('sent'), 'turns'),
  repairs: by('sent').filter((e) => e.repair).length,
  merged: by('sent').filter((e) => e.turns > 1).length,
  visualCues: aggregate(outline, 'visualCues'),
  accepted: aggregate(outline, 'accepted'),
  rejected: aggregate(outline, 'rejected'),
  graph: {
    branches: last.branches,
    groups: last.groups,
    points: last.points,
    links: last.links,
    images: last.images,
    performances: last.performances,
  },
  focusChanges: changes.length,
  focusIntervalsMs: intervals(changes),
  focusTypes: counts(changes, 'actor'),
  unmarkedMs,
  focusArt: counts(changes, 'picture'),
  previews: counts(previews, 'livePicture'),
  previewStarts: previews.length,
  consecutivePreviewReuses: previews.filter((row, i) => row.livePicture === previews[i - 1]?.livePicture)
    .length,
  previewTransitionCount: transitions.length,
  captionMs: activeTime(screens, (e) => e.caption),
  plateMs: activeTime(screens, (e) => e.plate),
  inkDisabledMs: activeTime(screens, (e) => e.inkStage === false),
}
if (process.argv.includes('--brief')) {
  const {
    audioMs,
    sentSeconds,
    gaps,
    partials,
    finals,
    captions,
    actions,
    status,
    warnings,
    failed,
    callsInFlight,
    turnsSent,
    visualCues,
    graph,
    focusChanges,
    inkDisabledMs,
    outlineMs,
  } = result
  console.log(
    JSON.stringify({
      audioMs,
      sentSeconds,
      gaps,
      partials,
      finals,
      captions,
      actions,
      status,
      warnings,
      failed,
      callsInFlight,
      turnsSent,
      visualCues,
      graph,
      focusChanges,
      inkDisabledMs,
      outlineMs,
    }),
  )
} else console.log(JSON.stringify(result, null, 2))
