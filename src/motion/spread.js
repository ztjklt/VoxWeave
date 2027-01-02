import { joinedBreaks } from './wordJoins.js'
import { landscapeVisitor, spreadDrawing } from '../pen/library.js'
import { drawPen, strokeMillis } from '../pen/drawing.js'
import { clipInk, sketchablePlate } from './plateInk.js'
import { passageWords } from './passageWords.js'
import { dependentTitle } from './stockSubject.js'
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
const glyphs = (s) => Array.from(s)
const font = (g, size, weight = 500) => {
  g.font = weight + ' ' + size + 'px ' + face
}
const cache = new WeakMap()
export function lettering(g, text, word, width, height, initial, center = false) {
  if (!text) return []
  const id = JSON.stringify([text, word, width, height, initial, center, g.measureText('织语W1').width])
  const prev = cache.get(g)
  if (prev?.id === id) return prev.rows
  const parts = passageWords(text, word)
  const joined = joinedBreaks(parts.map(part => part.text))
  let rows
  for (let size = initial; size >= 8; size--) {
    // Paint uses separate fillText calls, and a bolder face for emphasis.
    // Measure precisely those advances instead of a single kerned string.
    const advances = [new Map(), new Map()]
    const words = []
    let full = 0, oversize = false
    for (const p of parts) {
      const letters = p.letters.map(({ ch, hot }) => {
        const seen = advances[hot ? 1 : 0]
        if (!seen.has(ch)) {
          font(g, size, hot ? 680 : 500)
          seen.set(ch, g.measureText(ch).width)
        }
        return { ch, hot, advance: seen.get(ch) }
      })
      const len = letters.reduce((sum, v) => sum + v.advance, 0)
      full += len
      if (len <= width) words.push({ ...p, letters, len })
      else if (size === 8) {
        for (const v of letters) words.push({ text: v.ch, letters: [v], len: v.advance })
      } else {
        oversize = true
        break
      }
    }
    if (oversize) continue
    const goal = full / Math.max(1, Math.ceil(full / width))
    // A short line is preferable to separating "了" or a punctuation mark.
    const cost = Array(words.length + 1).fill(Infinity),
      next = []
    cost[words.length] = 0
    for (let i = words.length - 1; i >= 0; i--) {
      let used = 0
      for (let j = i; j < words.length; j++) {
        used += words[j].len
        if (used > width && j !== i) break
        const pause = /[，。；：！？、,;:]$/u.test(words[j].text)
        const following = words[j + 1]?.text || ''
        // A segmenter may give the result of a verb its own word. Keep
        // the two together when possible, without crossing a real pause.
        const complement = !pause && /^(?:[完好清懂对错住稳下到开出]了|起来|下来|出来)/u.test(following)
        const badStart = complement || /^[了的过着，。；：！？、,;:]/u.test(following)
        const split = /[把给在的与和或将为向于个一]$/u.test(words[j].text)
        const score =
          cost[j + 1] +
          ((used - goal) / size) ** 2 +
          13 +
          (badStart ? 26 : 0) +
          (words.length === parts.length && joined.has(j + 1) ? 34 : 0) +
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
        for (const { ch, hot, advance } of p.letters) {
          row.letters.push({ ch, at: row.width, index: index++, hot })
          row.width += advance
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
function printCopy(g, text, word, x, y, w, h, initial, age, level, center = false, underline = false, accent = cinnabar) {
  font(g, 24)
  const rows = lettering(g, text, word, w, h, initial, center)
  if (!rows.length) return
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
      g.fillStyle = hot ? accent : ink
      g.fillText(ch, 0, 0)
      g.restore()
    })
    if (underline) {
      // The noun already lives inside the original sentence. Finish its
      // own run with the pen instead of giving it a second title.
      const first = row.letters.findIndex(l => l.hot)
      if (first < 0) return
      const last = row.letters.find((l, i) => i > first && !l.hot)
      const start = row.letters[first].at
      const width = (last?.at ?? row.width) - start
      const progress = ease((age - .44 - row.letters[first].index * delay) / .39)
      curve(g, left + start + 1, baseline + i * step + .19 * row.size,
        Math.max(1, width - 3), progress, gold, row.size * .052)
    }
  })
}
function seal(g, x, y, t, vertical, delay = 0.39) {
  g.save()
  g.translate(x, y)
  g.rotate(-0.073)
  g.globalAlpha *= ease((t - delay) / 0.25)
  const k = 1 + 0.33 * (1 - ease((t - delay) / 0.22))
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
function passage(g, shot, left, age, level, t, still, sharedTitle, drawnSubject) {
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
  // A printed illustration and a hand-drawn one can trade places as an
  // excerpt settles. Both can underline the spoken word in the same line
  // without adding a second, artificial repetition above it.
  if ((drawnSubject || sketchablePlate(shot)) && word && shot.label === word && phrase.includes(word)) {
    if (portrait) {
      g.save()
      g.translate(x + w / 2 - 48, 26)
      g.scale(.6,.6)
      drawFace(g, { mood: shot.feeling.mood, time:t, age, level, still })
      g.restore()
    }
    const top = portrait ? 139 : 52
    printCopy(g, phrase, word, x, top, w, (portrait ? 364 : 339) - top, 48, age, level, true, true)
    return
  }
  if (sharedTitle && !portrait && word && phrase.includes(word)) {
    // One visible heading already anchors the link. Keep the speaker’s
    // wording, let the key phrase carry the accent, and finish below it.
    printCopy(g, phrase, word, x, 51, w, 283, 48, age, level, true)
    const mid = x + w / 2
    curve(g, mid - 73, 352, 51, ease((age - 0.28) / 0.43), gold, 2)
    curve(g, mid + 22, 352, 51, ease((age - 0.28) / 0.43), gold, 2)
    seal(g, mid - 9, 342, age, false)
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
    printCopy(g, phrase, word, x + 108, 45, 206, 325, 38, age, level)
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
    printCopy(g, phrase, word, x, 164, w, 202, 40, age, level)
  }
}
// Keep the rings still. Write the hook and then place its dot, without
// moving the type or implying an answer to the question.
function questionInk(g, x, stroke, dot) {
  g.save()
  g.translate(x, 171)
  g.rotate(-0.11)
  g.lineCap = 'round'
  for (let i = 0; i < 4; i++) {
    const r = 103 + i * 7 + Math.sin(i) * 3
    g.beginPath()
    const start = i * 1.74
    g.ellipse(0, 0, r * 0.92, r, -0.26, start, start + 4.4)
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
  g.lineDashOffset = 232 * (1 - stroke)
  g.stroke()
  g.setLineDash([])
  g.beginPath()
  g.arc(-6, 55, 11 * dot, 0, 2 * Math.PI)
  g.fillStyle = cinnabar
  g.fill()
  g.restore()
}

// A plain fallback is typography only. An assigned scenic quotation still
// has its own pond or ridge and its independent painting clock.
export const plainVerse = shot => shot?.picture === 'verse' &&
  (shot.variant === 'quote' || shot.variant === 'question' || shot.variant === 'emphasis')

// Give the reader the entire line first, then finish its punctuation once.
// No landscape, looping decoration or reaction to microphone level.
const strokeSeconds = 1.45, finishSeconds = 0.35, emphasisSeconds = 0.48
// Keep the whole sentence legible from the first frame. Only the ink
// of the approved run changes, once, from the text colour to cinnabar.
function accentInk(progress) {
  if (progress <= 0) return ink
  if (progress >= 1) return cinnabar
  const channels = [1, 3, 5].map(i => {
    const from = parseInt(ink.slice(i, i + 2), 16)
    const to = parseInt(cinnabar.slice(i, i + 2), 16)
    return Math.round(from + (to - from) * smooth(progress))
  })
  return 'rgb(' + channels.join(',') + ')'
}
export function verseInkDuration(shot) {
  if (!plainVerse(shot)) return 0
  if (shot.variant === 'emphasis') return emphasisSeconds
  if (!shot.writeMark) return 0
  const reading = Math.min(1.65, 0.45 + glyphs(shot.phrase).length * 0.1)
  return reading + strokeSeconds + finishSeconds
}

// Synchronous vector drawing is also used for the frozen map, poster and
// offline film. The picture clock belongs to the node, not to the microphone.
export function drawSpread(g, shot, { age = 8, time = 0, level = 0, still = false, pictureTime = age, sharedTitle = false, plate = 1 } = {}) {
  // Old snapshots may still carry a verb in the title slot. Keep the
  // published sentence, without reassigning its subject during playback.
  if (shot.picture !== 'verse' && shot.picture !== 'scroll' && dependentTitle(shot.word)) {
    if (!shot.phrase) return
    shot = { ...shot, picture: 'verse', variant: 'quote', word: '', accent: '', writeMark: false }
  }
  if (shot.picture === 'verse') {
    g.save()
    const plain = plainVerse(shot)
    const v = plain || still ? 8 : age
    const end = verseInkDuration(shot)
    const pen = (end && !still ? pictureTime - end : 0) + strokeSeconds + finishSeconds
    const stroke = smooth(pen / strokeSeconds)
    if (!plain) {
      const ornament = shot.variant === 'pond' ? pondVerse : riverVerse
      ornament(g, still ? 2 : pictureTime, v, still ? 0 : level, shot.artSide === 'left')
    }
    g.textBaseline = 'alphabetic'
    g.textAlign = 'left'
    if (shot.variant === 'emphasis') {
      // The original public phrase owns the entire field. No borrowed
      // illustration, secondary title, writing mark or decorative seal.
      printCopy(g, shot.phrase, shot.accent, 64, 52, 672, 320, 56, 8, 0, true, false,
        still ? cinnabar : accentInk(pictureTime / emphasisSeconds))
      g.restore()
      return
    }
    if (shot.variant === 'question') {
      const left = shot.artSide === 'left'
      questionInk(g, left ? 163 : 637, stroke, ease((pen - strokeSeconds) / finishSeconds))
      printCopy(g, shot.phrase, '', left ? 307 : 53, 64, 440, 227, 40, v, 0, true)
      g.restore()
      return
    }
    printCopy(g, shot.phrase, shot.accent || '', 89, 100, 622, 174, shot.phrase.length > 18 ? 42 : 54, v, plain || still ? 0 : level, true)
    curve(g, 337, 268, 118, plain ? stroke : ease((v - 0.4) / 0.65), cinnabar, 3)
    if (plain) seal(g, 476, 260, pen, false, strokeSeconds)
    else seal(g, 476, 260, v, false)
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
  // An actual pen stroke owns the whole reveal. Keep the paper fixed
  // underneath the nib, even during an older animated spread's intro.
  const x = left ? 9 : 354,
    y = 26,
    s = 0.91
  g.save()
  const scene = landscapeVisitor(shot)
  const hand = scene?.hand || spreadDrawing(shot)
  const offset = hand ? 0 : 1 - p
  g.translate(x + (left ? -1 : 1) * offset * 31, y + offset * 9)
  g.scale(s, s)
  if (!hand && plate < 1) clipInk(g, plate, left)
  const alpha = hand ? 1 : smooth(v / 0.32)
  if (!hand && p < 1) {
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
  if (hand) {
    g.translate(11,0)
    g.scale(1.88,1.88)
    // The map follows the wire clock. A full scene follows its own
    // entrance, never the looping background or the microphone level.
    const progress = scene?.hand && !still ? Math.min(plate, age * 1000 / strokeMillis) : plate
    drawPen(g, hand, progress)
  } else if (plate > 0) paint(g, { time: t, level, still, variant: shot.variant, visitor: scene?.visitor })
  g.restore()
  passage(g, shot, left, v, level, t, still, sharedTitle, !!hand)
  g.restore()
}
