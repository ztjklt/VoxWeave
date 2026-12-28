// Same clock for both Chrome surfaces. Each canvas stays at native resolution.
// Keep the latest observed frame at every tick, even if one side is stationary.
import { basename, join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, existsSync, renameSync, unlinkSync, readdirSync, statfsSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { nativeFrame } from './frame-size.mjs'
import { frameBytes, frameFile, frameName, frameUrl } from './frame-store.mjs'
const name = process.argv[2] || '复录'
const folder = resolve(process.env.ZHIYU_REPLAY_ROOT || 'output/原声随讲复测', name)
const spans = join(folder, 'films')
const out = resolve('previews/原声随讲')
const modeFile = join(folder, 'listen-mode.json')
const captureError = join(folder, 'capture-error.json')
// The encoder can be started before the app. The recorder owns creation
// of its fresh lecture directory and publishes the mode before any frames.
if (basename(folder) === 'lecture') {
  const deadline = Date.now() + 180000
  while (
    !existsSync(modeFile) &&
    !existsSync(join(folder, 'run.json')) &&
    !existsSync(join(folder, 'clock.json'))
  ) {
    assert.ok(!existsSync(captureError), '整讲采集失败，请查看 ' + captureError)
    assert.ok(Date.now() < deadline, '等待整讲采集启动超时')
    await sleep(500)
  }
}
const full = existsSync(modeFile) && JSON.parse(readFileSync(modeFile))
const deferUntilDone = full && process.env.ZHIYU_PRIORITIZE_CAPTURE === 'storage'
if (full) {
  assert.ok(full.kind === 'lecture' && full.mac && full.listen && full.from === 0)
  writeFileSync(join(folder, 'encoder.json'), JSON.stringify({ pid: process.pid, deferUntilDone }), { flag: 'wx' })
  process.on('uncaughtExceptionMonitor', (error) => {
    writeFileSync(join(folder, 'encode-error.json'), JSON.stringify({ error: String(error) }))
  })
  process.on('exit', (code) => {
    if (code && !existsSync(join(folder, 'encode-error.json')))
      writeFileSync(join(folder, 'encode-error.json'), JSON.stringify({ exit: code }))
    unlinkSync(join(folder, 'encoder.json'))
  })
}
mkdirSync(spans, { recursive: true })
if (name === '复录') mkdirSync(out, { recursive: true })
const header = join(folder, 'header.png'),
  hz = 30,
  block = 30000
// Leave CPU time for the live recognizer and speaker model on a Mac
// recording both windows. Keep the portable encoder as the default.
const codec = process.env.ZHIYU_FILM_ENCODER || 'libx264'
assert.ok(codec === 'libx264' || (codec === 'videotoolbox' && process.platform === 'darwin'))
const encoding = codec === 'videotoolbox'
  ? ['-c:v', 'h264_videotoolbox', '-allow_sw', '0', '-realtime', '1', '-q:v', '64']
  : ['-threads', '4', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18']
const codecFile = join(spans, 'codec.json')
if (existsSync(codecFile)) assert.deepEqual(JSON.parse(readFileSync(codecFile, 'utf8')), encoding)
else {
  assert.ok(!readdirSync(spans).some((name) => /^span-\d+\.mp4$/u.test(name)), '旧分段缺少编码参数，请另用新的录制目录')
  if (codec === 'videotoolbox')
    shell('-f', 'lavfi', '-i', 'color=size=2824x976:rate=30', '-frames:v', '1', ...encoding,
      '-pix_fmt', 'yuv420p', '-g', '60', '-f', 'null', '-')
  writeFileSync(codecFile, JSON.stringify(encoding), { flag: 'wx' })
}
const read = (f) => readFileSync(join(folder, f), 'utf8')
const recorded = existsSync(join(folder, 'run.json')) ? JSON.parse(read('run.json')) : full
const from = Number(process.argv[3] ?? (recorded?.listen ? recorded.from : 0))
if (recorded?.listen) {
  assert.equal(from, recorded.from)
  assert.equal(
    createHash('sha256')
      .update(readFileSync(join(folder, 'source.mp3')))
      .digest('hex'),
    recorded.hash,
  )
}
function shell(...args) {
  return execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], {
    stdio: 'inherit',
  })
}
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 2824, height: 76 } })
  await page.setContent(`<!doctype html><html lang="zh-CN"><style>
 *{box-sizing:border-box}body{margin:0;display:flex;background:#143d35;color:#fffcf1;font:500 24px/1 'PingFang SC',sans-serif}
 header{width:1380px;display:flex;align-items:center;height:76px;padding:0 31px;gap:19px}
 header+header{margin-left:4px;width:1440px;background:#19342e}
 strong{font-size:28px;letter-spacing:1px;font-weight:600}
 span{color:#b8d5ca;padding-left:20px;font-size:22px;border-left:1px solid #568077}
 svg{width:34px;height:34px;color:#e9bd81;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
 i{margin-left:auto;font-style:normal;font-size:22px;font-weight:400;letter-spacing:.7px;color:#f0ead9}
 </style><header><svg viewBox="0 0 32 32"><rect x="2" y="5" width="28" height="22" rx="3"/><path d="M20 5v22M23 11h4m-4 5h4m-4 5h3M6 14v4m5-8v12m5-9v6"/></svg><strong>讲者端</strong><span>画布与实时转写</span><i>织语　/　原声回放　1×</i></header>
 <header><svg viewBox="0 0 32 32"><rect x="2" y="4" width="28" height="19" rx="3"/><path d="M16 23v5m-7 0h14M10 11h4v5m8-5h-4v5"/></svg><strong>独立大屏</strong><span>观众画面</span><i>李文洁　《一座城市的发展方向，谁说了算？》</i></header>`)
  if (recorded?.mac) {
    await page
      .locator('header')
      .first()
      .locator('span')
      .evaluate((el, listen) => {
        el.textContent = 'macOS 试用版'
        el.nextElementSibling.textContent = listen ? '本机离线听写 · 1×' : '原声与历史听写　/　1×'
      }, !!recorded.listen)
  }
  await page.screenshot({ path: header })
} finally {
  await browser.close()
}
const channels = ['host', 'screen']
function manifest(id, start, end, clock, retire) {
  const rows = read(id + '/frames.tsv')
    .trim()
    .split('\n')
    .map((s) => s.split('\t'))
    .filter(([t, f]) => f && frameName(f))
  if (recorded?.mac && start === from * 1000) {
    // Older recordings can contain one or two pre-resize frames.
    // Never discard an action or look ahead into the recorded speech.
    const width = id === 'host' ? 1380 : 1440
    const index = rows.slice(0, 6).findIndex(([, f]) => nativeFrame(frameBytes(join(folder, id), f), width))
    assert.ok(index >= 0, id + ' 缺少正确尺寸的首帧')
    if (index) {
      assert.ok(+rows[index][0] - +rows[0][0] < 500, id + ' 窗口稳定过慢，请重录')
      rows.splice(0, index)
    }
  }
  let k = 0
  function time(t) {
    while (k + 1 < clock.length - 1 && clock[k + 1][0] <= t) k++
    const [a, x] = clock[k],
      [b, y] = clock[k + 1]
    return x + ((t - a) * (y - x)) / (b - a)
  }
  let before,
    next = []
  for (const [ts, f] of rows) {
    const at = time(+ts)
    if (at <= start) before = { at: start, f }
    else if (at < end) next.push({ at, f })
    else break
  }
  if (!before) before = { at: start, f: rows[0][1] }
  const all = [before, ...next]
  // The next span reuses the last frame at/before its left edge. Frame
  // names come only from this run's numbered per-window capture index.
  if (retire) {
    const blocks = new Set(all.map(({ f }) => frameFile(f)))
    blocks.delete(frameFile(all.at(-1).f))
    for (const block of blocks) retire.push(join(folder, id, block))
  }
  const file = (f) => "file '" + frameUrl(folder, id, f) + "'\noption framerate 1000\n"
  let result = 'ffconcat version 1.0\n'
  for (const [i, row] of all.entries()) {
    const dt = (all[i + 1]?.at ?? end) - row.at
    if (dt > 0) result += file(row.f) + 'duration ' + (dt / 1000).toFixed(6) + '\n'
  }
  result += file(all.at(-1).f)
  const dest = join(spans, id + '-' + start + '.txt')
  writeFileSync(dest, result)
  return dest
}
function render(t0, t1, clock) {
  const file = join(spans, 'span-' + t0 + '.mp4')
  if (existsSync(file)) return file
  const temp = file + '.tmp.mp4'
  const retire = full || (recorded?.mac && recorded.listen && recorded.kind === 'shore' &&
    process.env.ZHIYU_RETIRE_REELS === '1') ? [] : null
  const args = channels.flatMap((id) => [
    '-threads',
    '1',
    '-f',
    'concat',
    '-safe',
    '0',
    '-protocol_whitelist',
    'file,subfile',
    '-i',
    manifest(id, t0, t1, clock, retire),
  ])
  const filter = [
    ...channels.map(
      (_, i) =>
        '[' +
        i +
        ':v]fps=' +
        hz +
        ':round=up,setsar=1,scale=iw:ih:in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p,tpad=stop_mode=clone:stop_duration=1[c' +
        i +
        ']',
    ),
    '[c0]pad=1384:900:0:0:color=0x234a41[left]',
    '[left][c1]hstack=2:shortest=1[bottom]',
    '[2:v]scale=iw:ih:out_color_matrix=bt709,format=yuv420p[top]',
    '[top][bottom]vstack=2:shortest=1[film]',
  ].join(';')
  const count = Math.ceil(((t1 - t0) * hz) / 1000)
  const mark = Date.now()
  shell(
    ...args,
    '-loop',
    '1',
    '-framerate',
    String(hz),
    '-i',
    header,
    '-filter_complex_threads',
    '2',
    '-filter_complex',
    filter,
    '-map',
    '[film]',
    '-an',
    '-frames:v',
    String(count),
    ...encoding,
    '-pix_fmt',
    'yuv420p',
    '-g',
    String(hz * 2),
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    temp,
  )
  const frames = Number(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=nb_frames',
      '-of',
      'csv=p=0',
      temp,
    ]),
  )
  assert.equal(count, frames)
  renameSync(temp, file)
  if (retire) for (const frame of retire) unlinkSync(frame)
  console.log('span', t0, t1, frames, 'took', (Date.now() - mark) / 1000)
  return file
}
let cursor = from * 1000
const list = []
// On a busy Mac the recorder and ASR compete with ffmpeg for memory and
// processor time. Defer background compression across the two passages.
// Keep the same source timestamps, sampling rate and encoding parameters.
const protect = full && process.env.ZHIYU_PRIORITIZE_CAPTURE === '1'
const passages = [[355000, 419000], [465000, 511000]]
const noted = new Set()
let storing = true
function deferCompression(ms) {
  if (deferUntilDone) {
    // Only keep the original JPEGs while the volume can afford it. When
    // pressure rises start freeing verified spans before the 2 GiB stop.
    const { bavail, bsize } = statfsSync(folder)
    const room = bavail * bsize / 1024 ** 3
    storing = room > (storing ? 4.75 : 6)
    // Leave the two renderers and the recogniser alone through the
    // return to the shore whenever possible. With less headroom, at
    // least avoid introducing an encoder burst in a short action or the
    // closing sentence. Recheck space on every pass, even within a cut.
    return storing || (room > 3.75 && ms >= 350000 && ms < 518000) ||
      (room > 3.05 && ms - cursor < 94000 &&
        (passages.some(([start, end]) => ms >= start && ms < end) ||
          (ms >= 809000 && ms < 855000)))
  }
  const range = passages.find(([start, end]) => ms >= start && ms < end)
  // Keep a full block in reserve before the capture backlog guard.
  if (!range || ms - cursor >= 86000) return false
  const { bavail, bsize } = statfsSync(folder)
  if (bavail * bsize < 2.55 * 1024 ** 3) return false
  if (!noted.has(range)) {
    console.log('暂缓编码，优先采集', Math.round(ms), '至', range[1])
    noted.add(range)
  }
  return true
}
while (true) {
  const done = existsSync(join(folder, 'run.json'))
  if (full && !done) {
    assert.ok(!existsSync(captureError), '整讲采集失败，请查看 ' + captureError)
    try {
      process.kill(full.capturePid, 0)
    } catch (error) {
      if (!existsSync(join(folder, 'run.json'))) throw error
    }
  }
  let clock
  try {
    clock = done ? JSON.parse(read('host.json')).clock : JSON.parse(read('clock.json'))
  } catch {
    await sleep(2000)
    continue
  }
  const end = done ? JSON.parse(read('run.json')).finish * 1000 : clock.at(-1)[1] - 800
  if (cursor + block <= end || (done && cursor < end)) {
    if (!done && (protect || deferUntilDone) && deferCompression(end + 800)) {
      await sleep(1800)
      continue
    }
    const next = Math.min(cursor + block, end)
    list.push(render(cursor, next, clock))
    cursor = next
    continue
  }
  if (done) break
  await sleep(3500)
}
const run = JSON.parse(read('run.json'))
assert.equal(run.from, from)
assert.deepEqual(run.errors, [])
writeFileSync(
  join(spans, 'parts.txt'),
  list.map((path) => "file '" + path.split('/').at(-1) + "'").join('\n'),
)
const file = name === '复录' ? join(out, '城市规划·讲者与大屏.mp4') : join(folder, 'pair.mp4')
const muxed = full ? file + '.tmp.mp4' : file
// Leave the real trailing UI frames intact while closing the audio in a
// speech pause. Never retime either the provider events or the film.
const spokenUntil = Number(process.env.ZHIYU_REPLAY_AUDIO_UNTIL ?? run.spokenUntil ?? run.finish)
if (run.turns || run.listen) assert.equal(spokenUntil, run.spokenUntil)
assert(spokenUntil > run.from + 0.04 && spokenUntil <= run.finish)
const audio = spokenUntil - run.from
const tail = run.finish - spokenUntil
// Decode before trimming so the MP3 bit reservoir is populated when a
// clip starts in the middle of a source frame.
const filters = [
  ...(run.from ? ['atrim=start=' + run.from, 'asetpts=PTS-STARTPTS'] : []),
  ...(tail > 0 ? [
    'atrim=duration=' + audio,
    ...(!run.listen ? [`afade=t=out:st=${audio - 0.04}:d=0.04`] : []),
    'apad=pad_dur=' + tail,
  ] : []),
]
shell(
  '-f',
  'concat',
  '-safe',
  '0',
  '-i',
  join(spans, 'parts.txt'),
  '-i',
  join(folder, 'source.mp3'),
  '-map',
  '0:v',
  '-map',
  '1:a',
  '-c:v',
  'copy',
  '-c:a',
  'aac',
  '-b:a',
  '144k',
  ...(filters.length ? ['-af', filters.join(',')] : []),
  '-t',
  String(run.finish - run.from),
  '-movflags',
  '+faststart',
  '-metadata',
  'title=织语 · 城市规划 · 讲者与大屏',
  muxed,
)
if (full) {
  const { streams } = JSON.parse(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type,nb_frames,duration',
      '-of',
      'json',
      muxed,
    ]),
  )
  const video = streams.find((s) => s.codec_type === 'video')
  const sound = streams.find((s) => s.codec_type === 'audio')
  assert.equal(Number(video?.nb_frames), Math.ceil((run.finish - run.from) * hz))
  assert.ok(Math.abs(Number(sound?.duration) - audio) < 1 / hz, '整讲音轨时长不符')
  renameSync(muxed, file)
}
writeFileSync(
  join(folder, 'clip.json'),
  JSON.stringify({ from: run.from, spokenUntil, finish: run.finish, hash: run.hash, hz }) + '\n',
)
console.log('完成', file)
