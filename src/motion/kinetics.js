import { normalizeFormulaNumber } from '../engine/formulaSyntax.js'

const clamp = (n) => Math.min(1, Math.max(0, n))
const smooth = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t))

// Use the director's choice, including the spoken currency unit. The original
// subject is evidence for its entrance only, never for a subsequent correction.
function arrival(shot, age) {
  const { kind, action, accent, label, phrase, source, items = [], priorCount = 0 } = shot
  const first = action === 'introduce'
  const text = first ? [phrase, source] : [phrase]
  const said = (s) => s && text.some((line) => line?.includes(s))
  if (action === 'inspect') {
    const side = kind === 'print' && phrase?.match(shot.flip ? /背面|反面/u : /正面/u)?.[0]
    const word = side || accent
    if (!said(word)) return
    // During a flip the card narrows to its spine. Follow its projected
    // width instead of landing in the space where the front used to be.
    const from = shot.priorFlip || 0
    if (kind === 'print' && from !== (shot.flip || 0)) {
      const turn = from + ((shot.flip || 0) - from) * smooth(age / 1.25)
      const x = 186 + 108 * Math.abs(Math.cos(0.21 + Math.PI * turn))
      return { word, x, y: 209, warm: true }
    }
    return { word, x: 249, y: 164, warm: true }
  }
  const bill = kind === 'receipt'
  const editing = action === 'revise'
  const amount = bill && accent?.match(/^([\d.零〇一二两三四五六七八九十百千点]+)(?:元|块钱|块)$/u)
  if (amount) {
    // Never animate a suffix such as “18元” from a displayed “118元”.
    const token = /[\d.零〇一二两三四五六七八九十百千万亿点]+(?:元|块钱|块)/gu
    if (!text.some((line) => line?.match(token)?.includes(accent))) return
  }
  const value = amount ? (/^\d/u.test(amount[1]) ? amount[1] : normalizeFormulaNumber(amount[1])) : accent
  if (items.length > priorCount || editing) {
    const offset = Math.max(0, items.length - 3)
    const count = items.length - offset
    // No guess when a correction could refer to two equal amounts or the
    // corrected row is no longer in the three visible detail slots.
    const i = items.findLastIndex((item) => item.value === value)
    const changed = editing
      ? i === items.findIndex((item) => item.value === value) && (!bill || shot.priorMain === shot.main)
      : i >= priorCount
    if (i >= 0 && changed && said(accent) && (!bill || amount)) {
      if (i < offset) return
      const row = i - offset
      const y = bill ? (count === 3 ? 218 + 33 * row : 227 + 50 * row) : 209 + 43 * (row - (count - 1) / 2)
      return { word: accent, x: bill ? 314 : 329, y, warm: i % 2 === 1 }
    }
  }
  if (amount) {
    if (shot.main && shot.main !== shot.priorMain && value === shot.main)
      return { word: accent, x: 282, y: 146, warm: true }
    return
  }
  if (editing && (bill || items.length)) return
  const word = first && said(label) ? label : accent
  if (said(word)) return { word, x: 303, y: bill ? 84 : 208 }
}

function dot(g, x, y, r, color) {
  g.beginPath()
  g.arc(x, y, r, 0, Math.PI * 2)
  g.fillStyle = color
  g.fill()
}

// A return acknowledges the existing silhouette, without replaying its text.
function revisit(g, age, color) {
  const t = smooth(age / 0.8)
  g.globalAlpha *= 0.8 * Math.sin(Math.PI * t)
  g.strokeStyle = color
  g.lineWidth = 1.7
  const center = Math.PI * (0.86 - t * 0.72)
  const extent = 0.57 * Math.sin(Math.PI * t)
  for (const a of [center, center + Math.PI]) {
    g.beginPath()
    g.ellipse(186, 209, 165, 195, 0, a - extent, a + extent)
    g.stroke()
    dot(g, 186 + 165 * Math.cos(a - extent), 209 + 195 * Math.sin(a - extent), 2.7, color)
  }
}

// The gutter between the object and the spoken copy is only 80 units wide.
// Keep long phrases on the original node instead of chopping off a qualifier.
function carry(g, word, x, y, t, dark) {
  if (t >= 0.84 || word.length > 10) return
  const rows = /^[\p{Script=Han}]{7,10}$/u.test(word)
    ? [word.slice(0, Math.ceil(word.length / 2)), word.slice(Math.ceil(word.length / 2))]
    : [word]
  g.save()
  g.globalAlpha *= 1 - smooth((t - 0.56) / 0.28)
  g.translate(x, y - 10)
  g.rotate(-0.07 * Math.sin(t * Math.PI))
  const size = 18 - 4 * t
  g.font = '650 ' + size + 'px "PingFang SC","Heiti SC",sans-serif'
  g.textBaseline = 'bottom'
  g.textAlign = 'center'
  g.strokeStyle = dark ? '#0c302ed9' : '#def1e3d9'
  g.fillStyle = dark ? '#ffedc7' : '#0b4945'
  g.lineWidth = 3.2
  for (const [i, row] of rows.entries()) {
    const dy = (i + 1 - rows.length) * (size + 1)
    g.strokeText(row, 0, dy, 78)
    g.fillText(row, 0, dy, 78)
  }
  g.restore()
}

// Local coordinates in the 800 × 424 performance. The sole clock is the
// current public shot's age. Still frames and reduced motion leave no mark.
export function drawArrival(g, shot, { age, dark = false, level = 0 } = {}) {
  if (!(age > 0 && age < 0.86) || !['receipt', 'print', 'idea'].includes(shot?.kind)) return
  const back = shot.action === 'return'
  const cue = !back && arrival(shot, age)
  if (!back && !cue) return
  const color = cue?.warm ? (dark ? '#ffba79' : '#d7532b') : dark ? '#85f4d5' : '#007e73'
  g.save()
  g.lineCap = g.lineJoin = 'round'
  if (back) {
    revisit(g, age, color)
    g.restore()
    return
  }
  const t = smooth((age - 0.035) / 0.59)
  const land = smooth((age - 0.53) / 0.33)
  const energy = clamp(level)
  g.globalAlpha *= smooth(age / 0.086) * (1 - land)
  // A short, fading section of a cubic curve, bending toward the row only
  // at its end. The phrase never crosses the primary number or title.
  function point(p) {
    const q = 1 - p
    return [
      356 * q ** 3 + 3 * p * q * (356 * q + 386 * p) + cue.x * p ** 3,
      404 * q ** 3 + 3 * p * q * (353 * q + (cue.y + 4) * p) + cue.y * p ** 3,
    ]
  }
  const [x, y] = point(t)
  const tail = Math.max(0, t - 0.29 * (1 - land))
  if (tail < t) {
    const start = point(tail)
    const streak = g.createLinearGradient(...start, x, y)
    streak.addColorStop(0, color + '00')
    streak.addColorStop(0.72, color + 'bf')
    streak.addColorStop(1, color)
    g.beginPath()
    g.moveTo(...start)
    for (let i = 1; i <= 10; i++) g.lineTo(...point(tail + ((t - tail) * i) / 10))
    g.strokeStyle = streak
    g.lineWidth = 1.7 + 0.7 * energy
    g.stroke()
  }
  const r = 15 + energy * 4 + land * 7
  const glow = g.createRadialGradient(x, y, 0, x, y, r)
  glow.addColorStop(0, color + 'aa')
  glow.addColorStop(1, color + '00')
  dot(g, x, y, r, glow)
  dot(g, x, y, 3.3 + energy, color)
  dot(g, x, y, 1.9 + energy, '#fffadd')
  if (land > 0) {
    g.strokeStyle = color
    g.lineWidth = 1.8 - land
    g.beginPath()
    g.arc(x, y, 4 + 17 * land, 0, Math.PI * 2)
    g.stroke()
  }
  carry(g, cue.word, x, y, t, dark)
  g.restore()
}
