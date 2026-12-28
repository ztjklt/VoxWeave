// Preserve real presentation timestamps by holding a frame until the next
// sample. Do not synthesize tween frames or edit the camera's pauses.
import { readdirSync, readFileSync } from 'node:fs'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const root = 'output/album/capture'
const index = Number(process.argv[2] || 0)
const dir = join(
  root,
  readdirSync(root)
    .filter((n) => n.startsWith('take-'))
    .sort()[index],
)
const logs = readFileSync(join(root, 'sessions.log'), 'utf8')
  .trim()
  .split('\n')
  .map((s) => JSON.parse(s))
const record = logs.findLast((l) => l.dir?.endsWith(dir) && l.count)
assert.ok(record, '等待试讲结束')
const demo = record.which === 0
const file = demo ? 'public/art/album-talk.mp3' : 'output/盲测原声/整场复测/final/blind/source.webm'
const destination = 'release/画中有声/' + (demo ? '春天的来信·连续试讲' : '林亦原声·回放实录') + '.mp4'
const duration = demo ? 51.24 : Math.min(record.seconds, 56)
const frames = readdirSync(dir)
  .filter((f) => f.endsWith('.jpg'))
  .sort()
const period = Math.round(duration * 30)
const gaps = frames.slice(1).map((n, i) => parseInt(n) - parseInt(frames[i]))
console.log({
  frames: frames.length,
  period,
  largestGap: Math.max(...gaps),
  begin: record.start,
  seconds: duration,
})
assert.ok(frames.length > period * 0.35 && parseInt(frames[0]) < 14 && parseInt(frames.at(-1)) > period - 18)
const ff = spawn(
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
    '-c:v',
    'mjpeg',
    '-i',
    'pipe:0',
    '-ss',
    String(record.start),
    '-i',
    file,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    '-vf',
    'scale=1280:800:in_range=full:out_range=tv:flags=lanczos,format=yuv420p',
    '-c:v',
    'libx264',
    '-crf',
    '17',
    '-threads',
    '5',
    '-preset',
    'veryfast',
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    '-t',
    String(duration),
    '-movflags',
    '+faststart',
    destination,
  ],
  { stdio: ['pipe', 'ignore', 'inherit'] },
)
const done = once(ff, 'close')
let pos = 0,
  buffer,
  key
for (let n = 0; n < period; n++) {
  while (pos + 1 < frames.length && parseInt(frames[pos + 1]) <= n) pos++
  if (key !== frames[pos]) {
    key = frames[pos]
    buffer = readFileSync(join(dir, key))
  }
  if (!ff.stdin.write(buffer)) await once(ff.stdin, 'drain')
}
ff.stdin.end()
assert.equal((await done)[0], 0)
execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', '-i', destination, '-f', 'null', '-'])
console.log(destination)
