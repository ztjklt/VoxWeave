import { searchesBill } from './billSearch.js'
import { drawReceipt, receiptFace, receiptRowY } from './receipt.js'
import { drawPrint, printScene, plateType } from './print.js'
import { drawObject } from './objects.js'
import { drawPurchase } from './purchaseDrawing.js'
import { partPose, printStatus, receiptReadout } from './partScore.js'
import { withBrush } from './brush.js'
import { drawArrival } from './kinetics.js'

const text = '"PingFang SC", "Microsoft YaHei", sans-serif'
const display = '"Songti SC", "STSong", "Source Han Serif SC", serif'
const numerical = '"DIN Alternate", "Avenir Next Condensed", "Helvetica Neue", sans-serif'
const smooth = (n) => {
  const t = Math.min(1, Math.max(0, n))
  return t * t * (3 - 2 * t)
}
const font = (size, weight = 600, family = text) => weight + ' ' + size + 'px ' + family

function write(g, s, x, y, size, width, color, family, weight, align = 'left') {
  if (!s) return
  g.save()
  g.font = font(size, weight, family)
  g.textAlign = align
  g.fillStyle = color
  g.fillText(s, x, y, width)
  g.restore()
}

// Keep a decimal, a leading minus and its unit in the same run. A long
// product name can wrap between words, never in a number or English token.
const segment = typeof Intl.Segmenter === 'function' &&
  new Intl.Segmenter('zh-CN', { granularity: 'word' })
const tokens = /[+−-]?\d+(?:[.,]\d+)*(?:%|元|块钱?|分钟|秒钟?|米|人|公里)?|[a-zA-Z][a-zA-Z0-9_+./-]*|./gu
function paragraph(g, value, x, center, width, height, size, color, face = display, align = 'left') {
  if (!value) return
  const units = []
  for (const match of value.matchAll(tokens)) units.push(match[0])
  // Prefer a word boundary for Chinese if the grouping stays within the
  // budget. Keep the numeric runs above intact even on WebViews without ICU.
  const parts = segment && /^[\p{Script=Han}，。！？、]+$/u.test(value)
    ? Array.from(segment.segment(value), x => x.segment) : units
  let rows, leading
  for (; size >= 16; size--) {
    g.font = font(size, 650, face)
    leading = size * 1.28
    rows = []
    let row = ''
    for (const token of parts) {
      if (row && !/^[，。！？、,.]/u.test(token) && g.measureText(row + token).width > width) {
        rows.push(row)
        row = ''
      }
      row += token
    }
    if (row) rows.push(row)
    if (leading * rows.length <= height) break
  }
  leading = Math.min(leading, height / rows.length)
  const first = center - leading * (rows.length - 1) / 2 + size * 0.35
  for (const [i, row] of rows.entries())
    write(g, row, x, first + i * leading, size, width, color, face, 650, align)
}

function line(g, x, y, width, color, pen = 1.3) {
  g.strokeStyle = color
  g.lineWidth = pen
  g.beginPath()
  g.moveTo(x, y)
  g.lineTo(x + width, y)
  g.stroke()
}
function tag(g, x, y, value, color, width = 44) {
  g.save()
  g.strokeStyle = color
  g.lineWidth = 1.4
  g.strokeRect(x, y - 18, width, 27)
  write(g, value, x + width * 0.5, y + 2, 17, width - 6, color, text, 650, 'center')
  g.restore()
}
function price(g, value, unit, x, baseline, size, width, color, colors) {
  if (value == null || value === '') return
  value = String(value)
  g.font = font(size, 700, numerical)
  const unitSize = Math.max(21, size * 0.3)
  const max = width - unitSize - 10
  const length = Math.min(max, g.measureText(value).width)
  write(g, value, x, baseline, size, max, color, numerical, 700)
  write(g, unit, x + length + 8, baseline - 2, unitSize, unitSize + 2, colors.ink)
}

function claim(g, shot, pose, colors) {
  const { ink, accent, teal } = colors
  const revise = shot.action === 'revise'
  const enter = revise ? 1 : pose.open
  g.save()
  g.globalAlpha *= enter
  g.translate(188, 206 + 8 * (1 - enter))
  // A cut quotation mark and a single dry edge frame the public claim.
  // The position stays put when an example or a correction is spoken.
  for (const x of [-141, -122]) {
    g.fillStyle = accent
    g.beginPath()
    g.moveTo(x, -83)
    g.quadraticCurveTo(x - 2, -102, x + 13, -111)
    g.lineTo(x + 15, -108)
    g.quadraticCurveTo(x + 5, -98, x + 8, -95)
    g.lineTo(x + 14, -95)
    g.lineTo(x + 14, -83)
    g.fill()
  }
  write(g, revise ? '修正后的观点' : '观点', -89, -85, 20, 157, revise ? accent : teal)
  paragraph(g, shot.label, -143, 1, 292, 139, 47, ink)
  const progress = shot.newClaim ? smooth(pose.age / 0.72) : 1
  g.save()
  g.globalAlpha *= 0.8
  g.beginPath()
  g.moveTo(-144, 92)
  g.quadraticCurveTo(-128 + 81 * progress, 86, -144 + 248 * progress, 92)
  g.quadraticCurveTo(-128 + 100 * progress, 91, -142, 96)
  g.fillStyle = revise ? accent : teal
  g.fill()
  g.restore()
  g.restore()
}

// Blank or not-yet-priced paper only. A published single amount is handled
// by the wide sheet, so it never gets a second price in this column.
function billHeader(g, shot, colors) {
  const status = shot.lookup || (shot.action === 'inspect' ? shot.accent : '')
  if (status) {
    const search = /搜|查|找|核/u.test(status)
    if (search) {
      g.beginPath()
      g.arc(424, 211, 13.5, 0, 2 * Math.PI)
      g.strokeStyle = colors.accent
      g.lineWidth = 3.3
      g.stroke()
      g.beginPath()
      g.moveTo(434, 221)
      g.lineTo(446, 233)
      g.stroke()
    }
    write(g, status, search ? 465 : 408, 226, 39, search ? 272 : 336, colors.ink, display)
  } else if (shot.phrase && shot.action !== 'revise') {
    paragraph(g, shot.phrase, 408, 207, 350, 212, 40, colors.muted)
  }
}

function rowDrawing(g, shot, row, color, colors, light, count) {
  const { progress, item, index, y } = row
  if (progress <= 0) return
  const compact = count === 3
  const left = 410
  g.save()
  g.globalAlpha *= progress
  g.translate(11 * (1 - progress), 0)
  if (row.mark > 0) {
    g.save()
    g.globalAlpha *= row.mark
    g.fillStyle = color + '10'
    g.fillRect(394, y - row.height / 2, 371, row.height)
    g.fillStyle = color
    g.fillRect(394, y - row.height / 2, 4, row.height)
    g.restore()
  }
  if (shot.kind === 'receipt') {
    const size = compact ? 46 : 62
    const amountX = left + 85
    const baseline = y + (item.label ? (compact ? 2 : 4) : size * 0.32)
    if (item.label) {
      const width = compact ? 66 : 78
      const pen = Math.min(progress, row.nameIn)
      if (light || !drawPurchase(g, item.label, left + 35, y, width, pen))
        drawObject(g, item.label, left + 35, y, width, color, row.nameIn, light)
    } else write(g, String(index + 1).padStart(2, '0'), left + 16, y + 9, 25, 48, colors.muted, numerical)
    price(g, item.value, item.unit, amountX, baseline, size, 254, color, colors)
    if (item.label) {
      g.globalAlpha *= row.nameIn
      write(g, item.label, amountX, baseline + (compact ? 29 : 37), compact ? 23 : 27, 262, colors.ink)
    }
  } else if (shot.kind === 'print') {
    g.save()
    g.translate(left + 40, y)
    const scale = compact ? 0.225 : 0.3
    g.scale(scale, scale)
    drawPrint(g, { layer: plateType(item.value), open: 1, lightweight: light })
    g.restore()
    write(g, item.value, left + 104, y + 11, compact ? 32 : 37, 235, color, display)
  } else {
    const role = item.role || '说明'
    tag(g, left - 2, y + 4, role, color, 51)
    paragraph(g, item.value, left + 67, y, 282, row.height - 3, compact ? 30 : 33, colors.ink)
  }
  g.restore()
}

export function drawSubjectBoard(g, shot, frame, { colors, magnifier, link }) {
  const { ink, teal, accent, muted } = colors
  const pose = partPose(shot, frame)
  const { age, open, rows, scan, lens } = pose
  const receipt = shot.kind === 'receipt', print = shot.kind === 'print'
  const disclosure = receipt && receiptReadout(shot)
  const summary = !!disclosure.count
  const face = receipt && receiptFace(shot)
  const light = frame.lightweight || frame.far
  const cx = face ? 400 : 186, cy = 209
  const scene = print && printScene({
    open, split: pose.split, flip: pose.flip, layers: rows.map(({ item }) => item.value),
  })
  const paperRows = rows.map(({ item, progress }) => ({ ...item, reveal: progress }))
  function subject(ctx) {
    if (!receipt && !print) return claim(ctx, shot, pose, colors)
    ctx.save()
    ctx.translate(cx, cy + (1 - open) * 18)
    if (receipt) drawReceipt(ctx, {
      label: disclosure.label, main: shot.main, unit: shot.unit, rows: paperRows, face,
      summary: summary ? disclosure : null,
      rowOffset: rows[0]?.index || 0, open, scan, lightweight: light, search: searchesBill(shot),
      mainIn: shot.priorMain === shot.main || shot.action === 'revise' ? 1 : smooth((age - 0.05) / 0.64),
    })
    else drawPrint(ctx, { scene, lightweight: light, time: Math.min(2, age) })
    ctx.restore()
  }
  function paint() {
    if (light || (!print && !receipt)) subject(g)
    else withBrush(g, subject)
  }
  // Draw the line behind the tangible part. A real edge, not the centre of
  // a neighbouring panel, masks the portion hidden by the sheet or plate.
  for (const [i, row] of rows.entries()) {
    const color = receipt || print
      ? row.index % 2 ? accent : teal
      : /反例|转折|反驳/u.test(row.item.role) ? accent : teal
    const plate = print && scene.pieces.find(p => p.id === i)
    const anchor = print && plate && scene.pieces.length > 1 ? plate.dock : null
    const start = receipt ? [128, receiptRowY(i, rows.length)]
      : anchor || [print ? 89 : 151, (i - (rows.length - 1) / 2) * 48]
    link(g, cx + start[0], cy + start[1], 388, row.y, row.progress, color)
    rowDrawing(g, shot, row, color, colors, light, rows.length)
  }
  paint()
  if (face) {
    // Keep the existing inspection, return and arrival clocks attached to
    // the centred sheet. Detail pages below keep their original coordinates.
    magnifier(g, cx + (smooth(scan) - 0.5) * 164, cy + (face.note ? -39 : -24), lens, paint)
    if (!frame.still && !shot.manual) {
      g.save()
      g.translate(cx - 186, 0)
      drawArrival(g, shot, { age, dark: frame.dark, level: frame.level })
      g.restore()
    }
    return
  }
  const aimed = rows.findIndex(row => row.index === shot.inspectIndex)
  if (receipt || print) {
    const row = receipt && aimed >= 0
    const tx = row ? 196 + smooth(scan) * 48 : 121 + smooth(scan) * 121
    const ty = row ? receiptRowY(aimed, rows.length) : -61 + 9 * Math.sin(scan * Math.PI)
    // The paper now shows progress. Inspect the requested price in the
    // lens itself, without exposing neighbouring rows or magnifying a count.
    magnifier(g, tx, cy + ty, lens, summary && row ? () => {
      const { index, item } = rows[aimed]
      g.save()
      g.fillStyle = '#fffaf0'
      g.fillRect(tx - 40, cy + ty - 40, 80, 80)
      write(g, '第' + (index + 1) + '笔', tx, cy + ty - 7, 13, 52, '#326856', text, 600, 'center')
      write(g, item.value + item.unit, tx, cy + ty + 13, 18, 64, '#203830', text, 700, 'center')
      g.restore()
    } : paint)
  }
  let heading = receipt ? disclosure.title : print ? shot.label : '说明'
  if (shot.kind === 'idea') heading = rows.length ? '观点展开' : shot.action === 'revise' ? '修正' : '原话'
  // One item already supplies the only price under the subtotal caption.
  // With more rows print their sum once, never before the new row appears.
  if (summary) heading = disclosure.subtotal != null ? '已列小计' : '逐笔金额'
  const sum = disclosure.subtotal != null && shot.items.length > 1
  const y = sum && shot.feeling ? 394 : 58
  line(g, 404, y - 9, 23, accent, 3.6)
  write(g, heading, 440, y, summary ? 30 : 26,
    shot.feeling || sum ? 125 : 199, disclosure.warning ? accent : ink, display)
  if (sum && rows.every(r => r.progress >= 0.8))
    write(g, disclosure.subtotal + shot.unit, 755, y, 37, 183, ink, text, 650, 'right')
  if (!shot.feeling) {
    const total = shot.items?.length || 0
    const status = print ? printStatus(shot)
      : total > 3 ? (rows[0].index + 1) + '–' + (rows.at(-1).index + 1) + ' / ' + total
        : shot.action === 'revise' && receipt ? '更正' : ''
    write(g, status, 755, sum ? 394 : 56, summary ? 24 : 18, summary ? 135 : 114, muted, text, 550, 'right')
  }
  if (!rows.length) {
    if (receipt) billHeader(g, shot, colors)
    else paragraph(g, shot.phrase || shot.label, 406, 206, 343, 224, 38, ink)
  }
  if (!frame.still && !shot.manual && !(shot.kind === 'idea' && shot.action !== 'return'))
    drawArrival(g, shot, { age, dark: frame.dark, level: frame.level })
}
