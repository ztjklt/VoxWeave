// The application draws these at the current map scale. These small loops are
// for importing into a prepared document when a different spoken cue is wanted.
import { art } from '../../src/motion/spread.js'
import { createCanvas } from '@napi-rs/canvas'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import { mkdirSync, statSync } from 'node:fs'
import { maxImageData } from '../../src/presentation.js'
import assert from 'node:assert/strict'

const out = 'release/画中有声/可导入的动图'
mkdirSync(out, { recursive: true })
const shots = [
  ['workshop', '机械小助手', 5.2],
  ['garden', '山茶花', 10],
  ['river', '湖上的小船', 12],
  ['cinema', '放映机', 6],
  ['orbit', '数据星球', 8],
]
const fps = 12,
  w = 384,
  h = 320
let total = 0
for (const [kind, name, seconds] of shots) {
  const c = createCanvas(w, h)
  const g = c.getContext('2d')
  const file = join(out, name + '.gif')
  const filter =
    'split[x][y];[x]palettegen=max_colors=160:reserve_transparent=1[p];[y][p]paletteuse=alpha_threshold=93:dither=bayer:bayer_scale=4:diff_mode=rectangle'
  const job = spawn(
    'ffmpeg',
    [
      '-v',
      'error',
      '-y',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      w + 'x' + h,
      '-framerate',
      String(fps),
      '-i',
      'pipe:0',
      '-filter_complex',
      filter,
      '-loop',
      '0',
      file,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  )
  const done = once(job, 'close')
  for (let i = 0; i < Math.round(fps * seconds); i++) {
    g.clearRect(0, 0, w, h)
    g.save()
    g.scale(w / 480, h / 400)
    art[kind](g, { time: i / fps, still: false, level: 0.09 })
    g.restore()
    if (!job.stdin.write(Buffer.from(g.getImageData(0, 0, w, h).data))) await once(job.stdin, 'drain')
  }
  job.stdin.end()
  assert.equal((await done)[0], 0)
  const bytes = statSync(file).size
  total += 4 * Math.ceil(bytes / 3) + 22
  console.log(name, bytes)
}
assert.ok(total < maxImageData, '整组图片未能装进一份备用文档')
