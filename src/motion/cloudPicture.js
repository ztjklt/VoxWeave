// A celadon archive. Every sheet follows the same path, disappearing behind
// the lip of a slot before the corresponding drive indicator lights up.
import { studyBrushes } from './studyPicture.js'
const { sin, cos, PI } = Math
const ink = '#193b34',
  black = '#102d2c',
  teal = '#397667',
  jade = '#88b599',
  red = '#c34020',
  gold = '#c38b3d',
  sun = '#ffe2a0',
  milk = '#fff6dc',
  umber = '#784222'
const ease = (t, a, b) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return u * u * (3 - 2 * u)
}
const brass = ({ grad }, x, y, u, v) =>
  grad(x, y, u, v, '#a8672b', '#e3b765', '#fff4bf', '#bf8133', '#e6b85d')
function rivet({ e }, x, y, r = 2.7) {
  e(x + 0.5, y + 1, r + 0.4, r + 0.5, black, ink, 0.8)
  e(x, y, r, r, gold, ink, 0.95)
  e(x - r * 0.32, y - r * 0.33, 0.46 * r, 0.35 * r, sun)
}
function cloud(b, t, level) {
  const { g, e, p, line, grad, grain } = b
  g.save()
  g.translate(238 + 3 * sin(2 * t), 93 + 4 * cos(t * 2.3))
  const outline = [
    -89,
    53,
    [-149, 53, -153, -19, -101, -22],
    [-99, -52, -68, -61, -44, -49],
    [-8, -100, 66, -75, 68, -29],
    [97, -39, 121, -18, 118, 5],
    [154, 25, 128, 54, 105, 53],
  ]
  g.save()
  g.translate(0, 7)
  p(outline, ink, black, 2.7)
  g.restore()
  p(outline, grad(-3, -70, 4, 61, '#e6e9c3', '#72b097', '#337864', '#245249'), ink, 2.8)
  grain(-139, -70, 271, 127, 680, '#183d3240')
  g.save()
  g.scale(0.952, 0.915)
  p(outline, null, sun, 1.4)
  g.restore()
  line(
    [-127, 11, [-126, -9, -108, -13, -93, -13], [-94, -38, -68, -54, -44, -40], [-19, -76, 44, -70, 58, -29]],
    milk,
    2.2,
  )
  // Hand-drawn lucky-cloud spirals.
  for (const [x, y, r] of [
    [-72, -17, 17],
    [-101, 19, 19],
    [72, 13, 23],
    [92, 30, 12],
  ]) {
    const a = []
    for (let i = 0; i < 47; i++) {
      let angle = (10 * i) / 46
      const d = r * (1 - (0.86 * i) / 46)
      a.push(x + d * cos(angle), y + d * sin(angle))
    }
    line(a, '#e2e4b9', 1.5)
  }
  for (let i = 0; i < 5; i++) line([-91 + i * 3, 36 + i * 2, -67 + i * 7, 36 + i * 2], jade, 0.89)
  // Transfer arrows travel independently, like a printed stamp on the cloud.
  for (let i = 0; i < 2; i++) {
    g.save()
    g.translate(i ? 24 : -18, (i ? 3 : -6) + 6 * sin(3 * t + i * PI))
    if (i) g.rotate(PI)
    const k = 1 + level * 0.05
    g.scale(k, k)
    p([-9, 23, -9, -2, -25, -2, 0, -30, 25, -2, 9, -2, 9, 23], i ? brass(b, 0, -28, 10, 24) : milk, ink, 1.7)
    line([-4, 16, -4, -8, -12, -8, -2, -20], i ? milk : '#cfad6e', 1.22)
    line([-7, 29, 7, 29], i ? gold : milk, 3.1)
    g.restore()
  }
  g.restore()
}
function rack(b, t, level) {
  const { g, grad, p, box, line, e, grain } = b
  for (const x of [131, 296]) {
    box(x, 329, 38, 27, 5, black, ink, 1.9)
    box(x - 1, 344, 40, 8, 3, brass(b, x, 345, x + 40, 345), ink, 1.5)
  }
  // A shallow top in perspective, with a visible slot under the moving paper.
  p(
    [107, 192, 158, 160, [160, 158, 170, 158], 388, 158, [396, 158, 393, 165], 343, 198],
    grad(196, 159, 213, 199, teal, jade, '#dcdca2'),
    ink,
    2,
  )
  grain(118, 158, 277, 39, 230)
  for (let i = 0; i < 5; i++) line([171 + i * 5, 163, 145 + i * 5, 181], ink, 1.3)
  for (let i = 0; i < 6; i++) line([353 + i * 5, 163, 327 + i * 5, 181], ink, 1.34)
  p([178, 181, 195, 168, 331, 168, 313, 181], brass(b, 192, 167, 300, 183), ink, 1.36)
  p([185, 179, 197, 171, 321, 171, 311, 179], black, ink, 1.31)
  for (let j = 0; j < 3; j++) {
    const y = 190 + j * 50
    g.save()
    g.translate(347, y)
    g.transform(1, -0.66, 0, 1, 0, 0)
    box(-16, 0, 63, 50, 5, grad(0, 0, 45, 20, black, teal, ink), black, 2.1)
    grain(-10, 0, 57, 50, 130)
    line([3, 6, 42, 6], jade, 0.87)
    for (let i = 0; i < 7; i++) line([9 + i * 4, 15, 9 + i * 4, 38], black, 2.1)
    for (const v of [10, 41]) rivet(b, 40, v, 1.7)
    g.restore()
    box(100, y, 249, 51, 10, grad(101, y, 106, y + 52, '#e2d79a', teal, ink, black), black, 2.4)
    box(104, y + 4, 240, 42, 7, grad(144, y + 4, 148, y + 46, jade, teal, ink), gold, 1.14)
    grain(105, y + 4, 237, 43, 290)
    box(113, y + 9, 219, 32, 5, brass(b, 111, y + 4, 119, y + 52), ink, 1.7)
    box(118, y + 13, 153, 23, 3, grad(152, y + 12, 152, y + 37, black, '#28584a', black), ink, 1.14)
    for (let i = 0; i < 11; i++) {
      const x = 122 + i * 4.6
      line([x, y + 17, x, y + 32], jade, 1.13)
    }
    box(175, y + 18, 87, 12, 3, black, ink, 0.9)
    const progress = (t / 2.4 + 0.14 + j * 0.25) % 1
    for (let i = 0; i < 13; i++) {
      const x = 179 + i * 6.1
      const active = i <= 12 * progress
      line([x, y + 21, x, y + 27], active ? (j === 1 ? '#f39549' : sun) : '#3a7261', 3.37)
    }
    for (let i = 0; i < 2; i++) {
      const x = 280 + i * 11
      e(x, y + 25, 4, 4, (Math.floor(t * 3) + i + j) % 3 === 0 ? red : teal, ink, 1)
      e(x - 1, y + 24, 1.38, 1.38, i ? milk : sun)
    }
    const x = 313,
      v = y + 25
    e(x, v, 14, 14, grad(x - 8, v - 13, x + 8, v + 11, teal, black), ink, 1.4)
    e(x, v, 10.5, 10.5, brass(b, x - 7, v - 9, x + 7, v + 9), ink, 1)
    const a = t * (j === 1 ? -3 : 2.6) + j * 3 + level * 0.09
    for (let i = 0; i < 3; i++) {
      const theta = a + (2 * PI * i) / 3
      e(x + cos(theta) * 6.5, v + sin(theta) * 6.5, 2.3, 1.45, ink, null, 1, theta)
    }
    e(x, v, 2.55, 2.55, j === 1 ? red : teal, ink, 0.82)
    for (const w of [110, 339]) for (const h of [9, 41]) rivet(b, w, y + h, 1.95)
  }
}

function sheet(b, t, i) {
  const { g, p, line, grain, grad, box, e } = b
  const phase = (t / 4.8 + i * 0.5 + 0.216) % 1
  if (phase > 0.73) return
  g.save()
  g.beginPath()
  g.rect(0, 0, 480, 176)
  g.clip()
  const f = ease(phase, 0.04, 0.56),
    x = 67 + 188 * f,
    y = 109 - 29 * sin(f * PI) + 19 * f + 111 * ease(phase, 0.51, 0.704)
  g.translate(x, y)
  g.rotate(-0.48 * (1 - f) + 0.3 * sin(f * PI * 2))
  const s = 0.28 + 0.72 * ease(phase, 0, 0.152)
  g.scale(s, s)
  g.globalAlpha *= ease(phase, 0, 0.09)
  p(
    [-36, -47, 16, -47, 36, -27, 36, 47, -36, 47],
    grad(-35, -47, 31, 37, milk, '#fffbea', '#ecc77d'),
    ink,
    1.89,
  )
  grain(-34, -47, 67, 94, 173)
  p([16, -47, 16, -27, 36, -27], sun, ink, 1.4)
  box(-27, -37, 34, 8, 1, red, umber, 0.85)
  for (let j = 0; j < 4; j++) line([-26, -20 + j * 6, 25 - 13 * sin(j * 2) ** 2, -20 + j * 6], teal, 1.6)
  if (i === 0) {
    box(-26, 7, 51, 30, 1, '#cad3af', ink, 0.91)
    e(10, 16, 6, 6, red)
    p([-26, 32, -9, 14, 3, 28, 9, 24, 25, 37, -26, 37], teal, ink, 1)
  } else {
    for (let j = 0; j < 5; j++)
      box(
        -26 + j * 10,
        9 + 16 * sin(j * 2) ** 2,
        7,
        25 - 16 * sin(j * 2) ** 2,
        1,
        j === 1 ? red : teal,
        ink,
        0.72,
      )
  }
  g.restore()
}
function folder(b, t) {
  const { g, p, grad, line, grain, e } = b
  g.save()
  g.translate(92, 296)
  g.rotate(-0.105 + 0.013 * sin(2 * t))
  p(
    [-69, 41, -66, -45, [-66, -54, -59, -54], -30, -54, -18, -44, 56, -44, [62, -44, 62, -36], 65, 43],
    grad(-64, -52, -27, 39, '#e3914a', '#ab4025', '#722c1c'),
    ink,
    2.1,
  )
  for (let j = 0; j < 3; j++) {
    g.save()
    g.translate(4 + j * 3, -15 - 7 * sin(j + 3 * t))
    g.rotate(0.07 * j + 0.04 * cos(j + 2 * t))
    p([-52, -28, 42, -28, 42, 49, -52, 49], milk, ink, 1.22)
    line([-42, -21, 14, -21], gold, 1.4)
    line([-42, -16, 27, -16], teal, 1.4)
    g.restore()
  }
  p(
    [
      -65,
      46,
      [-69, 46, -66, 37],
      -49,
      -20,
      [-48, -23, -42, -23],
      67,
      -23,
      [77, -23, 75, -16],
      59,
      43,
      [57, 47, 52, 47],
    ],
    grad(-18, -27, 5, 46, '#e77840', red, '#9c341d'),
    ink,
    2.2,
  )
  grain(-68, -20, 146, 68, 260)
  line([-61, 39, -44, -17, 68, -17, 54, 40, -61, 40], sun, 1.07)
  p([-19, 2, 37, 2, 33, 21, -24, 21], brass(b, -17, 3, 33, 21), ink, 1.3)
  for (const x of [-15, 28]) rivet(b, x, 11, 1.82)
  line([-8, 11, 21, 11], umber, 1.7)
  g.restore()
}
function flow({ g, line, e }, t, side) {
  g.save()
  g.translate(side === 1 ? 334 : 123, 100)
  g.scale(side, 1)
  const d = side === 1 ? 95 : 62
  for (let j = 0; j < 2; j++) {
    g.save()
    g.translate(j * 12, -j * 12)
    const length = side === 1 ? 187 : 133
    const tube = [0, 0, d - 16, 0, [d, 0, d, 16], d, length - 16, [d, length, d - 16, length], 0, length]
    line(tube, j ? gold : teal, j ? 1.31 : 2.1)
    g.setLineDash([4, 14])
    g.lineDashOffset = (-48 * t + j * 7) * side
    line(tube, j ? red : jade, j ? 2.8 : 4.7)
    g.setLineDash([])
    e(d, 58, 4.8, 4.8, sun, ink, 1.31)
    g.restore()
  }
  g.restore()
}
export function drawCloudPicture(g, { time = 0, level = 0, still = false } = {}) {
  const b = studyBrushes(g),
    { grad, e, line, shine } = b
  const t = still ? 0 : Math.max(0, time)
  if (still) level = 0
  e(237, 194, 172, 172, grad(238, 21, 236, 343, '#e6b95e32', '#ffe99e24', '#dca85230'), '#d7a76166', 0.97)
  e(237, 194, 163, 163, null, '#bf895f52', 0.84)
  e(242, 349, 197, 12, '#56321b18')
  e(206, 352, 155, 7, '#3f2b151d')
  for (let i = 0; i < 19; i++) {
    let x = 36 + ((i * 31) % 340),
      v = 349 + 10 * sin(i * 38)
    line([x, v, x + 34 + 16 * sin(i), v - 0.38], '#60391856', 0.76)
  }
  flow(b, t, -1)
  flow(b, t, 1)
  cloud(b, t, level)
  rack(b, t, level)
  for (let i = 0; i < 2; i++) sheet(b, t, i)
  folder(b, t)
  for (const [x, y, r] of [
    [64, 194, 9],
    [396, 64, 15],
    [118, 40, 9],
    [423, 314, 12],
    [394, 338, 6],
  ])
    shine(x, y, r * (0.81 + 0.3 * cos(4 * t + x)), gold)
  g.restore()
}
