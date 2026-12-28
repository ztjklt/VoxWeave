import { deliveryDir } from './delivery.mjs'
// Encode this window's uncut output in the order painted. Preserve the
// realtime clock, including pauses, a slow paint, or a delayed ASR final.
import { readdirSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
const dir = process.argv[2]
const seconds = Number(process.argv[3])
const local = 'output/盲测原声/整场复测/final/blind/source.webm'
const status = () => readFileSync(join(dir, 'status.log'), 'utf8').trim().split('\n').map(JSON.parse)
const ready = status().find((s) => s.ready)
assert.ok(ready?.limit >= 599 && !ready.clip && status().some((s) => s.start))
const release = deliveryDir(process.argv.includes('--verified') ? '随讲成画·复测' : '随讲成画')
mkdirSync(release, { recursive: true })
const tmp = join(dir, seconds ? 'preview.mp4' : 'delivery.mp4')
const file = join(release, seconds ? '开场连续试录.mp4' : '林亦原声·全程实时画布.mp4')
const job = spawn(
  'ffmpeg',
  [
    '-nostdin',
    '-v',
    'error',
    '-y',
    '-f',
    'image2pipe',
    '-framerate',
    '30',
    '-threads',
    '2',
    '-c:v',
    'mjpeg',
    '-i',
    'pipe:0',
    '-i',
    local,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    '-map_metadata',
    '-1',
    '-vf',
    'scale=1440:900:in_range=full:out_range=tv:flags=lanczos,format=yuv420p',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '17',
    '-threads',
    '3',
    '-g',
    '60',
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    '-af',
    'apad',
    '-shortest',
    '-movflags',
    '+faststart',
    tmp,
  ],
  { stdio: ['pipe', 'ignore', 'inherit'] },
)
const closed = once(job, 'close')
let period = seconds ? Math.round(30 * seconds) : Infinity,
  pos = 0,
  last = -1,
  buf,
  count = 0,
  gap = 0,
  stalls = []
const started = Date.now()
while (pos < period) {
  const logs = status()
  assert.ok(!logs.some((l) => l.error || l.ok === false), '投影窗口报错')
  const stop = logs.find((s) => s.ok)
  if (stop && !seconds) period = Math.round(30 * stop.duration)
  const stamps = readdirSync(dir)
    .filter((n) => n.endsWith('.jpg'))
    .map((n) => parseInt(n))
    .filter((n) => n >= pos)
    .sort((a, b) => a - b)
  const until = stop ? period : Math.min(period, Number(stamps.at(-1) ?? 0) - 30)
  assert.ok(Date.now() - started < 770000, '采样超时')
  if (until <= pos) {
    await sleep(940)
    continue
  }
  let ptr = 0
  while (pos < until) {
    if (stamps[ptr] === pos) {
      if (last >= 0) {
        gap = Math.max(gap, pos - last)
        if (pos - last >= 9) stalls.push([last / 30, (pos - last) / 30])
      }
      last = pos
      buf = readFileSync(join(dir, String(pos).padStart(5, '0') + '.jpg'))
      ptr++
      count++
    }
    assert.ok(buf)
    if (!job.stdin.write(buf)) await once(job.stdin, 'drain')
    pos++
    if (pos % 900 === 0) console.log({ at: pos / 30, count, gap })
  }
}
job.stdin.end()
assert.equal((await closed)[0], 0)
const metrics = { period, count, gap, stalls, seconds: period / 30, average: (count * 30) / period }
writeFileSync(join(dir, seconds ? 'preview.json' : 'capture.json'), JSON.stringify(metrics, null, 2))
console.log(metrics)
assert.ok(count > period * 0.4)
if (!seconds) {
  const trace = JSON.parse(readFileSync(join(dir, 'input.json')))
  assert.equal(trace.hints, '')
  assert.ok(trace.events.at(-1)?.end && trace.events.at(-1).time < (period * 1000) / 30)
  const samples = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', local, '-ar', '24000', '-ac', '1', '-f', 's16le', 'pipe:1'],
    { maxBuffer: 48e6 },
  )
  assert.equal(Math.ceil(samples.length / 4800) + 18, trace.received)
}
execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', '-i', tmp, '-f', 'null', '-'])
renameSync(tmp, file)
console.log(file)
