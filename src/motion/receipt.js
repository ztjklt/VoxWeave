import { drawBillSearch } from './billSearch.js'
import { drawPen } from '../pen/drawing.js'

// Centre-origin, paper-space coordinates. No clock, assets or measurements of
// the screen are needed, so seeking and rendering a movie use the same pose.
const ink = '#203830'
const teal = '#326856'
const red = '#ae4b32'
const type = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'
const titleType = '"Kaiti SC", "STKaiti", "Songti SC", "STSong", serif'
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

// Run the pen round the leading edge and along the paper, then lift it
// for a second pass at the corners. Keep the original clipping and the
// measured receipt rows. No new glyphs or pretend payment/approval seals.
function edgeInk(w) {
  const r = w-3, a = Math.round(w*.46)
  return ['edge'+w,'','',[
    'p M-'+r+' -86 Q-'+(w-1)+' -112 -'+r+' -147 Q-'+r+' -161 -'+(w-17)+' -160 '+
      'C-'+a+' -164 '+a+' -157 '+(w-14)+' -160 Q'+r+' -160 '+r+' -148 Q'+w+' -109 '+(r-1)+' -70',
    'h M-'+(w-9)+' -145 Q-'+(w-9)+' -156 -'+(w-21)+' -156 L-'+a+' -157',
    's M-'+r+' -97 C-'+(w-8)+' -14 -'+(w+1)+' 65 -'+r+' 137 Q-'+(w-1)+' 159 -'+(w-19)+' 157',
    'p M'+r+' -81 Q'+(r-4)+' 26 '+r+' 140 Q'+(r+1)+' 158 '+(r-12)+' 157 L'+a+' 157',
    's M-'+(w-18)+' 157 Q-'+a+' 154 0 158 L'+(w-24)+' 157',
    'h M'+(r-5)+' 121 Q'+(r-1)+' 154 '+(r-18)+' 153 L'+a+' 153',
  ]]
}
const stockEdges = [edgeInk(128), edgeInk(320)]
const amountInk = ['bill-line','','',[
  'o M-113 1 C-64 -3 15 1 112 -2',
  'r M-119 0 C-62 -5 34 2 118 -2',
  'h M-106 3 Q-62 0 -19 2',
]]

// The reading glasses rest on unmarked pages. Draw the upper folds
// first so that the pen follows the paper out of the reel.
const reading = ['bill-reading', '', '', [
  'bw M-86 -43 Q-49 -74 -4 -32 Q32 -66 84 -53 L92 46 Q46 36 3 66 Q-36 34 -89 52 Z',
  'p M-4 -32 Q-5 12 3 66',
  '_s M-4 -31 Q9 -2 9 61 L3 66 Q-3 29 -4 -31',
  'pj M-86 -33 L-98 -27 L-104 73 Q-49 63 -12 78 Q4 91 21 75 Q54 59 103 61 L94 -44 L85 -47 L92 46 Q48 36 3 66 Q-38 34 -89 52 Z',
  'sa M-89 52 Q-36 34 3 66 Q44 37 92 46 L94 55 Q45 50 4 76 Q-39 56 -94 67 Z',
  's M-92 60 Q-69 53 -42 55 M21 61 Q46 48 75 49',
  'pc M-63 47 Q-62 67 -68 91 L-56 83 L-46 95 Q-41 72 -44 46 Q-51 44 -63 47 Z',
  'o M-59 55 L-61 75',
  'p M-72 5 L-56 -54 Q-51 -72 -37 -65 M65 -22 L25 -70 Q13 -84 3 -72',
  'ba M-64 4 C-69 44 -19 50 -13 14 Q-11 -8 -24 -9 Q-45 -12 -64 4 Z',
  'ba M9 -6 C14 29 64 22 61 -12 Q59 -30 45 -29 Q21 -26 9 -6 Z',
  'p M-71 6 Q-37 -17 -15 -6 Q-4 -14 9 -10 Q33 -36 66 -24',
  'o M-12 2 Q-2 -6 10 -3 M-69 3 L-61 1 M58 -22 L66 -24',
  '_s M-56 30 Q-22 49 -12 12 Q-9 17 -11 23 C-18 47 -44 47 -56 30 Z M25 14 Q57 21 62 -12 C79 3 57 37 25 14 Z',
  'w M-53 13 L-46 4 M-46 18 L-37 6 M24 -6 L29 -13 M32 -2 L40 -13',
]]

// One continuous deckle edge. Avoid faux registration marks, perforations
// and the pair of notches that used to cut through the first detail band.
function outline(ctx, w) {
  ctx.beginPath()
  ctx.moveTo(-w, -152)
  ctx.quadraticCurveTo(-w, -163, 10 - w, -163)
  ctx.bezierCurveTo(-w * 0.5, -165, w * 0.25, -161, w - 10, -163)
  ctx.quadraticCurveTo(w, -163, w, -151)
  ctx.bezierCurveTo(w - 2, -36, w + 2, 77, w, 154)
  ctx.quadraticCurveTo(w, 161, w - 8, 160)
  const span = w - 8
  const steps = Math.round(span / 9)
  for (let i = 1; i <= steps; i++) {
    const x = span * (1 - 2 * i / steps)
    ctx.quadraticCurveTo(x + span / steps, 162 + Math.sin(i * 5), x, 160 + Math.sin(i * 1.73))
  }
  ctx.quadraticCurveTo(-w, 161, -w, 152)
  ctx.bezierCurveTo(2 - w, 42, -w - 2, -69, -w, -152)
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

// Keep one *continuous* piece of this public utterance. Do not splice a
// product onto an amount from another clause, an older shot or an estimate.
function receiptNote(shot) {
  const phrase = shot.phrase?.trim() || ''
  if (!phrase || phrase.length > 100 || !['introduce', 'focus', 'expand'].includes(shot.action)) return ''
  const text = phrase.replace(/[。！!.]$/u, '')
  if (/[。！？?；;“”「」"《》\n]|不|并非|没有|更正|改成|撤|取消|否认|如果|假如|可能|预计|大约|至少|至多|左右|未确认|据说|听说|别记|隐私|保密|卡号|账号|电话|姓名|地址|证件|密码/u.test(text)) return ''
  const money = /(\d{1,7}(?:\.\d{1,2})?|[零〇一二两三四五六七八九十百千]+(?:点[零〇一二三四五六七八九]{1,2})?)\s*(元|块钱?)/gu
  const [match, other] = text.matchAll(money)
  if (!match || other || (shot.unit ?? '元') !== '元') return ''
  // The director already supplies the exact spoken token for Han numerals.
  // Never derive or rewrite a monetary value from the note.
  if (/^\d/u.test(match[1]) ? match[1] !== String(shot.main) : match[0] !== shot.accent) return ''
  const before = text.slice(0, match.index).trim()
  const after = text.slice(match.index + match[0].length).trim()
  if (/[\d.零〇十百千万亿点负+−-]$/u.test(before) || /\d/u.test(before + after)) return ''
  let note = after.match(/^的(.+)$/u)?.[1]
  if (!note && after) note = after.match(/^[，,]\s*((?:用于|用在|购买了?|买了|支付了?).+)$/u)?.[1]
  if (!note && !after) {
    const head = before.replace(/(?:[，,]\s*)?(?:(?:合计|总额|金额|共计|一共|共|总共|花了|花费|价格)(?:是|为|[:：])?|是|为)$/u, '')
    const part = head.split(/[，,]/u).at(-1)?.trim() || ''
    note = part.match(/(?:项目|用途|事由|品名)(?:是|为|[:：])\s*(.+)$/u)?.[1] ||
      part.match(/(?:用于|用在|购买了?|买了|支付了?).+$/u)?.[0] ||
      part.match(/^[\p{Script=Han}A-Za-z ]{2,15}(?:费|费用|款)$/u)?.[0]
  }
  if (!note || !/^[\p{Script=Han}A-Za-z][\p{Script=Han}A-Za-z ]{1,17}$/u.test(note)) return ''
  if (/账单|帐单|发票|小票|收据|金额|总额|明细|这笔|那笔|第.+笔|卡号|收款人|银行|[零〇十百千万亿]元|[的为是了]$/u.test(note)) return ''
  return /^(?:一笔|一次|一项|这次)?(?:交易|消费|支付|付款|支出|开销|费用|款项|项目|商品|东西|物品|记录|退款|订单|账款)$/u.test(note) ? '' : note
}

// Single and itemised presentations are distinguished by actual parts,
// never by comparing prices. Equal-price items retain separate targets.
export function receiptFace(shot) {
  if (shot.kind !== 'receipt' || shot.picture || shot.items?.length || shot.main == null || shot.main === '') return null
  const status = shot.lookup || (shot.action === 'inspect' ? shot.accent : '')
  const operation = status && /^(?:[\p{Script=Han}]{1,10}|[查找翻][到出](?:来)?\d{1,3}笔)$/u.test(status) &&
    !/[元块]/u.test(status) ? status : ''
  return {
    note: receiptNote(shot),
    status: shot.action === 'revise' ? '更正' : operation || (shot.statedTotal ? '口述总额' : ''),
    inset: !!shot.feeling,
  }
}

// A tapered ink rule with a second, lighter hair. Both stop within the paper.
function rule(ctx, x, y, length) {
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.bezierCurveTo(x + length * 0.18, y - 2.8, x + length * 0.68, y, x + length, y - 0.9)
  ctx.bezierCurveTo(x + length * 0.84, y + 0.8, x + length * 0.22, y + 0.2, x, y + 1.4)
  ctx.closePath()
  ctx.fillStyle = '#3053468c'
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(x + 4, y + 3)
  ctx.quadraticCurveTo(x + length * 0.15, y + 1, x + length * 0.46, y + 2)
  ctx.lineWidth = 0.65
  ctx.strokeStyle = '#58736480'
  ctx.stroke()
}

function heading(ctx, label, face, summary) {
  ctx.save()
  ctx.fillStyle = ink
  ctx.font = '600 ' + (face ? 29 : summary ? 30 : 21) + 'px ' + titleType
  ctx.textBaseline = 'middle'
  ctx.fillText(label, face ? -272 : -104, face ? -119 : -133, face ? 260 : 205)
  if (face?.status) {
    ctx.textAlign = 'right'
    ctx.font = '600 22px ' + type
    ctx.fillStyle = face.status === '更正' ? red : teal
    ctx.fillText(face.status, face.inset ? 172 : 264, -111, 174)
  }
  ctx.restore()
  if (!face) rule(ctx, -104, -111, 208)
}

// A monetary value and its unit arrive as a single group. One shared
// opacity and baseline avoids fleeting partial prices on long decimals.
function amount(ctx, value, unit, x, y, color, progress, large, wide = false) {
  const str = String(value ?? '')
  if (!str || !progress) return
  const chars = Array.from(str)
  const suffix = String(unit ?? '')
  const digits =
    '700 ' + (wide ? 124 : large ? 91 : 35) + 'px "DIN Alternate", "Avenir Next Condensed", "Helvetica Neue", ' + type
  const small = '600 ' + (wide ? 32 : large ? 23 : 14) + 'px ' + type
  ctx.save()
  ctx.textBaseline = 'alphabetic'
  ctx.font = digits
  const tracking = large ? 0.35 : 0
  const widths = chars.map((s) => ctx.measureText(s).width + tracking)
  const height = ctx.measureText('8').actualBoundingBoxAscent || (large ? 65 : 25)
  ctx.font = small
  const gap = large ? 9 : 5
  // On the narrow sheet reserve the unit at its normal size, even
  // when a long amount must shrink to fit.
  const fixed = large && !wide && suffix
  const extra = suffix ? gap + ctx.measureText(suffix).width : 0
  const body = widths.reduce((sum, n) => sum + n, 0)
  const scale = Math.min(1, fixed ? Math.max(1, 209 - extra) / body
    : (wide ? 478 : large ? 209 : 130) / (body + extra))
  const width = body + (fixed ? extra / scale : extra)
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.translate(large ? -width / 2 : -width, height / 2)
  ctx.fillStyle = color
  ctx.font = digits
  const reveal = soften(progress * 2)
  ctx.globalAlpha *= reveal
  const shift = (1-reveal) * (large ? 4 : 1)
  for (const [i, s] of chars.entries()) {
    ctx.fillText(s, 0, shift)
    ctx.translate(widths[i], 0)
  }
  if (suffix) {
    if (fixed) ctx.scale(1 / scale, 1 / scale)
    ctx.font = small
    ctx.fillText(suffix, gap, shift + (large ? -3 : -1))
  }
  ctx.restore()
  return width * scale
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
  paint(ctx, odd ? '#ae4b3212' : '#32685613', -113, -height / 2, 226 * (1 - (1 - p) ** 3), height)
  paint(ctx, color, 113, -1.2, 15, 2.4)
  dot(ctx, -99, 0, 4.5, color)
  ctx.font = '650 16px ' + type
  ctx.fillStyle = ink
  ctx.fillText(String(1 + (state.rowOffset || 0) + index).padStart(2, '0'), -82, 5, 36)
  ctx.translate(101, 0)
  if (compact) ctx.scale(0.8, 0.8)
  amount(ctx, item.value, item.unit ?? state.unit ?? '元', 0, 0, odd ? '#9a432a' : '#24594d', p, false)
  ctx.restore()
}

// Keep the same paper edge and attachment points. Each price is already
// printed beside its own object, so the sheet shows the list's scope.
function progressNote(ctx, state) {
  const { title, count } = state.summary
  ctx.save()
  if (state.main == null || state.main === '') ctx.translate(0, -48)
  else rule(ctx, -104, -9, 188)
  ctx.textBaseline = 'middle'
  ctx.font = '650 30px ' + titleType
  ctx.fillStyle = state.summary.warning ? red : teal
  ctx.fillText(title === '已提及的明细' ? '已列明细' : title, -104, 21, 185)
  ctx.font = '600 42px ' + type
  ctx.fillStyle = ink
  ctx.fillText(count, -104, 75, 181)
  ctx.restore()
  for (const [i, item] of (state.rows ?? []).entries()) {
    const color = ((state.rowOffset || 0) + i) % 2 ? red : teal
    const y = receiptRowY(i, state.rows.length)
    ctx.save()
    ctx.globalAlpha *= reveal(item)
    dot(ctx, 102, y, 5, color)
    paint(ctx, color, 112, y - 1.2, 16, 2.4)
    ctx.restore()
  }
}

// Pale broken banks in the empty foot of the sheet. The contours are
// decorative brushwork only, anchored to the stock throughout the reveal.
function inkBanks(ctx, wide, light) {
  ctx.save()
  ctx.translate(0, 152)
  ctx.scale(wide ? 1 : 0.4, wide ? 1 : 0.48)
  // Receding, low-contrast layers leave a clear band above for the note.
  for (const [i, tone] of ['#79978338', '#416e5c31', '#1e4b3d33'].entries()) {
    if (light && i === 1) continue
    ctx.save()
    ctx.translate(0, i * 18)
    ctx.scale(i === 1 ? -1 : 1, 1)
    ctx.beginPath()
    ctx.moveTo(-330, -53)
    ctx.bezierCurveTo(-293, -74, -286, -38, -242, -55)
    ctx.quadraticCurveTo(-219, -69, -192, -49)
    ctx.bezierCurveTo(-146, -22, -144, -53, -97, -28)
    ctx.bezierCurveTo(-56, -9, 4, -25, 65, -20)
    ctx.bezierCurveTo(129, -18, 165, -64, 196, -53)
    ctx.bezierCurveTo(228, -49, 247, -92, 271, -83)
    ctx.quadraticCurveTo(299, -68, 330, -72)
    ctx.lineTo(330, 15)
    ctx.lineTo(-330, 15)
    ctx.closePath()
    ctx.fillStyle = tone
    ctx.fill()
    ctx.restore()
  }
  if (!light) {
    ctx.strokeStyle = '#214d3b5e'
    ctx.lineWidth = 1.05
    ctx.beginPath()
    ctx.moveTo(-309, -38)
    ctx.bezierCurveTo(-232, -52, -233, -27, -160, -30)
    ctx.moveTo(136, -22)
    ctx.bezierCurveTo(203, -24, 239, -65, 291, -62)
    ctx.moveTo(224, -48)
    ctx.quadraticCurveTo(250, -56, 263, -55)
    ctx.stroke()
  }
  ctx.restore()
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

/** Detail anchors stay at x=128, y=22|72 (three rows: 15|48|81). */
export function drawReceipt(ctx, state = {}) {
  const open = clamp(state.open ?? 1)
  if (open <= 0) return
  const bottom = -124 + 288 * open
  const progress = clamp(state.mainIn ?? 1)
  const unit = state.unit ?? '元'
  // The standalone preview and all detail pages keep the original bounds.
  const face = !state.rows?.length && state.face
  const w = face ? 320 : 128
  function stock(draw, ...args) {
    ctx.save()
    ctx.scale(w / 128, 1)
    draw(ctx, ...args)
    ctx.restore()
  }
  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.globalAlpha *= soften(open * 7)
  if (!state.lightweight) stock(shadow, bottom)
  ctx.save()
  ctx.beginPath()
  ctx.rect(-w - 8, -167, 2 * w + 16, 167 + bottom)
  ctx.clip()
  ctx.save()
  outline(ctx, w)
  ctx.clip()
  if (state.lightweight) paint(ctx, '#fffaf0', -w - 3, -165, 2 * w + 6, 330)
  else stock(paper)
  inkBanks(ctx, !!face, state.lightweight)
  const label = state.label || '账单'
  heading(ctx, label, face, state.summary)
  if (face) {
    const width = amount(ctx, state.main, unit, 0, face.note ? -39 : -24, ink,
      open < .76 ? 0 : progress, true, true)
    ctx.save()
    ctx.globalAlpha *= soften((progress - 0.40) / 0.60)
    if (width) {
      ctx.save()
      ctx.translate(0,face.note ? 26 : 43)
      ctx.scale(Math.max(112,Math.min(482,width+15))/238,1.45)
      drawPen(ctx,amountInk,soften((progress-.42)/.58))
      ctx.restore()
    }
    if (face.note) {
      ctx.textAlign = 'center'
      ctx.font = '600 28px ' + titleType
      ctx.fillStyle = teal
      ctx.fillText(face.note, 0, 66, 486)
    }
    ctx.restore()
  } else if (!state.summary && !state.rows?.length && (state.main == null || state.main === '')) {
    // Reserve even unrevealed prices and rows. LiveInk uses a blank title while listening.
    if (state.search) drawBillSearch(ctx, open)
    else if (/\S/u.test(label)) drawPen(ctx, reading, clamp((open - .41) / .59))
  } else {
    amount(ctx, state.main, unit, 0, -61, ink, open < .57 ? 0 : progress, true)
    if (state.summary) progressNote(ctx, state)
    else for (let i = 0; i < 3; i++) {
      const item = state.rows?.[i]
      detail(ctx, item, i, state, reveal(item))
    }
  }
  if (state.scan) stock(scanLine, state.scan, clamp(state.level ?? 0))
  ctx.restore()
  // Ink the whole edge last so neither the texture nor an incoming row
  // erases part of the border. Only the turning reel can cover it.
  outline(ctx, w)
  ctx.strokeStyle = '#52655252'
  ctx.lineWidth = 1.35
  ctx.stroke()
  ctx.globalAlpha *= .84
  drawPen(ctx,stockEdges[face ? 1 : 0], open)
  ctx.restore()
  if (open < 1) stock(reel, bottom, open)
  ctx.restore()
}
