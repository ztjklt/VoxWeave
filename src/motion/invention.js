// Three independent, seekable mechanisms drawn in the same ink as the study.
import { studyBrushes } from './studyPicture.js'

const { PI, sin, cos, hypot } = Math
const ink = '#163c36',
  coal = '#0f302e',
  jade = '#81bba0',
  teal = '#377968',
  red = '#be4123',
  gold = '#c98937',
  honey = '#ffdc87',
  ivory = '#fff6d5'
const ease = (t, a, b) => {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)))
  return u * u * (3 - 2 * u)
}
const brass = (b, x, y, u, v) => b.grad(x, y, u, v, '#995020', '#e7a842', '#fff1a8', '#d79a44', '#965125')
const enamel = (b, x, y, u, v) => b.grad(x, y, u, v, '#b1d6af', jade, teal, ink)
function stage(g, { time = 0, level = 0, still = false } = {}, y) {
  const b = studyBrushes(g)
  const t = still ? 0 : Math.max(0, time)
  b.t = t
  b.voice = still ? 0 : Math.min(1, Math.max(level, 0))
  b.e(240, 190, 172, 172, b.grad(216, 11, 265, 350, '#eac7743e', '#f7d37a15', '#c3995429'), '#bd894861', 1)
  b.e(240, 190, 165, 165, null, '#bd894855', 1)
  b.e(241, y, 195, 13, '#70502521')
  b.e(241, y, 155, 8, '#3927131b')
  for (let i = 0; i < 15; i++) {
    const x = 46 + ((i * 63) % 339),
      v = y + 12 * sin(i * 33)
    b.line([x, v, x + 30 + 17 * sin(i), v - 0.5], '#67441e65', 0.9)
  }
  return b
}
function flecks(b, stars) {
  for (const [x, y, r] of stars) b.shine(x, y, r * (0.85 + 0.24 * sin(x + b.t * 4) + 0.2 * b.voice), gold)
}
function lamp({ e, shine }, x, y, r, power) {
  e(x, y, r + 1.3, r + 1.3, coal, ink)
  e(x, y, r, r, power > 0.48 ? honey : red)
  e(x - r * 0.23, y - r * 0.35, r * 0.39, r * 0.31, ivory)
  if (power > 0) {
    e(x, y, r * (1 + power * 2), r * (1 + power * 2), '#ffcb5640')
    shine(x, y, r * (0.5 + 1.4 * power), ivory)
  }
}
function wheel(b, x, y, r, a, fill) {
  const { g, e, line, p, grain } = b
  g.save()
  g.translate(x, y)
  const rim = []
  for (let i = 0; i < 12; i++) {
    for (const [d, f] of [
      [0, 0.82],
      [0.08, 1],
      [0.5, 1],
      [0.58, 0.82],
    ]) {
      const theta = a + ((i + d) * PI) / 6
      rim.push(r * f * cos(theta), r * f * sin(theta))
    }
  }
  p(rim, fill || brass(b, -r, -r, r, r), ink, 1.9)
  grain(-r, -r, r * 2, r * 2, 150)
  e(0, 0, 0.64 * r, 0.64 * r, teal, ink, 1.5)
  e(0, 0, 0.55 * r, 0.55 * r, coal, jade, 1)
  for (let i = 0; i < 6; i++) {
    const theta = a + (i * PI) / 3
    line([0, 0, 0.61 * r * cos(theta), 0.61 * r * sin(theta)], honey, 0.12 * r)
  }
  e(0, 0, r * 0.31, r * 0.31, honey, ink)
  e(0, 0, r * 0.18, r * 0.18, red, ink)
  e(-r * 0.05, -r * 0.07, r * 0.06, r * 0.05, ivory)
  g.restore()
}
function beam(b, x, y, u, v, r) {
  const { g, box, grain, line, e } = b
  const len = hypot(u - x, v - y)
  g.save()
  g.translate(x, y)
  g.rotate(Math.atan2(v - y, u - x))
  box(0, -r, len, 2 * r, r * 0.65, brass(b, 0, -r, 0, r), ink, 2.7)
  grain(0, -r, len, 2 * r, 345)
  line([16, 2 - r, len - 17, 2 - r], ivory, 1.5)
  box(32, -0.51 * r, len - 64, r, 0.45 * r, coal, ink)
  box(35, -0.42 * r, len - 70, r * 0.65, 0.3 * r, teal, jade, 1)
  for (let i = 0; i < 4; i++) line([44 + i * 7, 4, 49 + i * 7, -6], honey, 2.1)
  e(len - 44, 0, 4, 4, red, honey)
  g.restore()
}
function parcel(b, x, y, open) {
  const { g, p, line, grain, box } = b
  g.save()
  g.translate(x, y)
  p([-28, -40, 10, -40, 10, 0, -28, 0], b.grad(-20, -41, 3, 0, '#ffe8af', '#dc9c4b'), ink, 2.1)
  grain(-27, -40, 38, 40, 100)
  p([10, -40, 28, -49, 28, -9, 10, 0], '#a7622a', ink, 2)
  p([-28, -40, -10, -49, 28, -49, 10, -40], ivory, ink, 1.8)
  line([-9, -1, -9, -39, 8, -48], red, 8)
  box(-16, -54, 32, 7, 3, brass(b, -16, 0, 16, 0), ink)
  if (open) {
    for (const sign of [-1, 1]) line([sign * 24, -67, sign * (29 + open * 9), -78], gold, 2)
  }
  g.restore()
}
export function drawAutomaton(g, opts) {
  const b = stage(g, opts, 351),
    { t, voice, e, p, box, line, grain, grad } = b
  // Pickup, lift, transfer, release, return. Solve the elbow from both
  // link lengths so the magnet never slides across the package.
  const s = (t + 2) % 6
  const lift = ease(s, 0.48, 1.39) - ease(s, 2.72, 3.56)
  const back = ease(s, 3.69, 4.27) - ease(s, 5.45, 6)
  const x = 216 + 159 * (ease(s, 1.23, 2.96) - ease(s, 4.14, 5.49))
  const y = 199 - 86 * lift - 74 * back
  const dx = x - 94,
    dy = y - 251,
    d = hypot(dx, dy)
  const h = Math.sqrt(158 * 158 - (d * d) / 4)
  const ex = 94 + dx / 2 + (dy * h) / d,
    ey = 251 + dy / 2 - (dx * h) / d
  // Rubber conveyor and turned brass rollers.
  for (const u of [172, 398]) box(u, 322, 22, 27, 4, teal, ink, 2)
  box(140, 292, 304, 46, 23, ink, coal, 2.6)
  box(144, 298, 296, 34, 17, grad(0, 295, 0, 333, '#54917b', '#1a4a40'), gold, 1.4)
  for (let i = 0; i < 9; i++) {
    let u = 166 + 31 * i
    e(u, 315, 13, 13, brass(b, u - 11, 303, u + 11, 327), coal)
    e(u, 315, 6.5, 6.5, teal, ink)
    line([u, 315, u + 5 * cos(t * 5), 315 + 5 * sin(t * 5)], ivory, 2)
  }
  const release = ease(s, 3.68, 5)
  const arrive = ease(s, 5, 5.98)
  if (s < 5) {
    g.save()
    g.translate((s > 3.68 ? 375 : x) + 59 * release, 292 - 86 * lift)
    g.scale(1 - release, 1 - release)
    parcel(b, 0, 0, lift)
    g.restore()
  } else {
    g.save()
    g.translate(162 + 54 * arrive, 292)
    g.scale(arrive, arrive)
    parcel(b, 0, 0, 0)
    g.restore()
  }
  // Feed cable, cast base and articulated links.
  const cable = [56, 268, [16, 196, ex - 69, ey - 22, ex, ey - 21], [ex + 76, ey - 56, x + 27, y - 98, x, y]]
  line(cable, coal, 10)
  line(cable, red, 6)
  line(cable, '#ed9b66', 1.6)
  beam(b, 94, 251, ex, ey, 24)
  beam(b, ex, ey, x, y, 20)
  p([38, 330, 57, 251, [92, 213, 131, 251], 150, 330], enamel(b, 32, 244, 152, 272), ink, 2.7)
  grain(37, 231, 112, 100, 350)
  box(25, 322, 139, 26, 9, brass(b, 25, 320, 164, 336), ink, 2.6)
  box(33, 330, 123, 10, 5, ink)
  for (let i = 0; i < 5; i++) line([62 + 14 * i, 298, 58 + 14 * i, 312], ink, 5)
  for (const [u, v, r] of [
    [94, 251, 38],
    [ex, ey, 34],
  ]) {
    e(u, v, r, r, enamel(b, u - r, v - r, u + r, v + r), ink, 2.6)
    wheel(b, u, v, r * 0.83, (u === 94 ? 1 : -1) * Math.atan2(dy, dx) + lift * 1.4)
  }
  // The wrist is a small lacquered guardian with an electromagnet below.
  box(x - 15, y + 13, 30, 26, 5, brass(b, x - 15, 0, x + 15, 0))
  box(x - 23, y + 29, 46, 10, 4, red, ink, 2)
  box(x - 30, y - 24, 60, 49, 19, brass(b, x - 25, y - 25, x + 22, y + 28), ink, 2.4)
  box(x - 23, y - 16, 46, 29, 12, coal)
  for (const dir of [-1, 1]) {
    e(x + dir * 10, y - 2, 3, 1 + 4 * (1 - Math.max(0, cos((2 * PI * s) / 3)) ** 90) + voice, ivory)
    line([x + dir * 16, y + 6, x + dir * 13, y + 6], red, 2.6)
  }
  lamp(b, x, y - 25, 5, lift)
  if (lift > 0.7) b.shine(x + 46, y + 55, 14 * lift, gold)
  flecks(b, [
    [44, 129, 10],
    [385, 52, 18],
    [410, 75, 7],
    [443, 222, 10],
  ])
  g.restore()
}

// Project a dovetail peg and the block faces along the same isometric axes.
function block(b, x, y, r, h, top, left, right) {
  const { p, line, grain } = b
  const v = r * 0.5
  p([x - r, y, x, y + v, x, y + v + h, x - r, y + h], left, ink, 2.3)
  grain(x - r, y, r, h + v, 320)
  p([x + r, y, x, y + v, x, y + v + h, x + r, y + h], right, ink, 2.3)
  grain(x, y, r, h + v, 275)
  p([x - r, y, x, y - v, x + r, y, x, y + v], top, ink, 2.2)
  grain(x - r, y, 2 * r, 2 * v, 285)
  line([x - r + 7, y, x, y + v - 4, x + r - 7, y], ivory, 1.5)
  if (r > 50) {
    line([x - r + 4, y + h - 10, x, y + h + v - 8, x + r - 4, y + h - 10], honey, 2)
    line([x, y + v + 3, x, y + v + h - 12], ink, 2.5)
    for (const d of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const u = d * (r - i * 4 - 7)
        line([x + u, y + v + h - 15 - Math.abs(u) * 0.5, x + u, y + v + h - 30 - Math.abs(u) * 0.5], ink, 1)
      }
    }
  }
}
function socket(b, x, y, r) {
  b.p([x - r, y, x, y - r / 2, x + r, y, x, y + r / 2], coal, honey, 2)
  b.p([x - r + 5, y, x, y - r / 2 + 2, x, y + 5, x - r / 2, y + 6], ink, null)
}
function pin(b, x, y, d) {
  b.p([x, y, x + 38 * d, y - 19, x + 38 * d, y + 4, x, y + 23], gold, ink, 2)
  b.p([x, y, x + 38 * d, y - 19, x + 16 * d, y - 30, x - 22 * d, y - 11], honey, ink, 2)
  b.p(
    [x - 22 * d, y - 11, x, y, x, y + 23, x - 22 * d, y + 12],
    b.grad(x - 19 * d, y, x, y, '#935123', gold),
    ink,
    1.8,
  )
}
export function drawModule(g, opts) {
  const b = stage(g, opts, 355),
    { grad, line, t, voice } = b
  const cycle = (t + 1.05) % 6
  const snap = ease(cycle, 0.75, 1.67) - ease(cycle, 4.8, 5.8)
  const drop = ease(cycle, 1.55, 2.32) - ease(cycle, 3.95, 4.77)
  const gap = 54 * (1 - snap)
  const turn = t * 0.7 + snap * 0.82 + drop * 1.1
  const green = grad(175, 65, 297, 304, '#d8ebbb', '#7ebf9d', '#357161')
  const edge = grad(145, 94, 255, 321, '#83bea2', '#4e8e75', '#205045')
  // Rear block has a lift-out cap. Each wing travels along its tenon.
  const cy = 129
  block(b, 240, cy, 78, 89, green, teal, ink)
  socket(b, 240, cy, 39)
  for (const d of [-1, 1]) {
    pin(b, 240 + d * 46, cy + 50, -d)
    const x = 240 + d * (80 + gap),
      y = cy + 40 + gap / 2
    block(b, x, y, 78, 88, green, edge, teal)
    if (d < 0) {
      g.save()
      g.translate(x, y)
      g.scale(1, 0.56)
      wheel(b, 0, 0, 49, turn)
      g.restore()
    } else {
      block(b, x, y - 20, 37, 20, ivory, gold, '#9a5126')
      socket(b, x, y - 20, 20)
    }
    g.save()
    g.translate(x + d * 40, y + 60)
    g.transform(0.89, -d * 0.44, 0, 1, 0, 0)
    if (d > 0) wheel(b, 0, 0, 35, -turn)
    else {
      b.box(-31, -18, 62, 36, 10, ink, honey)
      for (let i = -1; i <= 1; i++) lamp(b, i * 17, 0, 5, snap * (0.7 + 0.3 * cos(t * 5 - i)))
    }
    g.restore()
  }
  // Red cap descends after the side blocks have joined.
  const capY = cy - 43 - 50 * (1 - drop)
  block(b, 240, capY + 22, 30, 32, honey, gold, '#a25622')
  block(b, 240, capY, 58, 36, '#f38b54', red, '#862c1b')
  g.save()
  g.translate(240, capY)
  g.scale(1, 0.58)
  wheel(b, 0, 0, 34, -turn)
  g.restore()
  const fy = cy + 80 + gap * 0.57
  for (const d of [-1, 1]) pin(b, 240 + d * 33, fy + 15, d)
  block(b, 240, fy, 78, 88, grad(199, fy - 12, 258, fy + 34, ivory, '#edc272'), gold, '#ab5326')
  g.save()
  g.translate(240, fy)
  g.scale(1, 0.57)
  wheel(b, 0, 0, 49, turn, '#83bc9e')
  g.restore()
  // Chasing lamps trace the path around the folded front corner.
  for (const d of [-1, 1]) {
    line([240 + d * 69, fy + 32, 240 + d * 49, fy + 42, 240 + d * 38, fy + 64, 240, fy + 83], ink, 8)
    line([240 + d * 69, fy + 32, 240 + d * 49, fy + 42, 240 + d * 38, fy + 64, 240, fy + 83], honey, 2)
  }
  for (let i = -3; i <= 3; i++) {
    const j = Math.abs(i)
    const power = drop * (0.5 + 0.5 * cos(6 * t - i * 1.2))
    lamp(
      b,
      240 + Math.sign(i) * [0, 38, 49, 69][j],
      fy + [83, 64, 42, 32][j],
      i === 0 ? 9 : 5,
      power + 0.2 * voice,
    )
  }
  if (drop > 0.72) {
    for (const d of [-1, 1])
      for (let i = 0; i < 3; i++) {
        const x = 240 + d * (86 + i * 19),
          y = 61 + i * 15
        line([x, y, x + d * 14 * drop, y - 19 * drop], gold, 2.5)
      }
  }
  flecks(b, [
    [74, 91, 15],
    [105, 68, 7],
    [386, 64, 17],
    [406, 93, 8],
    [394, 306, 11],
    [70, 309, 10],
  ])
  g.restore()
}

// Feed-forward lattice. Dots activate in travelling waves; the outputs
// stream outwards only after the pulse has traversed the inner core.
function pulse(b, x, y, u, v, t) {
  const phase = t - Math.floor(t)
  const dx = u - x,
    dy = v - y
  const a = Math.max(0, phase - 0.17)
  b.line([x, y, u, v], gold, 1.8)
  b.line([x + a * dx, y + a * dy, x + phase * dx, y + phase * dy], honey, 3.1)
  b.e(x + phase * dx, y + phase * dy, 2.2, 2.2, ivory)
}
function circuit(b, d) {
  const { e, line, t } = b
  const col = (i) => 240 + d * [99, 153, 204][i]
  const row = (i, j) => 186 + (j - [2, 1.5, 1][i]) * [53, 70, 77][i]
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 4 - i; j++) {
      for (const k of [0, 1]) {
        const x = col(i),
          y = row(i, j + k),
          u = col(i + 1),
          v = row(i + 1, j)
        line([x, y, u, v], ink, 5)
        pulse(b, x, y, u, v, t * d * 1.2 - 0.5 * i - j * 0.22)
      }
    }
  }
  for (let i = 1; i < 3; i++)
    for (let j = 0; j < 5 - i; j++) {
      const x = col(i),
        y = row(i, j)
      e(x, y, 15, 15, brass(b, x - 10, y - 10, x + 10, y + 10), ink, 2.2)
      lamp(b, x, y, 8, 0.5 + 0.5 * cos(PI * 2 * (d * t * 1.2 - i * 0.5 - j * 0.22)))
    }
}
export function drawNeural(g, opts) {
  const b = stage(g, opts, 356),
    { t, voice, box, e, p, grad, line, grain } = b
  const wave = 0.5 + 0.5 * sin(5 * t)
  for (const d of [-1, 1]) circuit(b, d)
  box(111, 336, 258, 20, 9, brass(b, 112, 339, 373, 351), ink, 2.3)
  box(133, 322, 214, 20, 7, teal, ink, 2)
  for (let i = -4; i <= 4; i++) {
    const x = 240 + i * 22
    const y = 32 + Math.abs(i) * 4
    box(x - 5, y, 10, 304 - y, 4, brass(b, x - 5, y, x + 5, y), ink, 1.9)
    e(x, y, 5, 5, ivory, ink)
  }
  for (let i = -4; i <= 4; i++)
    for (const d of [-1, 1]) {
      const y = 186 + i * 26.5
      box(240 + d * 103 - 16, y - 5, 32, 10, 3, brass(b, 0, y - 5, 0, y + 5), ink)
    }
  box(133, 64, 214, 252, 24, coal, ink, 2.7)
  box(133, 58, 214, 250, 23, enamel(b, 119, 51, 332, 309), ink, 2.5)
  grain(133, 58, 214, 250, 840)
  box(140, 65, 200, 236, 19, null, honey, 1.6)
  box(150, 76, 180, 214, 15, grad(153, 88, 285, 287, '#2a6558', coal, '#102824'), ink, 2)
  grain(150, 76, 180, 214, 620, '#9dd4a639')
  for (const d of [-1, 1])
    for (const s of [-1, 1]) {
      lamp(b, 240 + d * 89, 183 + s * 105, 5, wave)
      for (let i = 0; i < 4; i++) {
        const x = 240 + d * (13 + i * 18),
          y = 183 + s * 87
        line([x, y, x, y - 24 * s, 240 + d * (10 + i * 6), 183 + s * 34], jade, 1.45)
        e(x, y, 4, 4, honey, ink)
      }
    }
  e(240, 183, 80, 80, '#162e2de9', gold, 2)
  e(240, 183, 73, 73, null, jade, 1.1)
  for (let i = 0; i < 48; i++) {
    const a = (i * PI) / 24 + t * 0.4
    line(
      [240 + 74 * cos(a), 183 + 74 * sin(a), 240 + 78 * cos(a), 183 + 78 * sin(a)],
      i % 4 === 0 ? honey : teal,
      1.6,
    )
  }
  // Nested lotus of connected neurons inside the die.
  const points = []
  for (let i = 0; i < 8; i++) {
    const a = (i * PI) / 4 - 0.21 * t
    const r = 55 + 5 * cos(t * 4 + (i * PI) / 2) + 4 * voice
    points.push([240 + r * cos(a), 183 + r * sin(a)])
  }
  for (let i = 0; i < 8; i++) {
    const [x, y] = points[i]
    pulse(b, x, y, ...points[(i + 3) % 8], t * 0.86 + i / 8)
    pulse(b, 240, 183, x, y, t * 1.2 + i / 4)
  }
  points.forEach(([x, y], i) => lamp(b, x, y, 6, 0.5 + 0.5 * cos(5 * t - (i * PI) / 2)))
  const r = 23 + 4 * wave + voice * 4
  e(240, 183, r + 11, r + 11, '#f8c64845')
  p([240, 183 - r, 240 + r, 183, 240, 183 + r, 240 - r, 183], red, honey, 2.6)
  b.shine(240, 183, r * 0.79, ivory)
  for (let i = -3; i <= 3; i++) lamp(b, 240 + 22 * i, 332, 4, 0.5 + 0.5 * cos(6 * t - i * 1.2))
  flecks(b, [
    [73, 54, 15],
    [100, 41, 7],
    [384, 56, 11],
    [43, 315, 10],
    [413, 315, 13],
  ])
  g.restore()
}
