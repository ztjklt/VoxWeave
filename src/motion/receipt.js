// Centre-origin, paper-space coordinates. No clock, assets or measurements of
// the screen are needed, so seeking and rendering a movie use the same pose.
const ink = '#112f34'
const teal = '#007e73'
const red = '#e85c36'
const type = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'
const clamp = (n) => Math.max(0, Math.min(1, n))
const soften = (n) => clamp(n) ** 2 * (3 - 2 * clamp(n))

function wash(ctx, x, y, u, v, stops) {
  const g = ctx.createLinearGradient(x, y, u, v)
  for (const [at, color] of stops) g.addColorStop(at, color)
  return g
}

function paint(ctx, color, x, y, w, h) {
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, h)
}

function dot(ctx, x, y, r, color) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, 2 * Math.PI)
  ctx.fillStyle = color
  ctx.fill()
}

function outline(ctx) {
  ctx.beginPath()
  ctx.moveTo(-128, -146)
  ctx.bezierCurveTo(-128, -158, -122, -164, -114, -164)
  ctx.lineTo(116, -164)
  ctx.quadraticCurveTo(131, -164, 128, -143)
  ctx.lineTo(128, -11)
  ctx.arc(128, -4, 7, -Math.PI / 2, Math.PI / 2, true)
  ctx.lineTo(128, 158)
  for (let x = 128; x > -128; x -= 8) {
    ctx.lineTo(x - 4, 163)
    ctx.lineTo(x - 8, 158)
  }
  ctx.lineTo(-128, 3)
  ctx.arc(-128, -4, 7, Math.PI / 2, 1.5 * Math.PI, true)
  ctx.closePath()
}

// A slightly lifted corner casts a wider umbra at the bottom. Feather it
// in paper coordinates, as Canvas shadowBlur is fixed in device pixels.
function shadow(ctx, bottom) {
  ctx.save()
  ctx.fillStyle = 'rgb(22, 51, 49)'
  const alpha = ctx.globalAlpha
  for (let i = 20; i > 0; i--) {
    const s = i / 20
    ctx.globalAlpha = alpha * 0.037 * (1 - s * 0.91)
    const edge = 131 + 12 * s * s
    const base = bottom + 4 + 13 * s * s
    ctx.beginPath()
    ctx.moveTo(124, -152)
    ctx.quadraticCurveTo(edge - 7, -138, edge - 7, -98)
    ctx.lineTo(edge, base - 16)
    ctx.quadraticCurveTo(edge, base + 3, edge - 17, base + 3)
    ctx.bezierCurveTo(42, base - 9, -24, base - 8, -116, base - 2)
    ctx.quadraticCurveTo(-130 - 4 * s, base, -126 - 4 * s, base - 14)
    ctx.lineTo(-125, -142)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

// Fixed distribution in the sheet, including when the reel is turning.
const fibers = Array.from({ length: 570 }, (_, i) => [
  ((i * 59.37) % 257) - 129,
  ((i * i * 0.8263 + 23 * i) % 328) - 164,
  0.55 + ((i * 3.57) % 2.4),
])

function paper(ctx) {
  paint(
    ctx,
    wash(ctx, -115, -160, 92, 165, [
      [0, '#fffdf5'],
      [0.37, '#faf7ed'],
      [0.62, '#f6f2e6'],
      [1, '#f2ebdc'],
    ]),
    -132,
    -165,
    264,
    330,
  )
  paint(
    ctx,
    wash(ctx, 0, -164, 0, 161, [
      [0, '#c1bda9'],
      [0.012, '#eeeada'],
      [0.033, '#fffefa'],
      [0.096, '#fffef700'],
      [0.52, '#b6a8870d'],
      [0.75, '#fffdf450'],
      [0.93, '#cabd9d26'],
      [1, '#fffdfa9c'],
    ]),
    -132,
    -165,
    264,
    330,
  )
  ctx.beginPath()
  for (const [x, y, width] of fibers) ctx.rect(x, y, width, 0.47)
  ctx.fillStyle = 'rgba(102, 88, 68, .085)'
  ctx.fill()
  for (let y = -164; y < 164; y += 2.8) paint(ctx, '#9c8b7109', -129, y, 258, 0.45)
  // Light grazing the curved edge.
  paint(
    ctx,
    wash(ctx, -128, 0, 128, 0, [
      [0, '#fffef9'],
      [0.01, '#ffffff72'],
      [0.085, '#ffffff00'],
      [0.87, '#fffef800'],
      [0.965, '#fffcf17d'],
      [1, '#96887357'],
    ]),
    -130,
    -164,
    260,
    331,
  )
}

function heading(ctx, label) {
  ctx.save()
  ctx.translate(-103, -142)
  // Three folded strips, like the folds of a fan.
  for (const [i, color] of [ink, teal, red].entries()) {
    const x = i * 8
    ctx.beginPath()
    ctx.moveTo(x, 4)
    ctx.lineTo(x + 7, -2)
    ctx.lineTo(x + 7, 11)
    ctx.lineTo(x, 17)
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
  }
  ctx.fillStyle = ink
  ctx.font = '600 18px ' + type
  ctx.textBaseline = 'middle'
  ctx.fillText(label, 33, 9, 113)
  ctx.restore()
  ctx.beginPath()
  for (let x = 54; x <= 103; x += 5) {
    ctx.moveTo(x - 4, -128)
    ctx.lineTo(x + 1, -138)
  }
  ctx.lineWidth = 1.5
  ctx.strokeStyle = '#25776e'
  ctx.stroke()
  paint(ctx, ink, -104, -114, 208, 1.3)
}

// Reveal only actual glyphs, never roll through invented intermediate
// amounts. Use the same optical baseline for all digits and their unit.
function amount(ctx, value, unit, x, y, color, progress, large) {
  const str = String(value ?? '')
  if (!str || !progress) return
  const chars = Array.from(str)
  const suffix = String(unit ?? '')
  const digits =
    '700 ' + (large ? 91 : 35) + 'px "DIN Alternate", "Avenir Next Condensed", "Helvetica Neue", ' + type
  const small = '600 ' + (large ? 23 : 14) + 'px ' + type
  ctx.save()
  ctx.textBaseline = 'alphabetic'
  ctx.font = digits
  const tracking = large ? 0.35 : 0
  const widths = chars.map((s) => ctx.measureText(s).width + tracking)
  const height = ctx.measureText('8').actualBoundingBoxAscent || (large ? 65 : 25)
  ctx.font = small
  const gap = large ? 9 : 5
  const width = widths.reduce((sum, n) => sum + n, 0) + (suffix ? gap + ctx.measureText(suffix).width : 0)
  const scale = Math.min(1, (large ? 209 : 130) / width)
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.translate(large ? -width / 2 : -width, height / 2)
  ctx.fillStyle = color
  ctx.font = digits
  const alpha = ctx.globalAlpha
  for (const [i, s] of chars.entries()) {
    const p = clamp((progress - (0.3 * i) / chars.length) / 0.7)
    const lift = 1 - (1 - p) ** 3
    ctx.globalAlpha = alpha * soften(p * 1.5)
    ctx.fillText(s, 0, (1 - lift) * height * 0.44 - Math.sin(p * Math.PI) * height * 0.045)
    ctx.translate(widths[i], 0)
  }
  if (suffix) {
    ctx.font = small
    ctx.globalAlpha = alpha * soften((progress - 0.35) / 0.65)
    ctx.fillText(suffix, gap, large ? -3 : -1)
  }
  ctx.restore()
}

// A single unmarked security pattern occupies the unknown part of the
// sheet. A blank receipt must not forecast how many entries are coming.
function securityPrint(ctx, first, last) {
  if (last === 1) return
  ctx.save()
  ctx.globalAlpha *= 1 - last
  ctx.translate(0, 49 + first * 25)
  ctx.scale(1, 1 - first * 0.5)
  ctx.lineWidth = 0.67
  ctx.strokeStyle = '#007e735a'
  ctx.beginPath()
  for (let i = 0; i <= 23; i++) {
    const t = i / 23
    const y = 13 - 26 * t
    ctx.moveTo(-105, y)
    ctx.bezierCurveTo(-74, y - 47, -43, y + 33, -10, -y)
    ctx.bezierCurveTo(28, -y - 29, 64, 60 - t * 94, 105, y)
  }
  ctx.stroke()
  ctx.restore()
}

function reveal(item) {
  return item?.value != null && item.value !== '' ? clamp(item.reveal ?? 1) : 0
}

export const receiptRowY = (index, count) => count >= 3 ? 15 + index * 33 : 22 + index * 50

function detail(ctx, item, index, state, p) {
  if (!p) return
  const compact = state.rows.length >= 3
  const y = receiptRowY(index, state.rows.length)
  const height = compact ? 30 : 46
  const odd = ((state.rowOffset ?? 0) + index) % 2
  const color = odd ? red : teal
  ctx.save()
  ctx.translate(0, y)
  ctx.globalAlpha *= soften(p * 2)
  paint(ctx, odd ? '#ec603316' : '#007e7316', -128, -height / 2, 256 * (1 - (1 - p) ** 3), height)
  paint(ctx, color, -128, -height / 2, 5, height)
  paint(ctx, color, 115, -1.3, 13, 2.6)
  dot(ctx, -99, 0, 4.5, color)
  ctx.font = '650 16px ' + type
  ctx.fillStyle = ink
  ctx.fillText(String(1 + (state.rowOffset || 0) + index).padStart(2, '0'), -82, 5, 36)
  ctx.translate(101, 0)
  if (compact) ctx.scale(0.8, 0.8)
  amount(ctx, item.value, item.unit ?? state.unit ?? '元', 0, 0, odd ? '#a73f25' : '#006f65', p, false)
  ctx.restore()
}

function perforation(ctx, y) {
  for (let x = -114; x < 114; x += 8) {
    paint(ctx, '#fffef9', x, y + 0.65, 4.8, 1.15)
    paint(ctx, '#677872b3', x, y - 0.4, 4.8, 1)
  }
}

function barcode(ctx) {
  ctx.beginPath()
  let x = -87
  // Decorative thermal lines. This does not encode the amount or any ID.
  for (const [i, w] of Array.from('1121431223112342121113231422311133211312321413').entries()) {
    const width = +w * 0.91
    ctx.rect(x, 117, width, i % 13 < 2 ? 24 : 21)
    x += width + (i % 5 === 0 ? 2.7 : 1.75)
  }
  ctx.fillStyle = '#253f3df0'
  ctx.fill()
  for (const edge of [-102, 102]) {
    paint(ctx, '#637b72', edge - 3, 128, 6, 0.7)
    paint(ctx, '#637b72', edge - 0.35, 125.35, 0.7, 6)
  }
}

function scanLine(ctx, scan, level) {
  if (scan <= 0 || scan >= 1) return
  const y = -127 + 248 * scan
  ctx.save()
  ctx.globalAlpha *= Math.min(1, 9 * scan, 9 * (1 - scan)) * (0.77 + level * 0.23)
  paint(
    ctx,
    wash(ctx, 0, y - 41, 0, y + 7, [
      [0, '#06cdb600'],
      [0.84, '#06cdb646'],
      [0.865, '#fffef3c0'],
      [1, '#06cdb600'],
    ]),
    -128,
    y - 41,
    256,
    48,
  )
  paint(ctx, '#007e73bd', -128, y, 256, 1.2)
  paint(ctx, '#fafdf0', -128, y + 1.2, 256, 0.7)
  ctx.restore()
}

function reel(ctx, bottom, p) {
  const height = 35 * (1 - soften((p - 0.7) / 0.3))
  if (height < 0.25) return
  const y = bottom - height
  paint(
    ctx,
    wash(ctx, 0, y, 0, bottom, [
      [0, '#77796600'],
      [0.12, '#6e715e4d'],
      [0.22, '#eae5d4'],
      [0.44, '#fffdf8'],
      [0.56, '#fffcf2'],
      [0.87, '#c8c6b2'],
      [1, '#888573'],
    ]),
    -128,
    y,
    256,
    height,
  )
  ctx.save()
  ctx.translate(127, y + height * 0.61)
  ctx.scale(0.35, 1)
  dot(ctx, 0, 0, 0.39 * height, '#c1baa4')
  dot(ctx, -2, -0.8, 0.33 * height, '#f7f4e4')
  dot(ctx, 0, 0, 0.22 * height, '#858574')
  ctx.restore()
}

/** Main centre (0, -61). Wire anchors x=128, y=22|72 (3 rows: 15|48|81). */
export function drawReceipt(ctx, state = {}) {
  const open = clamp(state.open ?? 1)
  if (open <= 0) return
  const bottom = -124 + 288 * open
  const progress = clamp(state.mainIn ?? 1)
  const unit = state.unit ?? '元'
  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.globalAlpha *= soften(open * 7)
  if (!state.lightweight) shadow(ctx, bottom)
  ctx.save()
  ctx.beginPath()
  ctx.rect(-139, -167, 278, 167 + bottom)
  ctx.clip()
  outline(ctx)
  ctx.strokeStyle = '#9d988075'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.clip()
  if (state.lightweight) paint(ctx, '#fffaf0', -132, -165, 264, 330)
  else paper(ctx)
  heading(ctx, state.label || '账单')
  if (state.main == null || state.main === '') {
    for (let x = -64; x < 63; x += 48) paint(ctx, '#d3d2c4', x, -55, 32, 5)
  } else amount(ctx, state.main, unit, 0, -61, ink, progress, true)
  perforation(ctx, -4)
  const first = reveal(state.rows?.[0])
  const last = reveal(state.rows?.[1])
  if (!state.lightweight) securityPrint(ctx, soften(first * 1.6), soften(last * 1.6))
  detail(ctx, state.rows?.[0], 0, state, first)
  detail(ctx, state.rows?.[1], 1, state, last)
  detail(ctx, state.rows?.[2], 2, state, reveal(state.rows?.[2]))
  perforation(ctx, 102)
  if (!state.lightweight) barcode(ctx)
  scanLine(ctx, state.scan ?? 0, clamp(state.level ?? 0))
  ctx.restore()
  reel(ctx, bottom, open)
  ctx.restore()
}
