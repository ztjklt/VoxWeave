// Side by side for review only. The two untouched recordings remain separate.
import { createCanvas } from '@napi-rs/canvas'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const [before, after, output] = process.argv.slice(2)
if (!before || !after || !output) throw Error('Pass two recording folders followed by an output .mp4')
function inspect(dir) {
  const data = readFileSync(join(dir, 'events.ndjson'), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  const event = (name) => data.find((e) => e.capture === name)
  const { leadMs, width, height, fps } = event('start')
  assert.ok(event('done') && event('end').samples >= 40 * 24000)
  return { leadMs, width, height, fps }
}
const first = inspect(before)
assert.deepEqual(first, inspect(after))
assert.equal(first.fps, 30)
const bar = createCanvas(1920, 94)
const ctx = bar.getContext('2d')
ctx.fillStyle = '#193d37'
ctx.fillRect(0, 0, 1920, 94)
ctx.textBaseline = 'middle'
for (const [i, name] of ['调整前', '调整后'].entries()) {
  const x = 960 * i + 40
  ctx.font = 'bold 34px "Songti SC"'
  ctx.fillStyle = '#fff9e9'
  ctx.fillText(name, x, 48)
  ctx.font = '21px "Heiti SC"'
  ctx.fillStyle = '#d5e3d6'
  ctx.fillText('织语    /    同一段原声    ·    实时录屏', x + 155, 49)
  ctx.fillStyle = i ? '#ffa573' : '#acc4bd'
  ctx.fillRect(x, 84, 102, 4)
}
ctx.fillStyle = '#71938c'
ctx.fillRect(959, 20, 2, 54)
const args = [
  '-nostdin',
  '-v',
  'error',
  '-n',
  '-i',
  join(before, 'product.mp4'),
  '-i',
  join(after, 'product.mp4'),
  '-f',
  'image2pipe',
  '-c:v',
  'png',
  '-i',
  'pipe:0',
  '-filter_complex',
  '[0:v]scale=960:600:flags=lanczos[l];[1:v]scale=960:600:flags=lanczos[r];' +
    '[l][r]hstack,drawbox=x=959:y=0:w=2:h=600:color=0x6d887e@0.38:t=fill,pad=1920:694:0:94[base];' +
    '[base][2:v]overlay=0:0:eof_action=repeat,format=yuv420p[out]',
  '-map',
  '[out]',
  '-map',
  '1:a:0',
  '-t',
  '40',
  '-map_metadata',
  '-1',
  '-c:v',
  'libx264',
  '-crf',
  '16',
  '-preset',
  'veryfast',
  '-threads',
  '4',
  '-c:a',
  'copy',
  '-movflags',
  '+faststart',
  output,
]
execFileSync('ffmpeg', args, { input: bar.toBuffer('image/png') })
