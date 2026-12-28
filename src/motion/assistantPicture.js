// A little tea-green tabby, typing a reply. Each part is posed from local
// time; jumping between scenes never requires a warm-up frame.
import { studyBrushes } from './studyPicture.js'
const { sin, cos } = Math
const ink = '#153d38',
  coal = '#0d2e2c',
  teal = '#367768',
  jade = '#81baa0',
  gold = '#cf9346',
  honey = '#ffda85',
  red = '#bd4327',
  ivory = '#fff7de'
function ear({ g, p, line, grain, grad, t }, d) {
  g.save()
  g.scale(d, 1)
  g.translate(66, -62)
  g.rotate(0.055 * sin(t * 4 + d) + 0.2 * Math.max(0, cos(2.6 * t + d * 2)) ** 12)
  p(
    [-46, -6, [-22, -37, 19, -65, 29, -63], [41, -56, 43, 0, 30, 32]],
    grad(-26, -44, 30, 21, '#bad8ad', jade, teal),
    ink,
    3,
  )
  grain(-40, -63, 86, 95, 210)
  p(
    [-24, -9, [-4, -29, 17, -50, 23, -46], [29, -42, 30, -10, 22, 17]],
    grad(8, -42, 2, 6, '#bc6942', '#ffbd8b'),
    ink,
    1.9,
  )
  p([-7, -4, 8, -27, 10, -15, 20, -23, 17, -7, 25, -10, 18, 9], ivory, null)
  line([25, -57, [32, -42, 32, -20]], ivory, 1.7)
  g.restore()
}
function headset({ g, box, grad, e, line }, d) {
  g.save()
  g.scale(d, 1)
  g.rotate(-0.08)
  box(97, -36, 32, 90, 14, coal, ink, 2.5)
  box(110, -34, 30, 85, 13, grad(114, -30, 128, 52, '#f9e6a4', gold, '#875026'), ink, 2)
  box(119, -25, 29, 66, 13, grad(116, -27, 149, 33, jade, teal, ink), ink, 2.5)
  line([131, -18, [141, -17, 141, -4]], ivory, 1.7)
  e(134, 10, 8, 13, gold, ink)
  e(135, 10, 4, 8, honey)
  g.restore()
}
function face(b) {
  const { g, grad, e, p, line, grain, t, voice, shine } = b
  g.save()
  g.translate(237 + 4 * sin(2 * t), 159 + 4 * cos(5 * t) + 2 * voice)
  g.rotate(0.04 * sin(t * 3))
  const arch = [-130, 8, [-146, -157, 146, -157, 130, 8]]
  line(arch, ink, 22)
  line(arch, teal, 17)
  line(arch, honey, 6)
  line(arch, ivory, 1.5)
  for (const d of [-1, 1]) ear(b, d)
  p(
    [
      -112,
      0,
      [-115, -55, -70, -96, -15, -92],
      -25,
      -102,
      [-1, -103, 9, -92],
      14,
      -102,
      30,
      -90,
      [85, -83, 118, -49, 109, 0],
      119,
      -5,
      112,
      17,
      123,
      13,
      [119, 44, 99, 50],
      105,
      55,
      [76, 91, -65, 99, -105, 53],
      -98,
      50,
      [-116, 43, -123, 14],
      -114,
      19,
      -120,
      -5,
    ],
    grad(-40, -95, 33, 81, '#d6e6b5', '#92c3a3', '#5e9c82', '#347366'),
    ink,
    3,
  )
  grain(-116, -92, 232, 178, 860)
  // White bib and feathery tabby markings.
  p(
    [
      -111,
      18,
      -94,
      21,
      -101,
      11,
      [-87, 20, -59, 20, -40, 6],
      [-16, -11, -19, -39, 0, -47],
      [17, -40, 15, -12, 41, 6],
      [61, 22, 86, 18, 101, 11],
      94,
      21,
      111,
      18,
      [97, 53, 61, 78, 0, 79],
      [-52, 80, -99, 56, -111, 18],
    ],
    grad(-12, -16, 0, 78, ivory, '#fff4d3', '#e6c58e'),
    null,
  )
  grain(-103, -14, 211, 90, 390)
  p([-13, -89, [0, -95, 13, -88], [8, -73, 1, -58], [-5, -65, -13, -89]], teal, null)
  const blink = Math.max(0, cos(2.64 * t + 2.2)) ** 70
  for (const d of [-1, 1]) {
    g.save()
    g.scale(d, 1)
    p([24, -86, [38, -87, 49, -80], [42, -69, 27, -57], [31, -72, 24, -86]], teal, null)
    for (let j = 0; j < 3; j++)
      p([101, -38 + j * 14, 110, -26 + j * 14, 76 + j * 4, -19 + j * 14], teal, null)
    line([23, -29, [38, -40, 50, -35]], ink, 3)
    e(66, 28, 16, 8, '#e585637d')
    for (let j = 0; j < 3; j++) line([54 + j * 8, 31, 58 + j * 8, 25], '#bd532c', 1.5)
    for (let j = 0; j < 3; j++) line([85, 32 + j * 5, [114, 30 + j * 6, 141, 25 + 14 * j]], ink, 1.8)
    g.restore()
    g.save()
    g.translate(d * 44, -1)
    if (blink > 0.8) line([-17, 4, [-2, 11, 17, 4]], ink, 4)
    else {
      g.scale(1, 1 - blink)
      e(0, 0, 21, 24, grad(-4, -21, 1, 24, coal, teal, honey), ink, 2.4)
      const x = 4 * sin(2.5 * t + 0.5),
        y = 2 + 3 * cos(3 * t)
      e(x, y, 14.5, 18.5, coal)
      e(x - 6, y - 8, 6, 6, ivory)
      shine(x + 7, y + 4, 5, ivory)
      e(x - 4, y + 12, 3, 2, jade)
    }
    g.restore()
    headset(b, d)
  }
  const talk = voice * 9 + Math.max(0, sin(7 * t)) ** 2 * 8
  e(0, 40, 10, 5 + talk, coal, ink, 1.6)
  e(0, 41 + talk * 0.6, 7, 3 + talk * 0.32, '#f79075')
  for (const d of [-1, 1]) {
    e(14 * d, 26, 18, 14, ivory)
    line([0, 29, [d * 5, 44, d * 20, 39, d * 23, 32]], ink, 2.3)
    for (let i = 0; i < 3; i++) e(d * (14 + i * 4), 24 + 5 * (i % 2), 1.3, 1.3, teal)
  }
  p([-8, 21, [-8, 16, 8, 16, 8, 21], [1, 32, -1, 30], [-8, 25, -8, 21]], '#c46949', ink, 1.8)
  line([-5, 20, -1, 20], ivory, 1.5)
  const mic = [133, 20, [126, 57, 104, 62, 60, 56]]
  line(mic, ink, 9)
  line(mic, honey, 3)
  e(57, 55, 16, 10, coal, ink, 2, 0.14)
  e(52, 52, 6, 3, jade)
  e(65, 56, 3 + voice * 2, 3 + voice * 2, red)
  g.restore()
}
function keyboard(b) {
  const { g, p, e, box, line, t, grad, grain } = b
  p([71, 348, 79, 333, 395, 333, 409, 348, 407, 363, 72, 363], teal, ink, 2.7)
  line([75, 356, 405, 356], honey, 2)
  p([73, 349, 109, 288, 372, 288, 408, 349], grad(0, 291, 0, 347, teal, coal), ink, 2.5)
  for (let row = 0; row < 3; row++) {
    for (let i = -5; i <= 5; i++) {
      const keyWidth = 23 + row * 2
      if (row === 2 && i !== 0 && Math.abs(i) < 2) continue
      const x = 240 + i * keyWidth
      const y = 294 + row * 17
      const width = keyWidth * (row === 2 && i === 0 ? 3 : 1) - 4
      const pressed = row === 1 && Math.abs(i) === 2 && -Math.sign(i) * sin(12 * t) > 0.6
      box(x - width / 2, y + 3, width, 14, 3, pressed ? gold : teal, ink, 1)
      box(
        x - width / 2,
        y + Number(pressed) * 4,
        width,
        12,
        3,
        Math.abs(i) === 5 ? (i > 0 ? red : jade) : ivory,
        ink,
        1.2,
      )
    }
  }
  for (const d of [-1, 1]) {
    const lift = 9 * (1 + d * sin(t * 12))
    g.save()
    g.translate(240 + d * (56 + 11 * sin(4 * t + d)), 301 - lift)
    g.rotate(0.1 * d)
    e(0, 18 + lift, 36, 7, '#24453952')
    p(
      [-33, -7, [-28, -45, 28, -45, 32, -8], [46, 23, 8, 27, 0, 22], [-20, 29, -47, 17, -33, -7]],
      grad(1, -34, 1, 25, jade, ivory, '#ecd4a3'),
      ink,
      2.6,
    )
    grain(-36, -29, 72, 54, 180)
    for (const dir of [-1, 1]) line([dir * 12, 10, [dir * 16, 15, dir * 12, 21]], ink, 1.8)
    g.restore()
  }
}
function message(b, d) {
  const { g, p, box, line, e, t } = b
  g.save()
  g.translate(d === 1 ? 404 : 54, d === 1 ? 57 + 6 * sin(3 * t) : 101 + 5 * cos(3 * t))
  const scale = 0.92 + 0.093 * sin(3 * t + d)
  g.scale(scale, scale)
  const color = d === 1 ? ivory : teal
  box(-42, -29, 84, 57, 20, color, ink, 2.7)
  p([-d * 22, 27, -d * 31, 42, -d * 3, 27], color, null)
  line([-d * 22, 28, -d * 31, 42, -d * 3, 28], ink, 2.5)
  if (d === 1) {
    p([0, 17, [-40, -7, -14, -27, 0, -12], [16, -28, 38, -8, 0, 17]], red, '#8e391e', 1.6)
    line([-15, -6, [-14, -11, -10, -11]], ivory, 2.2)
  } else for (let j = -1; j <= 1; j++) e(18 * j, 4 * sin(7 * t - j), 5, 5, ivory)
  g.restore()
}
export function drawAssistant(g, { time = 0, level = 0, still = false } = {}) {
  const b = studyBrushes(g)
  const { grad, e, p, line, shine, grain } = b
  const t = (b.t = still ? 0 : Math.max(0, time))
  b.voice = still ? 0 : Math.max(0, Math.min(1, level))
  e(240, 191, 175, 175, grad(240, 16, 240, 367, '#eecf8b52', '#ebcc8c30'), '#c7944b63', 1)
  e(240, 191, 168, 168, null, '#c7944b63', 1)
  e(239, 359, 200, 15, '#71471825')
  e(241, 362, 164, 8, '#3b371f1e')
  const tail = [330, 307, [424, 356, 464, 263, 421 + 14 * sin(t * 3), 219 + 9 * cos(3 * t)]]
  line(tail, ink, 47)
  line(tail, teal, 42)
  line(tail, jade, 29)
  e(tail[2][4], tail[2][5], 20, 21, ivory)
  p(
    [125, 297, [106, 202, 169, 191, 239, 191], [324, 188, 375, 238, 355, 297]],
    grad(110, 231, 322, 316, teal, jade, teal),
    ink,
    3,
  )
  grain(120, 197, 238, 98, 492)
  e(239, 271, 58, 50, ivory, teal)
  line([163, 220, [237, 279, 315, 221]], ink, 22)
  line([163, 220, [237, 279, 315, 221]], red, 16)
  e(239, 269, 16, 16, honey, ink, 2.4)
  e(239, 270, 4, 4, ink)
  line([239, 270, 239, 284], ink, 2.6)
  face(b)
  keyboard(b)
  message(b, 1)
  message(b, -1)
  for (const [x, y, r] of [
    [62, 41, 11],
    [37, 170, 10],
    [65, 263, 17],
    [426, 147, 14],
    [452, 121, 7],
  ])
    shine(x, y, r * (0.87 + 0.24 * cos(t * 4 + x)), gold)
  g.restore()
}
