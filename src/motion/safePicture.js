// A brass lock in a celadon setting. The key approaches the lock, rotates,
// drives the shackle home, and retreats as the shield catches the light.
import { studyBrushes } from './studyPicture.js'
const { sin, cos, PI } = Math
const ink = '#143530',
  coal = '#0b2829',
  jade = '#397565',
  mint = '#8bbaa1',
  red = '#b6381b',
  gold = '#c88b3d',
  bright = '#ffe2a0',
  cream = '#fffae1',
  umber = '#672e1e'
const ease = (t, a, b) => {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)))
  return u * u * (3 - 2 * u)
}
const gilt = ({ grad }, x, y, u, v) =>
  grad(x, y, u, v, '#b37331', '#fbe8a6', '#e5b969', '#b1712a', '#f1cc7d', '#b97533')
function stud({ e }, x, y, r) {
  e(x + 0.5, y + 1, r + 0.8, r + 0.8, '#32160671')
  e(x, y, r, r, gold, ink, 1)
  e(x - 0.28 * r, y - 0.36 * r, 0.52 * r, 0.37 * r, bright)
}
function guard(b, x, y, a, d) {
  const { g, p, line } = b
  g.save()
  g.translate(x, y)
  g.scale(a, d)
  p(
    [
      0,
      0,
      61,
      0,
      [64, 13, 51, 13],
      31,
      13,
      [27, 11, 26, 20],
      [26, 25, 18, 25],
      [13, 25, 13, 30],
      13,
      44,
      [13, 56, 0, 56],
    ],
    gilt(b, 0, 0, 37, 37),
    ink,
    1.35,
  )
  line([4, 48, 4, 5, 55, 5], umber, 0.8)
  line([8, 38, 8, 9, 38, 9], bright, 0.8)
  stud(b, 7, 7, 3.3)
  stud(b, 51, 7, 2.2)
  stud(b, 7, 44, 2.2)
  stud(b, 17, 16, 3.6)
  g.restore()
}
function lacquer({ g, grad, box, line, e, grain }, x, y, w, h) {
  g.save()
  g.translate(x, y)
  box(0, 0, w, h, 3, grad(0, 0, 1, h, '#8c381d', '#da7038', '#a64323', '#c35326', '#742d1e'), ink, 2)
  g.clip()
  grain(0, 0, w, h, 700)
  for (let i = 0; i < 24; i++) {
    const v = ((i + 0.3) * h) / 24,
      X = ((31 * i) % (w + 14)) - 18,
      a = 2 + 3 * sin(i * 2.67)
    line(
      [X - 55, v, [X - 7, v + a, X, v - a, X + 21, v + a * 0.35], [X + 58, v + a, X + 118, v - 0.6]],
      i % 4 ? '#3f1d1775' : '#f9c57175',
      i % 3 ? 0.8 : 1.1,
    )
  }
  e(w * 0.28, h * 0.27, w * 0.09, h * 0.03, null, '#77381a88', 1.1)
  e(w * 0.28, h * 0.27, w * 0.044, h * 0.014, '#70311873')
  line([6, 5, w - 7, 5], '#fed39298', 1.2)
  line([4, h - 6, w - 7, h - 6], '#602416', 1.8)
  g.restore()
}
function coffer(b) {
  const { g, p, line, box, grad, e, grain } = b
  e(233, 331, 199, 14, '#6037181a')
  e(206, 333, 157, 8, '#2e221425')
  for (let i = 0; i < 15; i++) {
    let x = 29 + i * 23,
      v = 332 + 11 * sin(i * 16)
    line([x, v, x + 27 + 20 * cos(i * 4), v - 0.6], '#63331473', 0.75)
  }
  for (const x of [85, 257]) {
    box(x, 306, 42, 32, 4, grad(x, 306, x, 338, umber, coal), ink, 2)
    box(x - 2, 326, 46, 7, 3, gilt(b, x, 326, x + 44, 326), ink, 1.6)
  }
  g.save()
  g.translate(312, 141)
  g.transform(1, -0.55, 0, 1, 0, 0)
  lacquer(b, 0, 0, 80, 177)
  box(0, 55, 80, 10, 0, coal, ink, 1.5)
  line([0, 61, 80, 61], gold, 1.8)
  for (let i = 0; i < 15; i++) line([3 + i * 5, 14, 5 + i * 5, 39], '#44201a42', 0.64)
  for (const d of [4, 71]) box(d, 0, 6, 176, 0, jade, ink, 1.2)
  g.restore()
  p([69, 140, 147, 95, 391, 95, 313, 140], grad(200, 95, 200, 140, '#8b381d', '#dc783a', '#ef9d53'), ink, 2.1)
  grain(71, 95, 318, 45, 370)
  for (let i = 0; i < 8; i++) {
    const y = 99 + i * 5,
      x = 146 - i * 8
    line([x, y, [x + 69, y - 4 * sin(i), x + 215, y]], '#76311e86', 0.87)
  }
  for (const x of [83, 131, 245, 283]) {
    p([x, 141, x + 80, 96, x + 97, 96, x + 17, 141], gilt(b, x, 140, x, 94), ink, 1.2)
  }
  // The small, patinated brass carrying handle pivots on its two bosses.
  for (const x of [181, 281]) e(x, 114, 17, 6, gold, ink, 1.65)
  for (const [color, width] of [
    [ink, 16],
    [gold, 12],
    [bright, 6],
  ]) {
    line([181, 111, 181, 90, [181, 78, 194, 78], 269, 78, [281, 78, 281, 90], 281, 111], color, width)
  }
  box(197, 69, 67, 18, 7, grad(223, 69, 223, 87, ink, jade, coal), ink, 1.7)
  for (let i = 0; i < 12; i++) line([201 + i * 5, 73, 205 + i * 5, 84], i % 3 ? mint : gold, 0.9)
  lacquer(b, 68, 139, 247, 60)
  lacquer(b, 68, 201, 247, 116)
  for (const y of [205, 309]) {
    line([71, y, 313, y], umber, 3)
    line([71, y + 1, 313, y + 1], gold, 1)
  }
  for (const x of [115, 249]) {
    box(x, 140, 19, 176, 2, grad(x, 0, x + 19, 0, coal, jade, ink), coal, 1.8)
    line([x + 3, 141, x + 3, 313], mint, 0.9)
    line([x + 16, 141, x + 16, 313], gold, 0.9)
    for (let j = 0; j < 6; j++) stud(b, x + 10, 151 + j * 30, 2.3)
  }
  guard(b, 68, 139, 1, 1)
  guard(b, 315, 139, -1, 1)
  guard(b, 68, 317, 1, -1)
  guard(b, 315, 317, -1, -1)
  box(63, 192, 257, 14, 2, grad(0, 192, 0, 206, ink, jade, coal), ink, 2)
  line([65, 195, 317, 195], gold, 1.7)
  line([64, 201, 319, 201], coal, 3.4)
  for (const x of [78, 303, 125, 259]) stud(b, x, 198, 3.1)
  // Hasp, with a pierced ruyi-shaped shoulder.
  p(
    [
      181,
      220,
      161,
      204,
      161,
      178,
      [147, 151, 172, 150],
      [185, 132, 204, 148],
      [229, 142, 230, 165],
      [239, 174, 222, 187],
      222,
      205,
      206,
      220,
    ],
    gilt(b, 148, 147, 225, 208),
    ink,
    1.7,
  )
  for (const x of [166, 216]) stud(b, x, 163, 4.5)
  box(174, 153, 36, 52, 10, grad(177, 154, 207, 167, ink, jade, coal), ink, 1.8)
  box(171, 188, 42, 16, 4, gilt(b, 171, 188, 171, 204), ink, 1.7)
}
function lock(b, t, closed) {
  const { g, e, box, grad, grain, line, p, shine } = b
  const h = 24 * (1 - closed)
  g.save()
  g.translate(193, 244)
  for (const [c, w] of [
    [coal, 16],
    [gold, 12],
    [bright, 5],
  ]) {
    line([-26, -20, -26, -43 - h, [-26, -77 - h, 24, -77 - h, 24, -43 - h], 24, -22 - h], c, w)
  }
  e(21, -12, 8, 9, ink)
  box(-49, -13, 105, 83, 14, '#260c0a58', null)
  box(-52, -21, 104, 82, 14, grad(-52, -21, 52, 18, umber, '#e4af59', umber), ink, 2.4)
  box(-52, -23, 104, 76, 14, gilt(b, -42, -22, 34, 45), ink, 2.3)
  grain(-50, -22, 103, 79, 236)
  box(-45, -16, 90, 62, 10, null, '#663414', 1)
  box(-42, -13, 84, 56, 8, null, bright, 1.2)
  for (const x of [-34, 34]) for (const y of [-6, 35]) stud(b, x, y, 2.56)
  e(0, 15, 26, 26, grad(-8, -12, 7, 42, jade, ink), coal, 1.6)
  e(0, 15, 22, 22, null, gold, 1.55)
  e(0, 15, 17, 17, gilt(b, -15, 9, 9, 28), ink, 1.12)
  p([-4, 16, [-15, 3, 11, -4, 5, 15], 8, 25, -7, 25], coal, ink, 1.25)
  shine(32, -17, 7 * (0.52 + 0.48 * cos(4 * t)), cream)
  g.restore()
}
function key(b, inSlot, twist, t) {
  const { g, line, e, box, p } = b
  g.save()
  g.translate(163 + 30 * inSlot, 295 - 37 * inSlot + 6 * (1 - inSlot) * sin(t * 2))
  g.rotate(-0.38 - 0.29 * inSlot - 0.49 * sin(PI * twist))
  const x = -94 + 10 * inSlot
  // The silk knot follows the moving bow.
  const wave = 7 * sin(t * 3)
  line([x - 23, 0, [x - 53, -11, x - 46, -24, x - 34, -38]], red, 4.4)
  e(x - 34, -39, 6, 7, gold, ink, 1)
  for (let i = -8; i < 8; i++)
    line(
      [x - 34, -42, [x - 38 + i, -59, x - 13 + wave + i, -65, x - 22 + i + wave, -83]],
      i % 3 ? red : '#e87839',
      2.1,
    )
  box(x, -6, -x + 2, 12, 3, gilt(b, x, -6, x, 6), ink, 1.9)
  for (const dx of [-11, -24]) {
    box(dx, 0, 8, 11 - 9 * twist, 1.2, gold, ink, 1.12)
  }
  line([x + 7, -3, -2, -3], cream, 0.94)
  for (const dx of [x + 33, x + 39]) box(dx, -10, 5, 20, 2, gilt(b, dx, -9, dx, 9), ink, 1.15)
  g.translate(x, 0)
  g.scale(1, 0.2 + 0.8 * Math.abs(cos(PI * twist)))
  for (const [c, w] of [
    [ink, 15],
    [gold, 11],
    [bright, 4],
  ]) {
    e(0, 0, 24, 24, null, c, w)
  }
  for (let i = 0; i < 4; i++) {
    const a = (PI * i) / 2
    e(cos(a) * 23, sin(a) * 23, 5, 5, jade, ink, 1)
  }
  e(0, 0, 12, 12, red, ink, 1.6)
  e(0, 0, 9, 9, null, bright, 1)
  p([-5, 0, 0, -6, 5, 0, 0, 6], bright, umber, 1.14)
  g.restore()
}
function shield(b, t, phase, level) {
  const { g, line, p, grad, grain, shine } = b
  const wave = ease(phase, 0.38, 0.56) - ease(phase, 0.91, 1)
  g.save()
  g.translate(361, 225 + 6 * sin(t * 2) - 11 * wave)
  g.rotate(0.09 + 0.028 * sin(t * 1.3))
  const scale = 0.88 + 0.105 * wave + 0.02 * level
  g.scale(scale, scale)
  const outline = [
    0,
    -111,
    [43, -85, 92, -78],
    91,
    -15,
    [89, 53, 0, 107],
    [-89, 53, -91, -15],
    -92,
    -78,
    [-40, -89, 0, -111],
  ]
  p(outline, gilt(b, -92, -111, 83, 82), ink, 3)
  g.scale(0.92, 0.92)
  p(outline, ink, coal, 1.6)
  g.scale(0.965, 0.965)
  p(outline, grad(-40, -94, 49, 74, '#8aaf8d', '#32715d', '#12483e', coal), gold, 1.45)
  grain(-92, -110, 184, 221, 525, '#fff4d033')
  p([0, -111, [43, -85, 92, -78], 91, -15, [89, 53, 0, 107]], '#071c222b', null)
  line([0, -107, 0, 102], '#e2d89859', 1)
  for (const s of [-1, 1]) {
    g.save()
    g.scale(s, 1)
    line([0, -98, [27, -82, 81, -70], 80, -17, [79, 44, 0, 92]], bright, 1.36)
    for (let i = 0; i < 7; i++) {
      const y = i * 4
      line([9, -86 + y, [28, -76 + y, 74, -65 + y]], '#fbebb445', 0.81)
    }
    for (const [x, y] of [
      [84, -73],
      [69, 25],
      [34, 64],
    ])
      stud(b, x, y, 3.3)
    g.restore()
  }
  const check = [-50, -8, -16, 24, 52, -45]
  const stretch = 1 - ease(phase, 0.21, 0.38) + ease(phase, 0.43, 0.63)
  if (stretch > 0) {
    g.save()
    g.setLineDash([144 * stretch, 180])
    line(check, coal, 24)
    line(check, gold, 19)
    line(check, bright, 15)
    line(check, cream, 8)
    g.restore()
  }
  if (phase >= 0.54 && phase < 0.77) {
    g.save()
    p(outline, null)
    g.clip()
    const u = -150 + (310 * (phase - 0.54)) / 0.23
    line([u + 35, -125, u - 35, 125], '#ffffde53', 27)
    line([u + 59, -125, u - 11, 125], '#ffffde4a', 7)
    g.restore()
  }
  shine(62, -69, 4 + 7 * wave, cream)
  g.restore()
}
export function drawSafePicture(g, { time = 0, level = 0, still = false } = {}) {
  const b = studyBrushes(g),
    { p, e, grad, line, shine } = b
  const t = still ? 0 : time,
    phase = (((t / 5.8 + 0.78) % 1) + 1) % 1
  if (still) level = 0
  e(240, 179, 162, 162, grad(235, 39, 236, 342, '#ebc07230', '#fbf1cb42', '#dab97319'), '#ca903759', 1.1)
  e(240, 179, 151, 151, null, '#bc8a3a4f', 0.78)
  for (let i = 0; i < 11; i++) {
    const a = -PI * 0.78 + 0.14 * i
    const r = 156 + 4 * sin(t * 1.5 + i)
    e(240 + cos(a) * r, 179 + sin(a) * r, 1.6, 1.6, i % 3 ? '#b4803688' : '#ac421a96')
  }
  for (const s of [-1, 1]) {
    g.save()
    g.translate(230 + s * 140, 210)
    g.scale(s, 1)
    g.rotate(0.047 * sin(t * 2 + s))
    line([0, 0, [31, -53, 14, -71, 41, -126]], ink, 2.36)
    for (let i = 0; i < 7; i++) {
      const x = 6 + i * 4,
        y = -29 - i * 13
      g.save()
      g.translate(x, y)
      g.rotate((i % 2 ? -0.42 : 1.18) - i * 0.056 + 0.05 * sin(i + t * 3))
      p([0, 0, [-11, -17, -7, -42, 3, -56], [16, -16, 5, -4, 0, 0]], i % 3 ? jade : mint, ink, 1.24)
      line([0, 0, [5, -22, 1, -41]], bright, 0.9)
      g.restore()
    }
    g.restore()
  }
  coffer(b)
  const inSlot = ease(phase, 0.12, 0.32) - ease(phase, 0.57, 0.74)
  const twist = ease(phase, 0.28, 0.45) - ease(phase, 0.51, 0.69)
  const closed = 1 - ease(phase, 0.01, 0.15) + ease(phase, 0.34, 0.43)
  lock(b, t, closed)
  key(b, inSlot, twist, t)
  shield(b, t, phase, level)
  for (const [x, y, r] of [
    [138, 63, 15],
    [44, 234, 10],
    [427, 123, 11],
    [285, 45, 8],
    [399, 336, 12],
  ])
    shine(x, y, r * (0.77 + 0.27 * sin(t * 3 + x)), gold)
  g.restore()
}
