// Export one unaltered application window and its input audio. No browser,
// transcript, artwork, labels or other source of timing enters the render.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { frameBytes, frameName } from './frame-store.mjs'

const [folder, side, target] = process.argv.slice(2)
assert.ok(
  folder && ['host', 'screen'].includes(side) && target?.endsWith('.mp4'),
  '用法：node scripts/lecture-replay/encode-listen-only.mjs <录制目录> <host|screen> <输出.mp4>',
)
assert.ok(!existsSync(target), '输出文件已经存在')
const audio = readdirSync(folder).filter((name) => /^source\.[a-z0-9]+$/iu.test(name))
assert.equal(audio.length, 1, '请保留唯一的 source 音源')
const source = resolve(folder, audio[0])
const { from, spokenUntil, finish, hash } = JSON.parse(readFileSync(join(folder, 'run.json')))
assert.ok(
  [from, spokenUntil, finish].every(Number.isFinite) &&
    from >= 0 &&
    from < spokenUntil &&
    spokenUntil <= finish,
)
assert.equal(createHash('sha256').update(readFileSync(source)).digest('hex'), hash, '录制音源不匹配')
const { clock } = JSON.parse(readFileSync(join(folder, 'host.json')))
assert.ok(
  clock.length >= 2 && clock[0][1] <= from * 1000 && clock.at(-1)[1] >= finish * 1000,
  '音频时钟不完整',
)
for (const [i, [wall, media]] of clock.entries()) {
  assert.ok(Number.isFinite(wall) && Number.isFinite(media))
  if (i) assert.ok(wall >= clock[i - 1][0] && media > clock[i - 1][1], '音频时钟倒退')
}
const dir = join(folder, side)
const frames = readFileSync(join(dir, 'frames.tsv'), 'utf8')
  .trim()
  .split('\n')
  .map((row) => {
    const [at, name] = row.split('\t')
    assert.ok(Number.isFinite(+at) && frameName(name), '录制帧索引异常')
    return { at: +at, name }
  })
for (let i = 1; i < frames.length; i++) assert.ok(frames[i - 1].at < frames[i].at, '录像时间倒退')

const hz = 30
const count = Math.ceil((finish - from) * hz - 1e-8)
const duration = count / hz

// Interpolate the sampled Web Audio clock to obtain the wall time at each
// presentation tick. A stall keeps the preceding frame on screen, and
// speech can never reveal a later frame before the time it was captured.
function* pictures() {
  let k = 0,
    index = -1,
    previous,
    bytes
  for (let i = 0; i < count; i++) {
    const ms = (from + i / hz) * 1000
    while (k + 2 < clock.length && clock[k + 1][1] <= ms) k++
    const [a, x] = clock[k],
      [b, y] = clock[k + 1]
    const at = a + ((ms - x) * (b - a)) / (y - x)
    while (index + 1 < frames.length && frames[index + 1].at <= at) index++
    assert.ok(index >= 0, '缺少收音前的首帧')
    if (previous !== index) {
      bytes = frameBytes(dir, frames[index].name)
      previous = index
    }
    yield bytes
  }
}

const hardware = ['-c:v', 'h264_videotoolbox', '-allow_sw', '0', '-realtime', '1', '-b:v', '5M']
const software = ['-c:v', 'libx264', '-threads', '6', '-preset', 'veryfast', '-crf', '17']
mkdirSync(dirname(target), { recursive: true })
const temp = mkdtempSync(join(dirname(target), '.listen-'))
const film = join(temp, 'recording.mp4')
async function encode(codec) {
  const child = spawn(
    'ffmpeg',
    [
      '-v',
      'error',
      '-nostdin',
      '-y',
      '-xerror',
      '-threads',
      '4',
      '-f',
      'mjpeg',
      '-framerate',
      String(hz),
      '-i',
      'pipe:0',
      '-i',
      source,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-map_metadata',
      '-1',
      '-map_chapters',
      '-1',
      '-vf',
      'setsar=1,scale=iw:ih:in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
      ...codec,
      '-g',
      String(2 * hz),
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-af',
      'atrim=start=' + from + ':end=' + spokenUntil + ',asetpts=PTS-STARTPTS,apad=whole_dur=' + duration,
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-movflags',
      '+faststart',
      film,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  )
  // Wait for the old writer to close before a retry uses the same file.
  const [ended, feed] = await Promise.allSettled([once(child, 'close'), pipeline(pictures(), child.stdin)])
  if (ended.status === 'rejected') throw ended.reason
  if (feed.status === 'rejected') throw feed.reason
  const [code] = ended.value
  if (code !== 0) throw Object.assign(new Error('ffmpeg 编码失败'), { code: 'EENCODE' })
}

try {
  if (process.platform === 'darwin' && process.env.ZHIYU_FILM_ENCODER !== 'libx264') {
    try {
      await encode(hardware)
    } catch (error) {
      if (!['EENCODE', 'EPIPE', 'ERR_STREAM_PREMATURE_CLOSE', 'ECONNRESET'].includes(error.code)) throw error
      console.warn('硬件编码未完成，改用 libx264')
      await encode(software)
    }
  } else await encode(software)
  const { streams } = JSON.parse(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_name,nb_frames,duration,start_time,width,height',
      '-of',
      'json',
      film,
    ]),
  )
  const [video, sound] = streams
  assert.equal(streams.length, 2)
  assert.equal(video.codec_name, 'h264')
  assert.equal(sound.codec_name, 'aac')
  assert.equal(+video.nb_frames, count)
  for (const stream of streams) {
    assert.ok(Math.abs(+stream.start_time) < 1 / hz)
    assert.ok(Math.abs(+stream.duration - duration) < 1 / hz, '成片轨道时长不符')
  }
  // Both names are on the target volume. A racing second export cannot
  // replace a result that appeared during compression.
  linkSync(film, target)
  console.log(target, video.width + '×' + video.height, count, '帧', duration, '秒')
} finally {
  rmSync(temp, { recursive: true, force: true })
}
