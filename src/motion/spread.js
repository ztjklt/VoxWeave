import { drawRiverPicture } from './riverPicture.js'
import { drawGardenPicture } from './gardenPicture.js'
import { drawWorkshopPicture } from './workshopPicture.js'
import { drawCinemaPicture, drawOrbitPicture } from './lanternPicture.js'
import { drawFace } from './face.js'

import { drawBookPicture, drawEnginePicture } from './studyPicture.js'
import { drawLedgerPicture, drawMailPicture } from './ledgerPicture.js'
import { drawSportPicture, drawVitalPicture } from './vitalPicture.js'
import { drawClockPicture } from './clockPicture.js'
import { drawSafePicture } from './safePicture.js'
import { drawSoundPicture } from './soundPicture.js'
import { drawMealPicture } from './mealPicture.js'
import { drawCloudPicture } from './cloudPicture.js'
import { drawSparkPicture } from './sparkPicture.js'
import { riverVerse } from './interval.js'
import { pondVerse } from './pond.js'
import { drawFilmShelf, drawCut, drawCamera } from './filmShelf.js'
import { drawAutomaton, drawModule, drawNeural } from './invention.js'
import { drawScroll, drawWeights, drawCabinet } from './lifePicture.js'
import { drawDelivery } from './deliveryPicture.js'
import { drawAssistant } from './assistantPicture.js'
import { drawSquat } from './exercisePicture.js'
import { drawSubtitles } from './subtitlePicture.js'
export const art = {
  squat: drawSquat,
  subtitles: drawSubtitles,
  delivery: drawDelivery,
  assistant: drawAssistant,
  automaton: drawAutomaton,
  module: drawModule,
  neural: drawNeural,
  scroll: drawScroll,
  weights: drawWeights,
  cabinet: drawCabinet,
  filmShelf: drawFilmShelf,
  camera: drawCamera,
  cut: drawCut,
  meal: drawMealPicture,
  cloud: drawCloudPicture,
  spark: drawSparkPicture,
  clock: drawClockPicture,
  safe: drawSafePicture,
  sound: drawSoundPicture,
  ledger: drawLedgerPicture,
  mail: drawMailPicture,
  vital: drawVitalPicture,
  sport: drawSportPicture,
  book: drawBookPicture,
  engine: drawEnginePicture,
  river: drawRiverPicture,
  garden: drawGardenPicture,
  workshop: drawWorkshopPicture,
  cinema: drawCinemaPicture,
  orbit: drawOrbitPicture,
}
const ink = '#153d35',
  cinnabar = '#ac4029',
  gold = '#c49046'
const face = '"Forma Sketch","Kaiti SC","STKaiti","Songti SC",serif'
const clamp = (x) => Math.max(0, Math.min(1, x))
const ease = (x) => 1 - (1 - clamp(x)) ** 3
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))

// The map never gains an invented headline. Instead, lift a word from the
// published sentence, or typeset the full line as a quotation.
const segmenter = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh', { granularity: 'word' })
const glyphs = (s) => Array.from(s)
const chunks = (s) => (segmenter ? Array.from(segmenter.segment(s), (p) => p.segment) : glyphs(s))
function tokens(text, keyword) {
  const out = []
  const at = text.indexOf(keyword)
  const push = (part) => {
    for (const token of chunks(part)) {
      if (/^[，。；：！？、,;:!?”’）)\s]+$/u.test(token) && out.length) out.at(-1).text += token
      else out.push({ text: token })
    }
  }
  if (at < 0) push(text)
  else {
    push(text.slice(0, at))
    out.push({ text: keyword, hot: true })
    push(text.slice(at + keyword.length))
  }
  return out
}
const font = (g, size, weight = 500) => {
  g.font = weight + ' ' + size + 'px ' + face
}
const cache = new WeakMap()
export function lettering(g, text, word, width, height, initial, center = false) {
  const id = [text, word, width, height, initial, center, g.measureText('织语').width].join('/')
  const prev = cache.get(g)
  if (prev?.id === id) return prev.rows
  const parts = tokens(text, word)
  let rows
  for (let size = initial; size > 7; size--) {
    font(g, size)
    const full = g.measureText(text).width
    const words = parts.flatMap((p) =>
      g.measureText(p.text).width > width ? glyphs(p.text).map((text) => ({ ...p, text })) : p,
    )
    const lens = words.map((p) => g.measureText(p.text).width)
    const goal = full / Math.max(1, Math.ceil(full / width))
    // A short line is preferable to separating "了" or a punctuation mark.
    const cost = Array(words.length + 1).fill(Infinity),
      next = []
    cost[words.length] = 0
    for (let i = words.length - 1; i >= 0; i--) {
      let used = 0
      for (let j = i; j < words.length; j++) {
        used += lens[j]
        if (used > width && j !== i) break
        const pause = /[，。；：！？、,;:]$/u.test(words[j].text)
        const badStart = /^[了的过着，。；：！？、,;:]/u.test(words[j + 1]?.text || '')
        const split = /[把给在的与和或将为向于个一]$/u.test(words[j].text)
        const score =
          cost[j + 1] +
          ((used - goal) / size) ** 2 +
          13 +
          (badStart ? 26 : 0) +
          (split ? 5 : 0) -
          (pause ? 7 : 0)
        if (score < cost[i]) {
          cost[i] = score
          next[i] = j + 1
        }
      }
    }
    let index = 0
    rows = []
    for (let i = 0; i < words.length; i = next[i]) {
      const row = { letters: [], size, width: 0 }
      for (const p of words.slice(i, next[i]))
        for (const ch of glyphs(p.text)) {
          row.letters.push({
            ch,
            at: row.width,
            index: index++,
            hot: p.hot && !/^[，。？！,;！、：]/u.test(ch),
          })
          row.width += g.measureText(ch).width
        }
      rows.push(row)
    }
    if (
      rows.length * size * 1.48 <= height &&
      (rows.length === 1 || rows.at(-1).letters.length > 1 || size <= initial * 0.84)
    )
      break
  }
  cache.set(g, { id, rows })
  return rows
}
function curve(g, x, y, len, progress, color, thickness) {
  if (!progress) return
  g.save()
  g.translate(x, y)
  g.fillStyle = color
  g.beginPath()
  const v = len * progress
  g.moveTo(0, 1)
  g.bezierCurveTo(v * 0.14, -2, v * 0.65, -thickness * 1.1, v, 0)
  g.bezierCurveTo(v * 0.88, thickness * 0.36, v * 0.33, 0, 0, thickness * 0.8)
  g.fill()
  g.restore()
}
function printCopy(g, text, word, x, y, w, h, initial, age, level, center = false) {
  font(g, 24)
  const rows = lettering(g, text, word, w, h, initial, center)
  const step = rows[0].size * 1.48
  const height = step * rows.length
  const baseline = y + (h - height) * 0.5 + step * 0.72
  const delay = Math.min(0.046, 0.86 / Math.max(1, text.length))
  rows.forEach((row, i) => {
    const left = x + (center ? (w - row.width) * 0.5 : 0)
    row.letters.forEach(({ ch, index, hot, at }) => {
      const enter = ease((age - 0.16 - delay * index) / 0.44)
      if (!enter) return
      g.save()
      g.globalAlpha *= enter
      g.translate(left + at, baseline + i * step + (1 - enter) * (hot ? 24 : 11) - (hot ? level * 2 : 0))
      g.rotate((1 - enter) * -0.075)
      font(g, row.size, hot ? 680 : 500)
      g.fillStyle = hot ? cinnabar : ink
      g.fillText(ch, 0, 0)
      g.restore()
    })
  })
}
function seal(g, x, y, t, vertical) {
  g.save()
  g.translate(x, y)
  g.rotate(-0.073)
  g.globalAlpha *= ease((t - 0.39) / 0.25)
  const k = 1 + 0.33 * (1 - ease((t - 0.39) / 0.22))
  g.scale(k, k)
  g.strokeStyle = cinnabar
  g.lineWidth = 1.3
  g.beginPath()
  g.roundRect(-1, -1, 21, vertical ? 40 : 21, 3)
  g.stroke()
  g.fillStyle = '#b44930'
  g.beginPath()
  g.roundRect(1, 1, 17, vertical ? 36 : 17, 1)
  g.fill()
  font(g, 15, 600)
  g.textAlign = 'center'
  g.fillStyle = '#ffefe1'
  g.fillText('织', 9.5, 15)
  if (vertical) g.fillText('语', 9.5, 32)
  g.restore()
}
function title(g, word, x, y, w, age, level) {
  let size = Math.min(67, Math.floor(w / Math.max(2, word.length)))
  font(g, size, 650)
  const len = g.measureText(word).width
  glyphs(word).forEach((ch, i) => {
    const p = ease((age - i * 0.079) / 0.42)
    g.save()
    g.globalAlpha *= p
    g.fillStyle = ink
    g.translate(x + g.measureText(glyphs(word).slice(0, i).join('')).width, y + (1 - p) * 21)
    g.scale(1, 1 + level * 0.022)
    g.fillText(ch, 0, 0)
    g.restore()
  })
  curve(g, x, y + 14, len, ease((age - 0.24) / 0.66), cinnabar, 5)
  curve(g, x + len * 0.36, y + 19, len * 0.69, ease((age - 0.31) / 0.69), '#cc915aaa', 1.9)
  return len
}
function passage(g, shot, left, age, level, t, still) {
  const { word, phrase, picture } = shot
  const x = left ? 464 : 41,
    w = 299
  const portrait = !!shot.feeling
  if (shot.live) {
    const p = ease(age / 0.55)
    const center = x + w / 2
    g.save()
    g.globalAlpha *= p
    const size = Math.min(85, Math.floor(284 / word.length))
    font(g, size, 600)
    g.fillStyle = ink
    g.textAlign = 'center'
    g.fillText(word, center, 212 + 18 * (1 - p))
    curve(g, x + 33, 244, w - 78, p, cinnabar, 5)
    seal(g, x + w - 34, 234, age, true)
    for (let i = 0; i < 10; i++) {
      g.beginPath()
      g.lineWidth = i === 4 ? 1.38 : 0.77
      g.strokeStyle = i === 4 ? '#b9542e96' : '#4378666e'
      for (let j = 0; j <= 88; j++) {
        const k = j / 88
        const wave = Math.sin(Math.PI * k) ** 2 * (12 + level * 24)
        const h = wave * Math.sin(k * 10 + i * 0.25 + t * 2.9) * Math.cos(k * 3.5 - t * 0.83)
        g.lineTo(x + 38 + k * 212, 301 + h + (i - 5) * 1.38)
      }
      g.stroke()
    }
    g.restore()
    return
  }
  if (shot.cover) {
    const words = glyphs(phrase)
    const size = Math.min(60, Math.floor((w - 8) / words.length))
    const line = words.length > 9 ? 32 : size
    printCopy(g, phrase, word, x, 83, w, 220, line, age, level, true)
    curve(g, x + 34, 277, w - 68, ease((age - 0.33) / 0.68), cinnabar, 4)
    seal(g, x + w - 22, 265, age, true)
    return
  }
  const vertical =
    ['river', 'book', 'mail'].includes(picture) && word.length <= 4 && phrase.length < 32 && !portrait
  const quote = !portrait && ['garden', 'orbit', 'sport', 'spark'].includes(picture) && phrase.length > 8
  if (vertical) {
    const a = x + 34
    const size = word.length > 3 ? 55 : 67
    let y = 206 - (word.length * size * 1.09 + 44) * 0.5
    g.save()
    g.textAlign = 'center'
    glyphs(word).forEach((ch, i) => {
      const p = ease((age - i * 0.14) / 0.5)
      g.save()
      g.globalAlpha *= p
      g.fillStyle = ink
      font(g, size, 600)
      g.fillText(ch, a, y + size + (1 - p) * 17)
      g.restore()
      y += size * 1.09
    })
    seal(g, a - 11, y + 16, age, true)
    g.restore()
    g.save()
    g.translate(x + 88, 95)
    g.rotate(Math.PI / 2)
    curve(g, 0, 0, 231, ease(age / 0.86), '#a269417e', 1.7)
    g.restore()
    printCopy(g, phrase, word, x + 114, 50, 204, 315, 31, age, level)
  } else if (quote) {
    g.save()
    g.translate(x + 22, 137)
    g.globalAlpha *= ease(age / 0.45)
    font(g, 113, 600)
    g.fillStyle = cinnabar
    g.fillText('“', -40, 1)
    g.restore()
    printCopy(g, phrase, word, x, 98, w, 217, 40, age, level, true)
    const cx = x + w * 0.5
    curve(g, cx - 90, 345, 70, ease((age - 0.42) / 0.62), gold, 1.8)
    curve(g, cx + 19, 345, 70, ease((age - 0.55) / 0.68), gold, 1.8)
    seal(g, cx - 9, 335, age, false)
  } else {
    const len = title(g, word, x, 144, portrait ? 190 : 264, age, level)
    if (portrait) {
      g.save()
      g.translate(x + 204, 59)
      g.scale(0.64, 0.64)
      drawFace(g, { mood: shot.feeling.mood, time: t, age, level, still })
      g.restore()
    } else seal(g, x + len + 12, 113, age, false)
    printCopy(g, phrase, word, x, 176, w, 183, 32, age, level)
  }
}
// A question keeps its wording and punctuation. This moving brush mark is
// decoration only, never a proposed answer or an asserted subject.
function questionInk(g, x, time, age, level) {
  g.save()
  g.translate(x, 171 + Math.sin(time * 2.3) * 3)
  g.rotate(-0.11)
  g.lineCap = 'round'
  for (let i = 0; i < 4; i++) {
    const r = 103 + i * 7 + Math.sin(2 * time + i) * 3
    g.beginPath()
    const start = time * 0.24 + i * 1.74
    g.ellipse(0, 0, r * 0.92, r, -0.26, start, start + 4.4 * ease(age))
    g.lineWidth = i === 2 ? 1.8 : 0.9
    g.strokeStyle = ['#47816866', '#b6894577', '#285c4640', '#b3733d55'][i]
    g.stroke()
  }
  g.beginPath()
  g.moveTo(-46, -30)
  g.bezierCurveTo(-46, -100, 67, -88, 39, -27)
  g.bezierCurveTo(28, -5, -7, -6, -7, 25)
  g.lineWidth = 17
  g.strokeStyle = ink
  g.setLineDash([232, 245])
  g.lineDashOffset = 232 * (1 - ease((age - 0.09) / 1.08))
  g.stroke()
  g.setLineDash([])
  g.beginPath()
  g.arc(-6, 55, (11 + level * 5) * ease((age - 0.57) / 0.27), 0, 2 * Math.PI)
  g.fillStyle = cinnabar
  g.fill()
  g.restore()
}

// Synchronous vector drawing is also used for the frozen map, poster and
// offline film. The picture clock belongs to the node, not to the microphone.
export function drawSpread(g, shot, { age = 8, time = 0, level = 0, still = false, pictureTime = age } = {}) {
  if (shot.picture === 'verse') {
    g.save()
    const v = still ? 8 : age
    const ornament =
      shot.variant === 'pond' ||
      shot.variant === 'quote' ||
      (shot.variant === 'question' && shot.artSide === 'left')
        ? pondVerse
        : riverVerse
    ornament(g, still ? 2 : pictureTime, v, still ? 0 : level, shot.artSide === 'left')
    g.textBaseline = 'alphabetic'
    g.textAlign = 'left'
    if (shot.variant === 'question') {
      const left = shot.artSide === 'left'
      questionInk(g, left ? 163 : 637, still ? 0 : pictureTime, v, level)
      printCopy(g, shot.phrase, '', left ? 307 : 53, 64, 440, 227, 40, v, level, true)
      g.restore()
      return
    }
    printCopy(g, shot.phrase, shot.accent || '', 89, 100, 622, 174, shot.phrase.length > 18 ? 42 : 54, v, level, true)
    curve(g, 337, 268, 118, ease((v - 0.4) / 0.65), cinnabar, 3)
    seal(g, 476, 260, v, false)
    g.restore()
    return
  }
  const paint = art[shot.picture]
  if (!paint) return
  const left = shot.artSide === 'left'
  const t = still ? 0 : pictureTime
  const v = still ? 8 : age
  const p = ease(v / 0.85)
  g.save()
  g.textBaseline = 'alphabetic'
  g.textAlign = 'left'
  g.lineCap = g.lineJoin = 'round'
  // A dry-brush wipe exposes a living scene. The lettering runs on its own
  // stagger and the image never jumps back when the speaker pauses.
  const x = left ? 9 : 354,
    y = 26,
    s = 0.91
  g.save()
  g.translate(x + (left ? -1 : 1) * (1 - p) * 31, y + (1 - p) * 9)
  g.scale(s, s)
  const alpha = smooth(v / 0.32)
  if (p < 1) {
    const edge = 480 * (0.06 + 0.99 * p)
    g.beginPath()
    g.moveTo(left ? 480 : 0, 0)
    for (let i = 0; i <= 400; i += 4) {
      const w = edge + (1 - p) * (31 * Math.sin(i * 0.069) + 17 * Math.cos(i * 1.19)) + (i - 200) * 0.085
      g.lineTo(left ? 480 - w : w, i)
    }
    g.lineTo(left ? 480 : 0, 400)
    g.closePath()
    g.clip()
  }
  g.globalAlpha *= alpha
  paint(g, { time: t, level, still, variant: shot.variant })
  g.restore()
  passage(g, shot, left, v, level, t, still)
  g.restore()
}
