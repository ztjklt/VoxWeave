// Repaint the first paced run. A fixed close-up on one public object, not
// a screen recording. No model calls, example timings or corrected subtitles.
import { createCanvas } from '@napi-rs/canvas'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { measure } from './measure.mjs'
import { paintPerformance, W, H } from '../../src/motion/painting.js'
import { previewIntent } from '../../src/motion/score.js'
import { drafts, speakerSession } from '../../src/listen.js'
import {
  captionChannel,
  voiceMotionChange,
  voiceBeats,
  voiceLines,
  previousLine,
  carryTime,
} from '../../src/fieldVoice.js'

const dir = fileURLToPath(new URL('../../output/motion/', import.meta.url))
const source = fileURLToPath(
  new URL('../../output/盲测原声/整场复测/final/blind/source.webm', import.meta.url),
)
const start = 10980,
  end = 52550,
  fps = 60,
  width = 1920,
  height = 1080
const total = Math.ceil(((end - start) * fps) / 1000)
const input = JSON.parse(readFileSync(dir + 'mic.json', 'utf8'))
const events = input.events
const shots = measure(input)
  .filter(({ time }) => time <= end)
  .map(({ time, graph }) => {
    const points = graph.branches.flatMap((b) => b.groups.flatMap((group) => group.items))
    const shot = points.find((p) => p.id === graph.activeId)?.performance
    if (!shot) throw Error('定稿时未找到可投影的表演节点，不能维持旧帧')
    return { time, shot }
  })
if (
  !events.at(-1)?.end ||
  !shots.length ||
  shots.some((s) => s.shot.kind !== 'receipt' || s.shot.owner !== shots[0].shot.owner)
)
  throw Error('原声事件未完成或焦点已改变')
const data = execFileSync(
  'ffmpeg',
  [
    '-v',
    'error',
    '-i',
    source,
    '-vn',
    '-t',
    String(end / 1000),
    '-ar',
    '24000',
    '-ac',
    '1',
    '-f',
    's16le',
    'pipe:1',
  ],
  { maxBuffer: 4 * 1024 * 1024 },
)
const sound = new Int16Array(data.buffer, data.byteOffset, data.length / 2)
const clamp = (x) => Math.max(0, Math.min(1, x))
const ease = (x) => 1 - (1 - clamp(x)) ** 3
function amplitude(t) {
  const last = Math.min(Math.floor(t * 24), sound.length),
    first = Math.max(0, last - 900)
  let energy = 0
  for (let i = first; i < last; i++) energy += (sound[i] / 32768) ** 2
  return clamp(Math.sqrt(energy / Math.max(1, last - first)) * 4.15)
}
const font = ' "PingFang SC", "Hiragino Sans GB", "Heiti SC", sans-serif'
const screen = createCanvas(width, height),
  g = screen.getContext('2d')
const plate = createCanvas(W * 2, H * 2),
  pg = plate.getContext('2d')
pg.scale(2, 2)
const canvas = createCanvas(width, height),
  bg = canvas.getContext('2d')
const grd = bg.createRadialGradient(582, 384, 60, 700, 468, 1320)
grd.addColorStop(0, '#1e5450')
grd.addColorStop(0.54, '#113b3b')
grd.addColorStop(1, '#092f30')
bg.fillStyle = grd
bg.fillRect(0, 0, width, height)
let seed = 314159
const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
for (let j = 0; j < 390; j++) {
  const x = width * rng(),
    y = height * rng(),
    r = 0.42 + 1.2 * rng()
  bg.fillStyle = j % 5 === 0 ? '#ffcc9550' : '#c1efe427'
  bg.beginPath()
  bg.arc(x, y, r, 0, 2 * Math.PI)
  bg.fill()
}
bg.font = '500 23px' + font
bg.fillStyle = '#aed8c9'
bg.fillText('原声实测 · 事件回放', 80, 67)
bg.textAlign = 'right'
bg.fillText('原声起点  +' + (start / 1000).toFixed(2) + ' 秒', 1840, 67)
const line = bg.createLinearGradient(210, 0, 1710, 0)
line.addColorStop(0, '#98ddc600')
line.addColorStop(0.5, '#98ddc63c')
line.addColorStop(1, '#98ddc600')
bg.fillStyle = line
bg.fillRect(210, 876, 1500, 1)

// Replay caption policy, hypothesis revisions and expiry on the recorded
// packet clock. The renderer never reads draft text from the service itself.
let now = 0,
  cue,
  preview = '',
  previewAt = 0,
  previewUntil = 0,
  shotAt = 0,
  shot,
  level = 0
let session = { records: [], outline: [] }
const speakers = speakerSession([])
const channel = captionChannel(
  () => {},
  () => now,
)
channel.configure('replay', true)
const merge = drafts(channel, () => session)
let displayed = 0
const columns = 34
channel.subscribe((event) => {
  if (event.clear || event.hold) {
    cue = null
    preview = ''
    return
  }
  if (!event.text) return
  displayed++
  const same = event.serial === cue?.serial
  let carry = same ? cue?.carry : null
  if (event.final) carry = null
  else if (!same && carryTime(cue, now) > 0)
    carry = { text: previousLine(cue.text, columns), until: now + carryTime(cue, now) }
  const beats = voiceBeats(voiceLines(event.text, columns), voiceMotionChange(cue, event), event.final)
  const action = !event.final && shot ? previewIntent(shot.kind, same ? cue.text : '', event.text) : ''
  if (action !== preview) previewAt = now
  preview = action
  previewUntil = Math.min(event.expires, now + 2650)
  cue = { ...event, beats, carry, arrived: now, settledAt: event.final ? now : null }
})
let nextEvent = 0,
  nextShot = 0
function step(time) {
  while (nextEvent < events.length && events[nextEvent].time <= time) {
    const event = events[nextEvent++]
    now = event.time
    if (cue && now >= cue.expires) cue = null
    if (previewUntil <= now) preview = ''
    if ('partial' in event || 'final' in event) {
      const who = event.final && speakers.identify(event.speaker, event.speakerReview)
      merge(event, who?.review)
      if (who)
        session = { ...session, records: [...session.records, {
          speaker: who.speaker, text: event.final, ...(who.review && { speakerReview: who.review }),
        }] }
    }
    while (nextShot < shots.length && shots[nextShot].time <= now) {
      const packet = shots[nextShot++]
      shotAt = packet.time
      shot = packet.shot
      preview = ''
    }
  }
  now = time
  if (cue && now >= cue.expires) cue = null
  if (now >= previewUntil) preview = ''
}
function caption() {
  if (!cue) return
  const fade = clamp((cue.expires - now) / 320)
  const rows = cue.beats
  if (rows.length === 1 && cue.carry?.until > now) {
    g.save()
    g.font = '500 32px' + font
    g.textAlign = 'center'
    g.fillStyle = '#a1cfc1'
    g.globalAlpha = fade * clamp((cue.carry.until - now) / 200)
    g.fillText(cue.carry.text, width / 2, 941, 1440)
    g.restore()
  }
  g.save()
  g.font = '500 41px' + font
  for (const [r, row] of rows.entries()) {
    const sizes = row.map((part) => g.measureText(part.glyph).width + 0.95)
    const total = sizes.reduce((a, b) => a + b, 0)
    const scale = Math.min(1, 1510 / total)
    const y = rows.length === 1 && !cue.carry ? 972 : 1003 - 62 * (rows.length - 1 - r)
    g.save()
    g.translate(width / 2, y)
    g.scale(scale, scale)
    let x = -total / 2
    for (const [i, { glyph, delay, motion, emphasis, recent }] of row.entries()) {
      const k = motion ? ease((now - cue.arrived - delay) / (motion === 'correct' ? 94 : 195)) : 1
      g.globalAlpha = fade * k
      g.fillStyle = emphasis ? '#ffca91' : recent ? '#a6efd3' : '#f0f5e8'
      g.fillText(glyph, x, (1 - k) * 12 - (recent || emphasis ? level * 2.6 : 0))
      x += sizes[i]
    }
    g.restore()
  }
  g.restore()
}
const energy = []
function frame(time) {
  step(time)
  const amp = amplitude(time)
  level += (amp - level) * (amp > level ? 0.49 : 0.13)
  energy.unshift(level)
  if (energy.length > 24) energy.pop()
  g.drawImage(canvas, 0, 0)
  if (shot) {
    paintPerformance(pg, shot, {
      dark: true,
      age: (time - shotAt) / 1000,
      time: time / 1000,
      level,
      preview,
      previewAge: (time - previewAt) / 1000,
    })
    g.drawImage(plate, (width - W * 1.89) / 2, 60, W * 1.89, H * 1.89)
  }
  g.save()
  g.lineCap = 'round'
  g.lineWidth = 3.8
  for (let i = 0; i < 21; i++) {
    const h = 1.5 + (energy[i] || 0) * Math.sin((Math.PI * (i + 1)) / 22) * 18
    g.strokeStyle = i % 5 === 0 ? '#f4c086' : '#92d5ba'
    g.beginPath()
    g.moveTo(881 + 7.9 * i, 876 - h)
    g.lineTo(881 + 7.9 * i, 876 + h)
    g.stroke()
  }
  g.restore()
  caption()
}
const temp = dir + '原声实测.tmp.mp4',
  path = dir + '原声实测.mp4'
const encoder = spawn(
  'ffmpeg',
  [
    '-y',
    '-nostdin',
    '-v',
    'error',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgba',
    '-s:v',
    width + 'x' + height,
    '-r',
    String(fps),
    '-i',
    'pipe:0',
    '-i',
    source,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    '-af',
    'atrim=start=' + start / 1000 + ':end=' + end / 1000 + ',asetpts=PTS-STARTPTS',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '15',
    '-pix_fmt',
    'yuv420p',
    '-colorspace',
    'bt709',
    '-vf',
    'scale=out_color_matrix=bt709',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    temp,
  ],
  { stdio: ['pipe', 'ignore', 'inherit'] },
)
const done = once(encoder, 'close')
for (let i = 0; i < total; i++) {
  frame(start + (1000 * i) / fps)
  if (!encoder.stdin.write(screen.data())) await once(encoder.stdin, 'drain')
  if (i % 600 === 0) console.log(i, '/', total)
}
encoder.stdin.end()
const [status] = await done
if (status !== 0) throw Error('视频编码失败')
renameSync(temp, path)
const report = {
  kind: '原声实测 · 事件回放',
  w: width,
  h: height,
  fps,
  frames: total,
  startMs: start,
  endMs: end,
  audio: 'source.webm',
  trace: 'mic.json',
  captionEvents: displayed,
  actions: shots.map(({ time, shot }) => ({ time, owner: shot.owner, id: shot.id, action: shot.action })),
}
writeFileSync(dir + 'film.json', JSON.stringify(report, null, 2) + '\n')
console.log(report)
