// An authored movement study, using the same portrait, literal expression
// detector and landscape as the canvas. No microphone or recognition service.
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, renameSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { drawFace } from '../../src/motion/face.js'
import { speakerFeeling } from '../../src/motion/feelings.js'
import { createLandscape } from '../../src/ridges.js'

const script = [
  '我有点得意，刚画完一幅雪景。',
  '没想到，猫踩了一脚！',
  '我慌了，明天就得交画。',
  '我都抓狂了，越擦越黑！',
  '我越看越纳闷，这不就是梅花嘛！',
  '我松了口气，顺手添了根树枝。',
  '好尴尬，最好看的一笔是猫画的。',
  '哈哈，我给猫也签个名！',
]
const out = fileURLToPath(new URL('../../output/ink/', import.meta.url))
const font = fileURLToPath(new URL('../../src/fonts/FormaSketch.woff2', import.meta.url))
if (!GlobalFonts.registerFromPath(font, 'Forma Sketch')) throw Error('缺少本地手写字体')
const W = 1920,
  H = 1080,
  rate = 24000,
  fps = 30,
  ink = '#192e26',
  seal = '#bd492b'
const clamp = (x) => Math.max(0, Math.min(1, x))
const ease = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))
const c = createCanvas(W, H),
  g = c.getContext('2d')
const scratch = mkdtempSync(tmpdir() + '/zhiyu-ink-')
const scenes = script.map((text) => {
  const feeling = speakerFeeling(text)
  if (!feeling) throw Error('表情未触发 ' + text)
  return { text, ...feeling }
})
if (new Set(scenes.map((s) => s.mood)).size !== script.length) throw Error('请检查重复表情')

function rms(a, i, n) {
  let sum = 0
  const end = Math.min(i + n, a.length)
  for (let j = Math.max(i, 0); j < end; j++) sum += (a[j] / 32768) ** 2
  return Math.sqrt(sum / n)
}
// Find the actual caesura in each local narration take. The two halves are
// typeset independently, approximating syllable timing within each phrase.
function timings(scene, a) {
  const comma = scene.text.indexOf('，'),
    l = scene.text.slice(0, comma + 1),
    r = scene.text.slice(comma + 1)
  const start = Math.max(
    0,
    a.findIndex((v) => Math.abs(v) > 100),
  )
  const end = a.findLastIndex((v) => Math.abs(v) > 100)
  if (end <= start) throw Error('合成声音为空')
  const middle = start + ((end - start) * comma) / (comma + r.length - 1)
  let score = Infinity,
    pause = middle
  for (
    let pos = Math.max(0, Math.floor(middle - rate * 0.34));
    pos < middle + rate * 0.35 && pos < end;
    pos += 120
  ) {
    const power = rms(a, pos - 1800, 3600) + (0.005 * Math.abs(pos - middle)) / rate
    if (power < score) {
      score = power
      pause = pos
    }
  }
  let before = pause,
    after = pause
  while (before > start + 120 && rms(a, before - 120, 120) < 0.009) before -= 120
  while (after < end - 120 && rms(a, after, 120) < 0.009) after += 120
  function line(str, from, to) {
    return [...str].map((char, i) => ({
      char,
      at: scene.start + (from + ((to - from) * i) / (str.length - 0.8)) / rate,
    }))
  }
  scene.rows = [line(l, start, before), line(r, after, end)]
  scene.beat = scene.rows[0][scene.index]?.at ?? scene.start
}
function narrate(speed) {
  const silence = (s) => Buffer.alloc(2 * Math.round(rate * s))
  const blocks = [silence(0.3)]
  let n = blocks[0].length / 2,
    peak = 0
  for (const [i, scene] of scenes.entries()) {
    const path = scratch + '/tingting.aiff'
    execFileSync('say', ['-v', 'Tingting', '-r', String(speed), '-o', path, scene.text])
    const data = execFileSync('ffmpeg', [
      '-v',
      'error',
      '-i',
      path,
      '-ar',
      String(rate),
      '-ac',
      '1',
      '-f',
      's16le',
      'pipe:1',
    ])
    const samples = new Int16Array(data.buffer, data.byteOffset, data.length / 2)
    for (const s of samples) peak = Math.max(peak, Math.abs(s))
    scene.start = n / rate
    timings(scene, samples)
    const gap = silence(i === scenes.length - 1 ? 0.77 : 0.27)
    blocks.push(data, gap)
    n += (data.length + gap.length) / 2
    scene.end = n / rate
  }
  const audio = Buffer.concat(blocks)
  const samples = new Int16Array(audio.buffer, audio.byteOffset, audio.length / 2)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.round(samples[i] * (29100 / peak))
  return { audio, samples, seconds: n / rate }
}

const sheet = createCanvas(W, H)
{
  const p = sheet.getContext('2d')
  p.fillStyle = '#f6efe5'
  p.fillRect(0, 0, W, H)
  const light = p.createRadialGradient(892, 400, 10, 892, 400, 1100)
  light.addColorStop(0, '#fffcf499')
  light.addColorStop(1, '#f6efe500')
  p.fillStyle = light
  p.fillRect(0, 0, W, H)
  let seed = 1347
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let i = 0; i < 56000; i++) {
    p.fillStyle = i % 2 ? '#fef8d976' : '#765d3810'
    p.fillRect(rand() * W, rand() * H, 0.7 + rand() * 3, 0.5 + rand())
  }
  for (let i = 0; i < 1100; i++) {
    const x = rand() * W,
      y = rand() * H
    p.strokeStyle = '#a7835716'
    p.lineWidth = 0.83
    p.beginPath()
    p.moveTo(x, y)
    p.quadraticCurveTo(x + 4, y - 3, x + 13 * rand(), y + 10 * rand() - 6)
    p.stroke()
  }
  p.save()
  p.translate(99, 100)
  p.rotate(-0.062)
  p.fillStyle = seal
  p.beginPath()
  p.roundRect(-24, -39, 48, 78, 6)
  p.fill()
  p.strokeStyle = '#f6efe5'
  p.lineWidth = 1.1
  p.strokeRect(-20, -35, 40, 70)
  p.fillStyle = '#fffae8'
  p.font = '500 34px "Forma Sketch"'
  p.textAlign = 'center'
  p.fillText('织', 0, -4)
  p.fillText('语', 0, 29)
  p.restore()
  p.font = '500 35px "Forma Sketch"'
  p.fillStyle = '#446052'
  p.fillText('表情动作示例 · 合成旁白', 149, 111)
}
const land = createCanvas(W, 504)
const ridges = createLandscape(land.getContext('2d'), 1280, 336, 1.5, { rise: 1, sun: 1 })
const blob = (x, y, rx, ry, angle, color) => {
  g.beginPath()
  g.ellipse(x, y, rx, ry, angle, 0, 2 * Math.PI)
  g.fillStyle = color
  g.fill()
}
function line(x, y, u, v, x1, y1, width, color) {
  g.beginPath()
  g.moveTo(x, y)
  g.quadraticCurveTo(u, v, x1, y1)
  g.lineWidth = width
  g.strokeStyle = color
  g.stroke()
}
function stamp(x, y, r, color) {
  g.save()
  g.translate(x, y)
  g.rotate(-0.49)
  g.scale(r, r)
  const pads = [
    [-43, -9, 13, 17, -0.43],
    [-18, -37, 14, 20, -0.27],
    [15, -37, 13, 19, 0.16],
    [41, -13, 12, 18, 0.56],
  ]
  for (const args of pads) blob(...args, color)
  g.fillStyle = color
  g.beginPath()
  g.moveTo(-33, 22)
  g.bezierCurveTo(-33, 14, -10, -12, -1, -9)
  g.bezierCurveTo(12, -11, 37, 12, 35, 24)
  g.bezierCurveTo(33, 42, 15, 35, 1, 34)
  g.bezierCurveTo(-16, 33, -34, 45, -33, 22)
  g.fill()
  for (let i = 0; i < 36; i++) blob(Math.sin(67 * i) * 44, Math.cos(34 * i) * 38, 1.2, 0.8, 0.2, '#f6efe5a0')
  g.restore()
}
function blossom(x, y, r, p) {
  if (p <= 0) return
  g.save()
  g.translate(x, y)
  g.scale(r * p, r * p)
  g.rotate(-0.25 + 0.23 * p)
  for (let i = 0; i < 5; i++) {
    g.rotate(Math.PI * 0.4)
    blob(0, -29, 22, 27, 0.1, '#d96049c2')
    blob(2, -25, 19, 23, 0.26, '#bf4029a9')
    blob(-7, -39, 8, 8, 0.1, '#ffd5aa75')
  }
  for (let i = 0; i < 11; i++) {
    g.rotate((Math.PI * 2) / 11)
    const d = 14 + 4 * Math.sin(i * 4.5)
    line(0, 0, -2, -6, 0, -d, 1.3, ink)
    blob(0, -d, 2.3, 2.7, 0, '#f2bb5a')
  }
  g.restore()
}
// The same ink mark goes from paw to plum blossom as the story turns.
function painting(t) {
  const paw = ease((t - scenes[1].rows[1][1].at) / 0.2)
  const flower = ease((t - scenes[4].rows[1][4].at) / 0.62)
  const branch = ease((t - scenes[5].rows[1][2].at) / 0.88)
  if (paw && !flower) {
    g.save()
    g.globalAlpha = 0.82
    stamp(1637, 211, 0.97 * paw, ink)
    g.restore()
  } else if (flower < 1 && paw) {
    g.save()
    g.globalAlpha = 0.82 * (1 - flower)
    stamp(1637, 211, 0.97, ink)
    g.restore()
  }
  if (branch) {
    g.save()
    g.lineCap = 'round'
    g.setLineDash([430 * branch, 440])
    line(1933, 378, 1762, 328, 1660, 218, 12, '#26372d')
    line(1933, 392, 1752, 329, 1662, 216, 3, '#414b39a6')
    line(1933, 372, 1788, 326, 1664, 219, 1.8, '#f3e6c194')
    g.setLineDash([157 * branch, 213])
    line(1777, 302, 1739, 250, 1734, 170, 6, '#304236')
    line(1737, 204, 1759, 169, 1780, 154, 3, '#304236')
    line(1836, 340, 1819, 352, 1755, 338, 4, '#304236')
    g.restore()
  }
  blossom(1637, 211, 1.04, flower)
  blossom(1734, 163, 0.58, ease((branch - 0.63) / 0.37))
  blossom(1780, 151, 0.27, branch)
  blossom(1809, 317, 0.46, branch)
  blossom(1748, 337, 0.27, branch)
  const sign = ease((t - scenes[7].rows[1][4].at) / 0.24)
  if (sign) stamp(1554, 620, 0.54 * sign, seal)
}
function lettering(scene, t, level, alpha) {
  const x = 758
  for (const [j, row] of scene.rows.entries()) {
    const size = Math.min(j === 0 ? 128 : 91, 925 / row.length)
    const base = j === 0 ? 390 : 559
    g.font = '500 ' + size + 'px "Forma Sketch"'
    let track = x
    for (const [i, { char, at }] of row.entries()) {
      const isWord = j === 0 && i >= scene.index && i < scene.index + scene.word.length
      const w = size * (isWord ? 1.03 : 1)
      const p = clamp((t - at + 0.054) / 0.173)
      if (p) {
        const arrival = 1 - (1 - p) ** 3,
          breathe = isWord ? level : 0
        g.save()
        g.globalAlpha = alpha * arrival
        g.translate(
          track + w / 2,
          base - size * 0.36 + (1 - arrival) * 20 + Math.sin(i * 4.55 + j) * 2 - breathe * 5,
        )
        const s = 0.84 + 0.16 * arrival + 0.06 * Math.sin(p * Math.PI) + 0.018 * breathe
        g.scale(s, s)
        g.rotate(0.016 * Math.sin(i * 3.7 + j * 89) - 0.09 * (1 - arrival))
        g.beginPath()
        g.rect(-w * 0.63, -size * 0.86, w * 1.26, size * (0.2 + 1.5 * arrival))
        g.clip()
        g.textAlign = 'center'
        g.fillStyle = isWord ? seal : ink
        g.fillText(char, 0, size * 0.36)
        g.restore()
      }
      track += w
    }
    if (!j) {
      const at = row[scene.index + scene.word.length - 1].at
      const p = ease((t - at) / 0.33)
      if (p) {
        const left = x + scene.index * size,
          end = left + size * scene.word.length * p
        g.save()
        g.globalAlpha = alpha
        g.beginPath()
        g.moveTo(left + 3, base + 32)
        g.quadraticCurveTo((left + end) / 2, base + 19, end, base + 26)
        g.quadraticCurveTo((left + end) / 2, base + 28, left + 3, base + 35)
        g.fillStyle = '#c0592fbd'
        g.fill()
        line(left + 20, base + 36, (left + end) / 2, base + 26, end, base + 32, 1.5, '#ad593573')
        g.restore()
      }
    }
  }
}
function frame(t, samples) {
  const scene = scenes.find((s) => t < s.end - 0.14) || scenes.at(-1)
  const i = scenes.indexOf(scene)
  const level = clamp(rms(samples, Math.round((t - 0.025) * rate), Math.round(0.063 * rate)) * 7.8)
  g.drawImage(sheet, 0, 0)
  const signals = scenes
    .filter((s) => s.beat < t && s.beat > t - 2.6)
    .map((s) => ({ start: s.beat * 0.75, x: 0, power: 0.72 }))
  ridges(t * 0.75, { x: 0, y: 0, strength: level * 0.48 }, signals)
  g.globalAlpha = 0.81
  g.drawImage(land, 0, H - land.height)
  g.globalAlpha = 1
  for (let k = 0; k < 39; k++) {
    const x = 37 + ((k * 331.43 + 28 * Math.sin(t * 0.58 + k)) % 1840),
      y = (t * (9 + (k % 8)) + k * 811.73) % 998
    blob(x, y, 1.25 + (k % 4), 1.3 + (k % 3), 0, '#ffffffb0')
  }
  painting(t)
  const age = t - scene.start
  const entering = i === 0 ? 1 : ease((age + 0.14) / 0.22)
  const leaving = i === scenes.length - 1 ? 0 : ease((t - scene.end + 0.31) / 0.17)
  const alpha = entering * (1 - leaving)
  const kick = Math.exp(-(((t - scene.beat - 0.14) / 0.13) ** 2))
  g.save()
  // Duck, change expression, then rebound. Keep the face on paper throughout.
  const size = 472 * (0.91 + 0.09 * entering + 0.041 * kick - 0.09 * leaving)
  g.translate(439 + 4 * Math.sin(2 * t), 430 + 35 * (1 - entering + leaving) - 8 * kick)
  g.rotate(0.044 * (1 - entering + leaving))
  g.scale(size / 160, size / 160)
  g.translate(-80, -80)
  drawFace(g, { mood: scene.mood, time: t, age: t < scene.beat ? 8 : t - scene.beat, level })
  g.restore()
  lettering(scene, t, level, alpha)
}

async function movie() {
  let track = narrate(159)
  if (track.seconds < 20 || track.seconds > 25) track = narrate(Math.round((159 * track.seconds) / 22.8))
  const { audio, samples, seconds } = track
  const total = Math.ceil(seconds * fps)
  if (process.argv.includes('--samples')) {
    const page = createCanvas(1440, 1620),
      ctx = page.getContext('2d')
    for (const [i, s] of scenes.entries()) {
      frame(s.end - 0.38, samples)
      ctx.drawImage(c, (i % 2) * 720, Math.floor(i / 2) * 405, 720, 405)
    }
    process.stdout.write(page.toBuffer('image/jpeg', 90).toString('base64'))
    return
  }
  console.log({
    seconds,
    total,
    scenes: scenes.map(({ start, mood, word }) => [start.toFixed(2), mood, word]),
  })
  const voice = scratch + '/voice.s16le'
  writeFileSync(voice, audio)
  mkdirSync(out, { recursive: true })
  const path = out + '讲者的表情.mp4'
  const temp = path + '.tmp.mp4'
  const child = spawn(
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
      '1920x1080',
      '-r',
      String(fps),
      '-i',
      'pipe:0',
      '-f',
      's16le',
      '-ar',
      String(rate),
      '-ac',
      '1',
      '-i',
      voice,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '15',
      '-vf',
      'scale=out_color_matrix=bt709',
      '-colorspace',
      'bt709',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-ar',
      '48000',
      '-b:a',
      '128k',
      '-movflags',
      '+faststart',
      '-metadata',
      'title=表情动作示例 · 合成旁白',
      temp,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  )
  const complete = once(child, 'close')
  for (let i = 0; i < total; i++) {
    frame(i / fps, samples)
    if (!child.stdin.write(c.data())) await once(child.stdin, 'drain')
  }
  child.stdin.end()
  const [status] = await complete
  if (status !== 0) throw Error('渲染失败')
  renameSync(temp, path)
  console.log(path)
}
try {
  await movie()
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
