// Compare two screen exports from encode-listen-only.mjs at their native
// size. Titles and the source clock live outside both captured rectangles.
// Full-session comparison, original clock 02:30–03:30:
// node scripts/lecture-replay/compare-blind.mjs old.mp4 new.mp4 pair.mp4 --mode live --start 150 --duration 60
// If the files are already cut to this window, use --start 0 --source-start 150.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, linkSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { Resvg } from '@resvg/resvg-js'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    mode: { type: 'string' },
    'label-a': { type: 'string' },
    'label-b': { type: 'string' },
    anonymous: { type: 'boolean' },
    start: { type: 'string' },
    'source-start': { type: 'string' },
    duration: { type: 'string' },
  },
})
const cold = values.mode === 'cold'
const live = values.mode === 'live'
assert.ok(
  positionals.length === 3 && positionals[2].endsWith('.mp4') && (cold || live || values.mode === 'context'),
  'node scripts/lecture-replay/compare-blind.mjs A.mp4 B.mp4 输出.mp4 --mode cold|context|live [--label-a 名称] [--label-b 名称] [--anonymous] [--start 文件内秒数] [--duration 时长秒数] [--source-start 原声起始秒数]',
)
const [a, b, target] = positionals.map((p) => resolve(p))
assert.ok(!existsSync(target), '输出文件已存在')
const fps = 30
function asFrames(input, label) {
  const seconds = Number(input)
  const n = Math.round(seconds * fps)
  assert.ok(String(input).trim() && seconds >= 0 && Number.isSafeInteger(n), label + '应为非负秒数')
  if (Math.abs(n / fps - seconds) > 1e-6) console.log(label, seconds, '秒，按 30 帧对齐到', n / fps, '秒')
  return n
}
// The original blind tests both show the same minute. Cold input begins at
// 02:30 in the source, context input begins at 00:00. Live input defaults to
// a full recording with its displayed clock following the selected window.
const offset = values.start ?? (values.mode === 'context' ? 150 : 0)
if (!live) assert.ok(Number.isInteger(Number(offset)), '文件内起点应为非负整秒')
const first = asFrames(offset, '文件内起点')
const frames = asFrames(values.duration ?? 60, '时长')
assert.ok(frames > 0, '时长至少应有一帧')
const sourceFirst =
  values['source-start'] === undefined
    ? live
      ? first
      : 150 * fps
    : asFrames(values['source-start'], '原声起点')
const start = first / fps
const duration = frames / fps
// Seek to an integer second and trim the remaining frames explicitly. A
// fractional keyframe seek rounded up to microseconds can skip one frame.
const skip = first % fps
const range = ['-ss', String(Math.floor(start)), '-t', String(Math.ceil((skip + frames) / fps))]
const videoTrim =
  skip || frames % fps ? `trim=start_frame=${skip}:end_frame=${skip + frames},setpts=PTS-STARTPTS` : 'null'
// Input seeking lands on video keyframes and can lose up to one AAC packet.
// Decode audio separately, then trim on its own clock for both check and mux.
const audioTrim = ['-af', `atrim=start=${start}:duration=${duration},asetpts=PTS-STARTPTS`]
const ffmpeg = ['-nostdin', '-v', 'error', '-xerror']

function probe(file, until) {
  const { streams } = JSON.parse(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type,width,height,start_time,duration,avg_frame_rate,nb_frames',
      '-of',
      'json',
      file,
    ]),
  )
  const [video, sound] = streams
  assert.deepEqual(
    streams.map((s) => s.codec_type),
    ['video', 'audio'],
  )
  assert.equal(video.avg_frame_rate, fps + '/1', '输入应为原速 30 帧录像')
  for (const s of [video, sound]) {
    assert.ok(Math.abs(+s.start_time) < 1 / fps && +s.duration >= until - 0.001, '轨道起点或时长不符')
  }
  return video
}

// The two recordings use the exact same source. Check zero-lag PCM similarity
// to catch a wrong section or shifted clock before discarding channel B.
function audio(file) {
  const samples = Math.floor((8000 * frames) / fps)
  const checkTrim =
    (8000 * frames) % fps ? `${audioTrim[1]},aresample=8000,atrim=end_sample=${samples}` : audioTrim[1]
  const pcm = execFileSync(
    'ffmpeg',
    [...ffmpeg, '-i', file, '-map', '0:a:0', '-af', checkTrim, '-ar', '8000', '-ac', '1', '-f', 's16le', '-'],
    { maxBuffer: 2 * samples + 65536 },
  )
  assert.equal(pcm.length, 2 * samples, '原声长度不符')
  return new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2)
}

const { width, height } = probe(a, start + duration)
const right = probe(b, start + duration)
assert.ok(width === right.width && height === right.height, '两份录像的屏幕尺寸不一致')
const labelA = (values['label-a'] ?? (live ? '原版 · 画布' : '原文摘录')).trim()
const labelB = (values['label-b'] ?? (live ? '新版 · 画布内动画' : 'DeepSeek Flash')).trim()
for (const [side, label] of [
  ['A', labelA],
  ['B', labelB],
]) {
  assert.ok(label && [...label].length * 44 + 150 < width, side + ' 组名称过长或为空')
}
const x = audio(a),
  y = audio(b)
let aa = 0,
  bb = 0,
  ab = 0
for (let i = 0; i < x.length; i++) {
  aa += x[i] * x[i]
  bb += y[i] * y[i]
  ab += x[i] * y[i]
}
const similarity = ab / Math.sqrt(aa * bb)
assert.ok(similarity > 0.99, '两路原声不匹配或不同步，请检查文件及起点')
console.log('两路原声零偏移相似度', similarity.toFixed(6))

const gap = 8,
  head = 104,
  foot = 76,
  line = 8
const total = width * 2 + gap
const stamp = (n) => [Math.floor(n / 60), n % 60].map((v) => String(v).padStart(2, '0')).join(':')
const paper = '#fbfaf0',
  muted = '#bfd5cd',
  mint = '#a3e2c8',
  ink = live ? '#294844' : '#123932'
const mode = live ? '同段回看' : cold ? '空白起步' : '从头收听'
const safe = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
function title(letter, name, offset) {
  return `<g transform="translate(${offset + 36},0)">
    <rect y="23" width="58" height="58" rx="12" fill="${live ? '#d4e3dc' : mint}"/>
    <text x="29" y="66" text-anchor="middle" font-weight="700" font-size="39" fill="${ink}">${letter}</text>
    <text x="82" y="67" font-weight="600" font-size="44" fill="${live ? ink : paper}">${values.anonymous ? '' : safe(name)}</text>
  </g>`
}
function png(file, w, h, content) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" font-family="Avenir Next, Hiragino Sans GB, sans-serif">
    <rect width="100%" height="100%" fill="${ink}"/>${content}</svg>`
  const fontFiles = ['Avenir Next', 'Hiragino Sans GB', 'Menlo']
    .map((name) => '/System/Library/Fonts/' + name + '.ttc')
    .filter(existsSync)
  const font = { fontFiles, loadSystemFonts: fontFiles.length !== 3 }
  writeFileSync(file, new Resvg(svg, { font }).render().asPng())
}

mkdirSync(dirname(target), { recursive: true })
const temp = mkdtempSync(join(dirname(target), '.compare-'))
const film = join(temp, 'pair.mp4')
const plate = join(temp, 'plate.png')
const clock = join(temp, 'clock.png')
// Lay out a minute per column so the clock texture stays compact even for
// full lectures. Clock changes follow the source, including fractional cuts.
const offsetFrames = sourceFirst % fps
const ticks = Math.ceil((offsetFrames + frames) / fps)
const endStamp = stamp(Math.floor((sourceFirst + frames) / fps))
const clockWidth = 134 + Math.max(0, endStamp.length - 5) * 22
const column = `floor((n+${offsetFrames})/${60 * fps})`
const row = `(floor((n+${offsetFrames})/${fps})-60*${column})`
const repeat = `scale=out_color_matrix=bt709,format=yuv420p,loop=loop=${frames - 1}:size=1:start=0`
const filter = [
  `[0:v]${videoTrim},pad=iw+${gap}:ih:0:0:color=${live ? '#d4e3dc' : ink}[left]`,
  `[1:v]${videoTrim}[right]`,
  '[left][right]hstack=shortest=1[views]',
  `[2:v]${repeat},split[upper][lower]`,
  `[upper]crop=${total}:${head}:0:0[top]`,
  `[lower]crop=${total}:${foot}:0:${head}[bottom]`,
  `[3:v]${repeat},crop=${clockWidth}:${foot}:${clockWidth}*${column}:${foot}*${row}[stamp]`,
  `[bottom][stamp]overlay=x=${total - 2 * clockWidth - 56}:y=0[timer]`,
  `color=c=0x49675e:s=${2 * total}x${line}:r=${fps}:d=${duration},` +
    `drawbox=x=0:y=0:w=${total}:h=${line}:color=${mint}:t=fill,` +
    `crop=${total}:${line}:${total}*(1-(n+1)/${frames}):0[progress]`,
  '[top][views][progress][timer]vstack=inputs=4:shortest=1,setsar=1,format=yuv420p[out]',
].join(';')
function encode(codec) {
  execFileSync(
    'ffmpeg',
    [
      ...ffmpeg,
      '-y',
      ...range,
      '-i',
      a,
      ...range,
      '-i',
      b,
      '-framerate',
      String(fps),
      '-i',
      plate,
      '-framerate',
      String(fps),
      '-i',
      clock,
      '-i',
      a,
      '-filter_complex',
      filter,
      '-map',
      '[out]',
      '-map',
      '4:a:0',
      ...audioTrim,
      '-map_metadata',
      '-1',
      '-map_chapters',
      '-1',
      '-t',
      String(duration),
      ...codec,
      '-g',
      String(2 * fps),
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-movflags',
      '+faststart',
      film,
    ],
    { stdio: 'inherit' },
  )
}

try {
  png(
    plate,
    total,
    head + foot,
    (live ? `<rect width="${total}" height="${head}" fill="#edf2ef"/>` : '') +
      title('A', labelA, 0) +
      title('B', labelB, width + gap) +
      `<g transform="translate(0,${head + 50})" font-size="32" font-weight="500">
      <text x="36" fill="${paper}">织语　 /　 原声对照</text>
      <text x="386" fill="${mint}">${mode}</text>
      <text x="566" fill="${muted}">原速 1×</text>
      <text x="${total - 36}" text-anchor="end" font-family="Menlo" fill="${muted}">/ ${endStamp}</text>
    </g>`,
  )
  png(
    clock,
    clockWidth * Math.ceil(ticks / 60),
    foot * Math.min(60, ticks),
    Array.from({ length: ticks }, (_, i) => {
      const x = (Math.floor(i / 60) + 1) * clockWidth - 4
      const y = (i % 60) * foot + 50
      return `<text x="${x}" y="${y}" text-anchor="end" font-family="Menlo" font-size="34" fill="${paper}">${stamp(Math.floor(sourceFirst / fps) + i)}</text>`
    }).join(''),
  )
  const software = ['-c:v', 'libx264', '-threads', '6', '-preset', 'veryfast', '-crf', '16']
  if (process.platform === 'darwin' && process.env.ZHIYU_FILM_ENCODER !== 'libx264') {
    try {
      encode(['-c:v', 'h264_videotoolbox', '-allow_sw', '0', '-realtime', '1', '-b:v', '12M'])
    } catch {
      console.warn('硬件编码未完成，改用 libx264')
      encode(software)
    }
  } else encode(software)
  const out = probe(film, duration)
  assert.equal(+out.nb_frames, frames)
  assert.equal(out.width, total)
  assert.equal(out.height, head + height + line + foot)
  linkSync(film, target)
  console.log(target, out.width + '×' + out.height, frames, '帧', duration, '秒')
} finally {
  rmSync(temp, { recursive: true, force: true })
}
