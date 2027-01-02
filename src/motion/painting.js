import { drawSpread } from './spread.js'
import { withBrush } from './brush.js'
import { drawFace } from './face.js'
import { drawWorkbench } from './workbench.js'
import { drawArrival } from './kinetics.js'
import { searchesBill } from './billSearch.js'
import { drawReceipt } from './receipt.js'
import { drawPrint } from './print.js'
import { isSubject, receiptDisclosure } from './partScore.js'
import { drawSubjectBoard } from './subjectBoard.js'

// Units here are map units. The live painter, still exporter and film sampler
// share this one drawing routine. No wall clock, random source or network.
export const W = 800,
  H = 424
const ink = '#1c3932',
  muted = '#35635c',
  accent = '#ac4127',
  teal = '#276252'
const day = { ink, muted, accent, teal }
const night = { ink: '#fff5db', muted: '#aed5c9', accent: '#ffad74', teal: '#8eeaca' }
const serif = '"Forma Sketch","Kaiti SC","STKaiti","Songti SC", "STSong", serif',
  sans = '"Forma Sketch","Kaiti SC","STKaiti","PingFang SC","Heiti SC",sans-serif'
const clamp = (n) => Math.max(0, Math.min(1, n))
const ease = (n) => 1 - (1 - clamp(n)) ** 3
const smooth = (n) => clamp(n) ** 2 * (3 - 2 * clamp(n))
function stroke(g, points, color, width = 1) {
  g.beginPath()
  g.moveTo(...points[0])
  for (const p of points.slice(1))
    if (p.length === 2) g.lineTo(...p)
    else g.bezierCurveTo(...p)
  g.strokeStyle = color
  g.lineWidth = width
  g.stroke()
}
function dot(g, x, y, r, color) {
  g.beginPath()
  g.arc(x, y, r, 0, Math.PI * 2)
  g.fillStyle = color
  g.fill()
}
function font(g, size, weight = 500, family = sans) {
  g.font = weight + ' ' + size + 'px ' + family
}
function write(g, t, x, y, size, width, color = ink, weight = 500, family = sans) {
  if (!t) return
  font(g, size, weight, family)
  const len = g.measureText(t).width
  if (len > width) font(g, Math.floor((size * width) / len), weight, family)
  g.fillStyle = color
  g.fillText(t, x, y)
}
function lines(g, s, w, em) {
  const at = em && g.measureText(em).width <= w ? s.indexOf(em) : -1
  const tokenize = (part) => part.match(/\d+(?:[.,]\d+)?(?:元|块钱|块|%|秒|分钟)?|[a-zA-Z]+|./gu) || []
  const chunks =
    at < 0 ? tokenize(s) : [...tokenize(s.slice(0, at)), em, ...tokenize(s.slice(at + em.length))]
  const result = []
  let line = ''
  for (const ch of chunks) {
    if (line && g.measureText(line + ch).width > w && !/^[，、。！？,.]/u.test(ch)) {
      result.push(line)
      line = ''
    }
    line += ch
  }
  if (line) result.push(line)
  return result
}
function words(g, str, x, y, w, h, age, em = '', strong = false, { ink, accent } = day, initialSize) {
  const s = str?.trim() || ''
  let size = initialSize || (strong ? 45 : 27),
    rows = []
  const smaller = Math.floor(size * 0.9)
  while (size >= 15) {
    font(g, size, strong ? 700 : 500, strong ? serif : sans)
    rows = lines(g, s, w, em)
    const orphan = rows.length > 1 && Array.from(rows.at(-1)).length <= 2
    if ((rows.length * size * 1.4 <= h && !(orphan && size > smaller)) || size === 15) break
    size--
  }
  // If shrinking cannot save a line, balance the same number of rows
  // without splitting the highlighted phrase, a number or its unit.
  if (rows.length > 1 && g.measureText(rows.at(-1)).width < w * 0.36) {
    for (const fraction of [0.88, 0.76, 0.64]) {
      const balanced = lines(g, s, w * fraction, em)
      if (balanced.length !== rows.length) break
      rows = balanced
    }
  }
  const start = em ? s.indexOf(em) : -1
  let rank = 0,
    offset = 0
  for (const row of rows) {
    let dx = x
    for (const ch of row.match(/\d+(?:\.\d+)?|[a-zA-Z]+|./gu) || []) {
      const p = ease((age - 0.019 * Math.min(26, rank++)) / 0.5)
      const marked = start >= 0 && offset >= start && offset < start + em.length
      g.save()
      g.globalAlpha *= p
      g.fillStyle = marked ? accent : ink
      g.fillText(ch, dx, y + size + 13 * (1 - p), w)
      g.restore()
      dx += g.measureText(ch).width
      offset += ch.length
    }
    y += size * 1.37
  }
}
function halo(g, time, level) {
  const r = g.createRadialGradient(206, 207, 17, 206, 207, 204)
  r.addColorStop(0, '#7feaca55')
  r.addColorStop(0.72, '#64dbb71a')
  r.addColorStop(1, '#52a89300')
  g.fillStyle = r
  g.fillRect(0, 0, W, H)
  g.save()
  g.translate(186, 209)
  g.rotate(0.18 * Math.sin(time * 0.6))
  g.lineWidth = 0.85
  for (let i = 0; i < 4; i++) {
    const a = 165 + i * 4 + level * 2
    g.strokeStyle = i === 1 ? '#9ee3cd4a' : '#9ee3cd24'
    g.beginPath()
    g.ellipse(0, 0, a, 182 - i * 9, i * 0.57, 0, Math.PI * 2)
    g.stroke()
    const t = 0.28 * time + i * 1.45
    dot(g, a * Math.cos(t), a * Math.sin(t), 1.9 + level, i % 2 ? '#f1bd87bb' : '#a2e4cfaa')
  }
  g.restore()
}
function paper(g) {
  const b = g.createLinearGradient(0, 0, W, H)
  b.addColorStop(0, '#c7e5d5')
  b.addColorStop(0.56, '#e9f0df')
  b.addColorStop(1, '#f6efda')
  g.fillStyle = b
  g.fillRect(0, 0, W, H)
  const r = g.createRadialGradient(240, 188, 14, 240, 188, 317)
  r.addColorStop(0, '#5bb6a167')
  r.addColorStop(0.79, '#58ad9a19')
  r.addColorStop(1, '#52a89300')
  g.fillStyle = r
  g.fillRect(0, 0, 600, H)
  for (let i = 0; i < 12; i++)
    stroke(
      g,
      [
        [-24, 310 + i * 9],
        [88, 285 + i * 6, 268, 499 + i * 6, 432, 342 + i * 7],
      ],
      '#15705f15',
      0.85,
    )
  for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) dot(g, 712 + i * 10, 24 + j * 10, 0.8, '#09403b40')
  g.strokeStyle = '#1d796533'
  g.lineWidth = 1.2
  g.setLineDash([1, 6])
  g.beginPath()
  g.arc(183, 210, 165, 0, Math.PI * 2)
  g.stroke()
  g.setLineDash([])
}
function ring(g, r, color, width) {
  g.beginPath()
  g.arc(0, 0, r, 0, Math.PI * 2)
  g.strokeStyle = color
  g.lineWidth = width
  g.stroke()
}
function magnifier(g, x, y, phase, under) {
  if (phase <= 0) return
  g.save()
  g.translate(x, y)
  g.globalAlpha *= phase
  g.scale(0.81 + 0.19 * phase, 0.81 + 0.19 * phase)
  g.shadowColor = '#132e3285'
  g.shadowBlur = 18
  g.shadowOffsetX = 6
  g.shadowOffsetY = 12
  stroke(
    g,
    [
      [42, 43],
      [111, 114],
    ],
    ink,
    20,
  )
  ring(g, 59, '#153e40', 10)
  g.shadowColor = 'transparent'
  stroke(
    g,
    [
      [50, 51],
      [106, 109],
    ],
    '#d69658',
    11,
  )
  stroke(
    g,
    [
      [53, 51],
      [105, 104],
    ],
    '#f5cf98',
    2,
  )
  if (under) {
    g.save()
    g.beginPath()
    g.arc(0, 0, 55, 0, 2 * Math.PI)
    g.clip()
    g.scale(1.52, 1.52)
    g.translate(-x, -y)
    under()
    g.restore()
  }
  const lens = g.createLinearGradient(-44, -40, 53, 45)
  lens.addColorStop(0, '#dcffffaa')
  lens.addColorStop(0.48, '#8ef1ee15')
  lens.addColorStop(1, '#22473826')
  dot(g, 0, 0, 56, lens)
  ring(g, 61, '#cc9558', 2)
  ring(g, 55, '#f8deac', 1)
  stroke(
    g,
    [
      [-45, -10],
      [-42, -28, -26, -44, -6, -47],
    ],
    '#ffffffce',
    4,
  )
  g.restore()
}
function link(g, x0, y0, x1, y1, amount, color) {
  if (amount <= 0) return
  g.save()
  g.setLineDash([Math.max(0.01, amount * (x1 - x0 + Math.abs(y1 - y0) + 10)), 1000])
  stroke(
    g,
    [
      [x0, y0],
      [x0 + 52, y0, x1 - 62, y1, x1, y1],
    ],
    color,
    2,
  )
  g.setLineDash([])
  dot(g, x0, y0, 3.4, color)
  if (amount > 0.9) dot(g, x1, y1, 3.4, color)
  g.restore()
}
function heroIdea(g, shot, age, dark) {
  const p = shot.action === 'introduce' ? ease(age / 0.92) : 1
  g.save()
  const wash = g.createLinearGradient(-100, -135, 120, 110)
  wash.addColorStop(0, '#1e8177')
  wash.addColorStop(1, '#083636')
  for (let i = 0; i < 14; i++) {
    const turn = i * 0.17 + (0.25 - p * 0.25) * i
    g.rotate(turn)
    g.beginPath()
    g.ellipse(0, 0, 145, 107, 0, 0, 2 * Math.PI)
    g.lineWidth = 0.85
    g.strokeStyle = dark ? '#8eeaca65' : '#095f5c65'
    g.stroke()
    g.rotate(-turn)
  }
  dot(g, 0, 0, 124 * p, wash)
  dot(g, 95, -84, 15 * p, '#ea6940')
  g.textAlign = 'center'
  g.globalAlpha *= p
  const s = shot.label || '观点',
    half = Math.ceil(s.length / 2)
  if (s.length <= 6) write(g, s, 0, 12, 42, 203, '#fff6de', 700, serif)
  else {
    write(g, s.slice(0, half), 0, -8, 34, 192, '#fff6de', 700, serif)
    write(g, s.slice(half), 0, 36, 34, 192, '#fff6de', 700, serif)
  }
  g.restore()
}
// A spoken aside has its own ink gesture. Alongside a concrete object
// the same portrait moves to the margin, preserving the object and its data.
function reaction(g, feeling, frame, alone, colors) {
  const { age, time, level } = frame
  const enter = ease(age / 0.42)
  const { word, mood } = feeling
  g.save()
  g.globalAlpha *= enter
  const size = alone ? 306 : 91
  g.translate(alone ? 187 : 698, (alone ? 201 : 53) + (1 - enter) * 18)
  const k = (size / 160) * (0.76 + 0.24 * enter)
  g.scale(k, k)
  g.translate(-80, -80)
  drawFace(g, { mood, age, time, level, still: frame.still })
  g.restore()
  const x = alone ? 401 : 586,
    y = alone ? 152 : 64,
    w = alone ? 342 : 70
  g.save()
  g.globalAlpha *= ease((age - 0.09) / 0.35)
  g.translate(x, y)
  g.rotate(alone ? -0.045 : -0.09)
  const sizeWord = Math.min(alone ? 73 : 23, Math.floor(w / word.length))
  font(g, sizeWord, 600, serif)
  const len = Math.min(w, g.measureText(word).width)
  if (!alone) g.translate(w - len - 6, 0)
  g.fillStyle = colors.accent
  g.fillText(word, 0, 0, w)
  const end = len * ease((age - 0.19) / 0.46)
  if (end > 1) {
    stroke(
      g,
      [
        [0, 11],
        [end * 0.22, 5, end * 0.67, 7, end, 10],
      ],
      colors.accent,
      alone ? 3 : 1.2,
    )
    stroke(
      g,
      [
        [3, 14],
        [end * 0.41, 10, end * 0.78, 10, end * 0.9, 13],
      ],
      colors.accent,
      alone ? 1 : 0.6,
    )
  }
  g.restore()
}

function wash(g, age, level) {
  g.save()
  g.translate(186, 213)
  g.rotate(-0.1)
  const w = g.createRadialGradient(0, 0, 15, 0, 0, 182)
  w.addColorStop(0, '#55977d2b')
  w.addColorStop(0.72, '#80a78a18')
  w.addColorStop(1, '#accbb300')
  dot(g, 0, 0, 182, w)
  g.globalAlpha *= ease(age / 0.68)
  for (let i = 0; i < 3; i++) {
    g.beginPath()
    g.ellipse(0, 0, 161 + 2 * i + level * 2, 153 + i * 4, 0.11 * i, 1.72, 1.72 + ease(age / 0.63) * 3.85)
    g.lineWidth = i === 0 ? 1.12 : 0.64
    g.strokeStyle = ['#47766260', '#3a705245', '#28654b27'][i]
    g.stroke()
  }
  for (const [x, y, r] of [
    [-121, -115, 3.6],
    [-113, -130, 1.5],
    [-131, -124, 1],
    [141, 108, 2.4],
    [152, 100, 1.4],
  ])
    dot(g, x, y, r, '#a851317d')
  g.restore()
}
export function paintPerformance(g, shot, frame = {}) {
  const colors = frame.dark ? night : day
  const { ink, muted, accent, teal } = colors
  const { age = 5, time = 5, level = 0, preview = '', previewAge = 5 } = frame
  const { kind, action, items = [], main = '', unit = '', phrase = '', label = '', priorCount = 0 } = shot
  const receipt = kind === 'receipt',
    print = kind === 'print'
  const desk = ['software', 'media', 'document'].includes(kind)
  const first = action === 'introduce'
  const enter = first ? ease(age / 0.85) : 1
  const turning = print && (shot.priorFlip || 0) !== (shot.flip || 0)
  const scanTime = preview === 'inspect' ? previewAge : action === 'inspect' && !turning ? age : 10
  const lens = ease(scanTime / 0.35) * (1 - smooth((scanTime - 1.85) / 0.48))
  const scan = lens > 0 ? clamp(scanTime / 2.3) : 0
  const pulse = level * 1.6 + Math.sin(time * 1.3) * 0.65
  const revise = action === 'revise'
  const reveals = items.map((item, i) =>
    i < priorCount && !revise ? 1 : ease((age - 0.12 - Math.max(0, i - priorCount) * 0.23) / 0.73),
  )
  g.save()
  g.beginPath()
  g.rect(0, 0, W, H)
  g.clip()
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.textAlign = 'left'
  g.textBaseline = 'alphabetic'
  g.clearRect(0, 0, W, H)
  if (shot.picture) {
    drawSpread(g, shot, { ...frame, age, time, level, still: frame.still || (!time && age >= 5) })
    g.restore()
    return
  }
  const sheet = receipt && !items.length && main != null && main !== ''
  if (frame.landscape || sheet) {
    if (!sheet) wash(g, action === 'introduce' ? age : 8, level)
  }
  else if (frame.dark) halo(g, time, level)
  else paper(g)
  const pose = { age, time, level, still: frame.still || (!time && age >= 5) }
  if (isSubject(shot) && (frame.landscape || sheet || (receipt && items.length))) {
    drawSubjectBoard(g, shot, frame, { colors, magnifier, link })
    if (shot.feeling) reaction(g, shot.feeling, pose, false, colors)
    g.restore()
    return
  }
  if (kind === 'aside' && shot.feeling) {
    reaction(g, shot.feeling, pose, true, colors)
    const s = phrase.trim()
    if (s !== shot.feeling.word) words(g, s, 403, 192, 346, 189, age, shot.feeling.word, false, colors, 35)
    g.restore()
    return
  }
  const cx = 186,
    cy = 209 + pulse
  const flip = (shot.priorFlip || 0) + ((shot.flip || 0) - (shot.priorFlip || 0)) * smooth(age / 1.25)
  const split =
    print && items.length && flip === 0 && action === 'expand'
      ? 0.78 * Math.sin(Math.PI * smooth(age / 2))
      : 0
  const disclosure = receipt && receiptDisclosure(shot)
  function drawSubject(g) {
    g.save()
    g.translate(cx, cy + (1 - enter) * 24)
    g.rotate(receipt ? -0.048 - 0.08 * (1 - enter) : 0)
    if (receipt)
      drawReceipt(g, {
        label: disclosure.label,
        search: searchesBill(shot),
        open: enter,
        main,
        unit,
        mainIn: shot.priorMain === main ? 1 : ease((age - 0.22) / 0.65),
        level,
        time,
        scan,
        rowOffset: Math.max(0, items.length - 3),
        rows: items.slice(-3).map((it, i) => ({ ...it, reveal: reveals[Math.max(0, items.length - 3) + i] })),
      })
    else if (print) drawPrint(g, { open: enter, split, flip, time, level, layer: 'all' })
    else if (desk)
      drawWorkbench(g, {
        kind,
        open: enter,
        age: preview ? previewAge : age,
        time,
        level,
        action: preview || action,
        count: shot.steps,
        priorCount: shot.previousSteps,
      })
    else heroIdea(g, shot, age, frame.dark)
    g.restore()
  }
  const subject = () => (frame.landscape ? withBrush(g, drawSubject) : drawSubject(g))
  subject()
  if (receipt || print) magnifier(g, 144 + 71 * Math.sin(scan * 2.5), 137 + scan * 106, lens, subject)
  const x = 406
  const heading = desk
    ? label
    : receipt
      ? (items.length ? disclosure.title : label) || '账单'
      : print
        ? label || '卡面'
        : items.length
          ? action === 'compare'
            ? '对照'
            : '举例'
          : '观点'
  const title =
    receipt && action === 'inspect' && !items.length
      ? phrase.match(/搜不到|查不到|找不到|核对|查账|查询|查找|搜索/u)?.[0] || heading
      : heading
  g.save()
  const titleIn = first ? ease((age - 0.12) / 0.65) : 1
  g.globalAlpha = titleIn
  g.translate(0, 8 * (1 - titleIn))
  stroke(
    g,
    [
      [x, 61],
      [x + 30, 61],
    ],
    accent,
    4,
  )
  write(g, title, x + 46, 71, 27, shot.feeling ? 128 : 242, disclosure.warning ? accent : ink, 600)
  g.restore()
  const count = items.length
  if (!count) {
    if (receipt && main) {
      const p = ease((age - (first ? 0.27 : 0)) / 0.62)
      g.save()
      g.globalAlpha = p
      const size = 112 + (1 - p) * 23 + level * 2
      font(g, size, 720, 'Georgia, "Times New Roman", serif')
      g.fillStyle = ink
      g.fillText(main, x - 3, 212 + (1 - p) * 18, 266)
      const len = Math.min(266, g.measureText(main).width)
      write(g, unit, x + len + 10, 208, 34, 66, teal, 600)
      stroke(
        g,
        [
          [x + 3, 231],
          [x + len * 0.27, 227, x + len * 0.64, 226, x + len * p, 229],
        ],
        accent,
        3,
      )
      g.restore()
      words(g, phrase, x, 252, 346, 135, age, shot.accent, false, colors)
    } else {
      words(g, phrase, x, 102, 347, 249, age, shot.accent, true, colors)
    }
  } else {
    const subset = items.slice(-3)
    const height = subset.length === 3 ? 89 : 126
    const top = subset.length === 3 ? 128 : 158
    const offset = count - subset.length
    for (const [index, item] of subset.entries()) {
      const j = offset + index,
        tint = j % 2 === 0 ? teal : accent
      const y = top + index * height
      const p = reveals[j]
      const start = receipt
        ? cy + (subset.length === 3 ? [9, 42, 75][index] : index === 0 ? 18 : 68)
        : cy + (index - (subset.length - 1) / 2) * 43
      link(g, receipt ? 314 : 329, start, 406, y, p, tint)
      if (!p) continue
      g.save()
      g.translate(18 * (1 - p), 1 - p)
      g.globalAlpha = p
      if (receipt) {
        const size = subset.length > 2 ? 52 : 74
        const ty = y + size * 0.22
        font(g, size, 700, 'Georgia, "Times New Roman", serif')
        g.fillStyle = tint
        g.fillText(item.value, 431, ty, 240)
        const len = Math.min(240, g.measureText(item.value).width)
        write(g, item.unit, 441 + len, ty, 26, 70, ink, 650)
        if (item.label) write(g, item.label, 433, ty + 30, 20, 308, ink, 500)
      } else {
        const layer = /线稿|线条|轮廓/u.test(item.value)
          ? 'line'
          : /底色|背景色|底版|底图|底板|色块/u.test(item.value)
            ? 'base'
            : ''
        if (print && layer) {
          g.save()
          g.translate(473, y)
          g.scale(0.29, 0.29)
          const thumb = (ctx) => drawPrint(ctx, { open: 1, split: 0, flip: 0, time: 0, level: 0, layer })
          if (frame.landscape) withBrush(g, thumb)
          else thumb(g)
          g.restore()
        }
        const startX = print && layer ? 531 : 435
        write(g, item.value, startX, y + 12, 36, 754 - startX, tint, 700, serif)
      }
      g.restore()
    }
    if (offset && !shot.feeling) write(g, '+' + offset, 687, 68, 19, 70, muted, 570)
    const footer =
      phrase.length > 23 && shot.accent && phrase.includes(shot.accent)
        ? phrase.split(/[，,。！？]/u).find((p) => p.includes(shot.accent)) || phrase
        : phrase
    words(g, footer, x, 351, 356, 60, age, '', false, { ink: muted, accent }, 18)
  }
  if (preview === 'expand') {
    const t = smooth(previewAge / 0.35)
    g.globalAlpha = 0.87 * t
    const y = cy + (count ? 67 : 17)
    link(g, 318, y, 385, y - 21, t, teal)
    for (let i = 0; i < 3; i++) dot(g, 360 + i * 9, y + 7, 1.9 + Math.sin(6 * previewAge - i), teal)
  }
  if (shot.feeling) reaction(g, shot.feeling, pose, false, colors)
  drawArrival(g, shot, { age, dark: frame.dark, level })
  g.restore()
}
