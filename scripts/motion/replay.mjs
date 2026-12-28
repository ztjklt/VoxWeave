import { deliveryDir } from './live/delivery.mjs'
// node scripts/motion/replay.mjs          Full local recording, one private HTML.
// node scripts/motion/replay.mjs --take take-N    A completed live audition.
// node scripts/motion/replay.mjs --mic    Short smoke test under output/motion/.
// No lecture data, recordings or loader is added to a normal web or app build.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { clockLabel } from '../../src/listen.js'
import { narratedTimeline } from '../../src/lectureExamples.js'
import { measure } from './measure.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const local = join(root, 'output/motion')
const short = process.argv.includes('--mic')
const take =
  process.argv[2] === '--take' && /^take-[0-9]+$/u.test(process.argv[3]) && process.argv.length === 4
    ? join(root, 'output/liveart', process.argv[3])
    : null
assert.ok(take || process.argv.slice(2).every((arg) => arg === '--mic'), '仅接受 --mic 或 --take take-编号')
const source = join(root, 'output/盲测原声/整场复测/final/blind/source.webm')
const destination = take
  ? join(root, deliveryDir(), '原声实测·可定位回放.html')
  : short
    ? join(local, 'mic-replay.html')
    : join(root, 'release/画中有声/原声实测·全程回放.html')
const trace = JSON.parse(
  readFileSync(take ? join(take, 'input.json') : join(local, short ? 'mic.json' : 'full.json'), 'utf8'),
)
assert.equal(trace.events.at(-1)?.end, true, '请等待本机听写结束再生成回放')
const duration = Math.max(trace.events.at(-1).time, trace.received * 100)
if (take) {
  const audit = readFileSync(join(take, 'status.log'), 'utf8').trim().split('\n').map(JSON.parse)
  assert.ok(audit.at(-1).ok && audit.some((s) => s.ready && s.limit >= 599 && !s.clip))
}
const marker = '__LOCAL_MOTION_RECORDING_FLAC__'

// Only the local, no-hint worker produces this event format. Fail closed if
// a recording gains private rows or incremental rather than replacement text.
const timeline = trace.events
  .filter((event) => event.partial || event.final)
  .map((event) => {
    const { time: at, id, final, heard, partial, replace, speakerReview } = event
    assert.ok(
      !event.private &&
        !event.draft &&
        !event.withdrawn &&
        !event.review &&
        !event.imported &&
        !event.replayed &&
        !event.captionCheck &&
        !event.checking,
      '听写包含非公开事件',
    )
    assert.ok(id != null && (final ? !partial : replace === true))
    // A pending speaker attribution still terminates its draft. Carry the
    // original flag to both drafts() and the transcript, never approving it.
    assert.ok(!speakerReview || (final && ['short', 'change', 'restart'].includes(speakerReview)))
    const item = final
      ? { id, final, ...(heard && { heard }), ...(speakerReview && { speakerReview }) }
      : { id, partial, replace }
    return { at, item }
  })
// Keep the visual toggle available when using precomputed public revisions.
const quiet = measure(trace, false)
const maps = measure(trace).map(({ time: at, graph }, i) => {
  assert.equal(quiet[i].time, at)
  return { at, graph, withoutReactions: quiet[i].graph }
})
assert.ok(maps.length && timeline.at(-1).at < duration)
assert.deepEqual(
  maps.map((m) => m.at),
  timeline.filter((c) => c.item.final).map((c) => c.at),
)

// Chapter names contain no future transcript. Only the explicit full-map
// button or seeking forward changes the point in the original event stream.
const chapters = []
const interval = short ? 10000 : 60000
for (let at = 0; at < duration - 5000; at += interval) chapters.push([at, clockLabel(at / 1000)])
// Let the viewer jump to a published expression at its original final.
// No hints are supplied to either the recognizer or the stage director.
const seenExpressions = new Set()
for (const { at, graph } of maps) {
  const shot = graph.branches
    .flatMap((b) => b.groups.flatMap((g) => g.items))
    .find((p) => p.id === graph.activeId)?.performance
  if (!shot?.feeling || seenExpressions.has(shot.id)) continue
  seenExpressions.add(shot.id)
  const label = clockLabel(at / 1000)
  if (!chapters.some(([, name]) => name === label)) chapters.push([at, label])
}
chapters.sort((a, b) => a[0] - b[0])
const data = { kind: 'voice', timeline, maps, duration }
const info = {
  label: '林亦 · 原声实测',
  motionSession: true,
  subtitle: '本机听写回放',
  description: '林亦原声 · 本机听写回放',
  name: clockLabel(duration / 1000),
  audio: marker,
  chapters,
}

// Exercise both forward playback and backwards seeking before delivery.
const demo = narratedTimeline(data, info)
assert.equal(demo.timeline.length, timeline.length)
assert.deepEqual(
  demo.build(duration).records.map((r) => r.speakerReview),
  trace.events.filter((e) => e.final).map((e) => e.speakerReview),
)
// A prefix-only run must not need any later packet to get the same map.
for (const [at] of chapters) {
  const prefix = trace.events.filter((event) => event.time <= at)
  assert.deepEqual(demo.graphAt(at), measure({ ...trace, events: prefix }).at(-1)?.graph)
  const quietGraph = demo.graphAt(at, false)
  assert.deepEqual(quietGraph, quiet.findLast((frame) => frame.time <= at)?.graph)
  if (quietGraph) assert.ok(!JSON.stringify(quietGraph).includes('"feeling":'))
}
for (const at of [
  0,
  ...maps.flatMap((m) => [m.at - 1, m.at]),
  duration,
  ...chapters.map(([t]) => t).reverse(),
]) {
  const current = trace.events.filter((event) => event.final && event.time <= at)
  assert.deepEqual(
    demo.build(at).records.map((r) => r.text),
    current.map((e) => e.final),
  )
  assert.equal(demo.graphAt(at), maps[current.length - 1]?.graph)
}

const tmp = mkdtempSync(join(local, 'private-replay-'))
try {
  // Match listen.mjs down to the submitted 24 kHz mono samples. Its final
  // incomplete packet and 18 silent packets allow delayed finals to arrive.
  const pcm = (path) =>
    execFileSync(
      'ffmpeg',
      ['-nostdin', '-v', 'error', '-i', path, '-vn', '-ar', '24000', '-ac', '1', '-f', 's16le', 'pipe:1'],
      { maxBuffer: 80 * 1024 * 1024 },
    )
  const raw = pcm(source)
  const packetBytes = 4800
  const sent = trace.received - 18
  if (!short) assert.equal(Math.ceil(raw.length / packetBytes), sent, '整场音轨长度与本机听写不一致')
  const samples = Buffer.alloc(duration * 48)
  raw.copy(samples, 0, 0, Math.min(raw.length, sent * packetBytes))
  const track = join(tmp, 'speech.flac')
  const format = ['-f', 's16le', '-ar', '24000', '-ac', '1', '-i', 'pipe:0']
  const flac = ['-map_metadata', '-1', '-c:a', 'flac', track]
  execFileSync('ffmpeg', ['-nostdin', '-v', 'error', ...format, ...flac], { input: samples })
  assert.ok(pcm(track).equals(samples), '回放音轨与输入样本不一致')

  // This Vite build alone supplies a static example in the existing voice
  // slot. The ordinary entry, the signed app and their data sources stay
  // unchanged. No URL, arbitrary file path, DOM data or message is accepted.
  await build({
    configFile: false,
    root,
    logLevel: 'error',
    build: { outDir: join(tmp, 'dist'), emptyOutDir: false },
    plugins: [
      {
        name: 'private-motion-replay',
        enforce: 'pre',
        resolveId(id) {
          if (id === './lectureExamples.js') return '\0private-motion-replay'
        },
        load(id) {
          if (id !== '\0private-motion-replay') return
          return [
            'import { narratedTimeline } from "/src/lectureExamples.js"',
            'const demo = narratedTimeline(' + JSON.stringify(data) + ',' + JSON.stringify(info) + ')',
            'export const lectureExamples = new Map([[demo.kind, demo]])',
          ].join('\n')
        },
      },
    ],
  })
  // Run the normal packager against a temporary project, never the public
  // release tree. Only the completed private HTML is moved out of it.
  mkdirSync(join(tmp, 'scripts'))
  for (const name of ['src', 'node_modules']) symlinkSync(join(root, name), join(tmp, name))
  const packager = join(tmp, 'scripts/standalone.mjs')
  copyFileSync(join(root, 'scripts/standalone.mjs'), packager)
  execFileSync(process.execPath, [packager, '--motion-only'], { cwd: tmp })
  const bundled = readFileSync(join(tmp, 'release/画中有声/织语·画中有声.html'), 'utf8')
  assert.equal(bundled.split(marker).length, 2)
  assert.ok(bundled.includes('data-start="album"') && !bundled.includes('/assets/'))
  const html = bundled
    .replace('data-start="album"', 'data-start="voice"')
    .replace(/<title>[^<]*<\/title>/, '<title>织语 · 林亦原声实测 · 本机听写回放</title>')
    .replace(
      '<head>',
      '<head><meta http-equiv="Content-Security-Policy" content="connect-src \'none\'; media-src data: blob:">',
    )
    .replace(marker, () => 'data:audio/flac;base64,' + readFileSync(track).toString('base64'))
  const output = join(tmp, 'private.html')
  writeFileSync(output, html, { mode: 0o600 })
  mkdirSync(dirname(destination), { recursive: true })
  renameSync(output, destination)
  console.log({
    destination,
    duration,
    chapters: chapters.length,
    partials: timeline.length - maps.length,
    finals: maps.length,
    pendingSpeakers: timeline.filter(({ item }) => item.speakerReview).length,
    bytes: Buffer.byteLength(html),
  })
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
