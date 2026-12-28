import { pictureBrushes } from './vitalPicture.js'

const ink = '#143731',
  green = '#39705c',
  gold = '#d7a157',
  paper = '#fff5cf',
  red = '#bb472a'
const { PI, sin, cos } = Math,
  tau = 2 * PI
function leaf({ turn, path, line, dust, wash }, x, y, r, s) {
  turn(
    x,
    y,
    r,
    () => {
      path(
        [0, 0, [-25, -28, -22, -58, 10, -87], [7, -71, 33, -30, 0, 0]],
        wash(-14, -15, 13, -55, '#123e32', '#46825d', '#95a959'),
        ink,
        1.2,
      )
      dust(-16, -85, 34, 84, 142)
      line([0, 6, [0, -24, 0, -46, 9, -80]], '#e4c878', 1.18)
      for (let i = 0; i < 5; i++) {
        const v = -11 - 10 * i
        line([1, v, [8, v - 6, 13, v - 17]], '#d6db90b0', 0.91)
        line([0, v - 4, [-6, v - 14, -12 + i, v - 15]], '#ffc97982', 0.91)
      }
    },
    s,
  )
}
function backdrop(b, t) {
  const { oval, line, dust, wash, turn, path } = b
  oval(239, 207, 183, 165, wash(267, 26, 214, 376, '#96b4a5aa', '#decf9f87', '#fad19755'), null, 1, -0.56)
  dust(43, 41, 389, 332, 480)
  oval(243, 204, 190, 170, null, '#ba82428f', 1, -0.58)
  oval(235, 211, 187, 169, null, '#47796565', 0.8, -0.16)
  oval(236, 329, 183, 24, '#6c402c2c')
  for (let i = 0; i < 11; i++)
    line(
      [44 + i * 7, 319 + i * 4, [142, 321 + i * 4, 384, 314 + i * 4, 423 - i * 11, 320 + i * 4]],
      '#75492646',
      0.7,
    )
  for (let j = 0; j < 3; j++) {
    leaf(b, 108, 282, -0.55 + 0.48 * j + 0.074 * sin(t * 2 + j), 1.46 + 0.45 * sin(2 * j))
    leaf(b, 359, 274, 0.67 - 0.45 * j + 0.06 * sin(t * 2 + j), 1.22 + 0.34 * sin(2 * j))
  }
  for (const [i, [x, y]] of [
    [53, 129],
    [103, 79],
    [361, 86],
    [421, 141],
    [429, 230],
    [66, 179],
  ].entries())
    turn(
      x,
      y + 4 * cos(i + t * 2),
      0,
      () =>
        path(
          [0, -1, [0.05, -0.09, 0.72, 0], [0.09, 0.1, 0, 1], [-0.1, 0.08, -0.72, 0], [-0.05, -0.09, 0, -1]],
          i % 2 ? gold : red,
          null,
        ),
      6 + 4 * sin(4 * t + i),
    )
}
function tier({ path, wash, line, dust, disk, turn }, y, h, w, top) {
  const f = top ? [ink, green, '#649071', green, ink] : ['#6d2822', red, '#e47742', red, '#702623']
  const left = 228 - w,
    right = 228 + w
  path(
    [
      left,
      y,
      [left, y + 39, right, y + 39, right, y],
      right - 3,
      y + h,
      [right - 4, y + h + 38, left + 4, y + h + 38, left + 3, y + h],
    ],
    wash(left, y, right, y, ...f),
    ink,
    2.4,
  )
  dust(left, y + 10, w * 2, h + 34, 367, '#481f123f')
  for (const dy of [3, 7, h - 5, h - 2]) {
    line(
      [left + 3, y + dy, [left + 7, y + dy + 37, right - 7, y + dy + 37, right - 3, y + dy]],
      gold,
      dy === 3 ? 2.6 : 0.98,
    )
  }
  for (let i = 0; i < 13; i++) {
    const a = 0.23 + ((PI - 0.46) * i) / 12
    const x = 228 + (w - 5) * cos(a),
      v = y + h / 2 + 27 * sin(a)
    turn(
      x,
      v,
      -0.17 * cos(a),
      () => {
        if (!top) {
          path([-5, 0, 0, -6, 5, 0, 0, 6], gold, ink, 0.71)
        } else {
          for (let j = 0; j < 5; j++)
            turn(0, 0, (tau * j) / 5, () =>
              path([0, 0, [-7, -9, -3, -14, 0, -12], [3, -14, 7, -9, 0, 0]], i % 2 ? gold : paper, ink, 0.47),
            )
          disk(0, 0, 2.6, red, gold, 0.6)
        }
      },
      0.5 + 0.52 * sin(a),
    )
  }
}
function dumpling({ turn, path, line, wash, dust }, x, y, r, s) {
  turn(
    x,
    y,
    r,
    () => {
      path(
        [
          -40,
          9,
          [-40, 2, -27, -24, -11, -24],
          [-1, -33, 15, -23, 21, -19],
          [30, -14, 36, -10, 40, 10],
          [21, 23, -14, 28, -40, 9],
        ],
        wash(-5, -25, 4, 19, paper, '#ffecc3', '#db9955'),
        ink,
        1.78,
      )
      dust(-38, -24, 74, 44, 74)
      for (let j = -3; j <= 3; j++) {
        const u = j * 10
        const v = -22 + j * j * 2
        path(
          [u - 6, v + 4, [u + 2, v - 13, u + 8, v + 4], [u + 5, v + 3, u * 1.09, u * u * 0.009 - 1]],
          paper,
          '#a7612b',
          1,
        )
      }
      line([-30, 8, [0, 17, 29, 6]], '#fff9da', 1.35)
    },
    s,
  )
}
function lunch(b, opening) {
  const { g, oval, line, path, wash, disk, dust, turn } = b
  tier(b, 266, 33, 125, false)
  tier(b, 200, 64, 132, true)
  oval(228, 201, 132, 31, gold, ink, 2.1)
  oval(228, 202, 125, 26, wash(228, 172, 228, 220, ink, '#894730', '#a26037'), ink, 1.7)
  g.save()
  g.beginPath()
  g.ellipse(228, 202, 124, 25, 0, 0, tau)
  g.rect(96, 99, 264, 103)
  g.clip()
  g.translate(0, 31 * (1 - opening))
  for (let j = 0; j < 6; j++) leaf(b, 252 + j * 11, 205, -0.35 + j * 0.25, 0.69 + 0.13 * cos(3 * j))
  dumpling(b, 172, 176, -0.09, 0.97)
  dumpling(b, 226, 173, 0.22, 0.76)
  dumpling(b, 146, 195, -0.37, 0.84)
  dumpling(b, 184, 205, 0.14, 0.99)
  for (let j = 0; j < 6; j++) {
    const x = 270 + j * 11,
      y = 196 + 11 * cos(4 * j)
    disk(x, y, 13, wash(x - 8, y - 9, x + 6, y + 11, '#faac57', '#d04721', '#a42c21'), ink, 1.2)
    line([x - 8, y - 4, [x - 4, y - 10, x, y - 8]], '#ffebb8', 1.4)
  }
  turn(239, 204, -0.13, () => {
    path(
      [
        -44,
        4,
        [-39, -8, -43, -20, -26, -21],
        [-8, -34, 13, -27, 24, -20],
        [39, -17, 48, -8, 42, 7],
        [46, 24, 27, 26, 19, 28],
        [3, 32, -19, 25, -29, 24],
        [-39, 24, -49, 15, -44, 4],
      ],
      wash(0, -24, 0, 30, paper, '#fffde6', '#e6bb79'),
      ink,
      1.75,
    )
    dust(-43, -22, 85, 53, 78)
    oval(-3, -2, 22, 18, wash(-11, -19, 7, 14, '#ffdc56', '#f4982e', '#d65b1c'), '#ab4f26', 1.5)
    oval(-11, -9, 6, 3, '#fff1b6', null, 1, -0.42)
  })
  for (let i = 0; i < 24; i++) {
    oval(226 + 92 * sin(3.92 * i), 201 + 13 * cos(2.12 * i), 3.4, 1.5, i % 4 ? green : ink, null, 1, 2 * i)
  }
  g.restore()
  line([102, 202, [109, 237, 348, 237, 353, 202]], ink, 1.7)
}
function steam({ g, path }, t, open, level) {
  for (let i = 0; i < 4; i++) {
    const p = ((3 * t) / tau + 0.21 * i) % 1
    const x = 172 + i * 39 + 6 * sin(i + 4 * t)
    const y = 199 - 66 * p
    const dx = 13 * sin(4 * t + i)
    const h = (40 + 63 * p + 9 * level) * open
    g.save()
    g.globalAlpha *= Math.pow(sin(p * PI), 0.8) * open
    path(
      [
        x,
        y,
        [x - 19, y - h * 0.31, x + 35 + dx, y - h * 0.59, x, y - h],
        [x + 14 + dx, y - h * 0.54, x - 28, y - h * 0.38, x, y],
      ],
      '#fffdeaeb',
      '#fff6db78',
      0.8,
    )
    g.restore()
  }
}
function cover({ turn, oval, path, line, wash, dust, box }, t, open) {
  turn(228 + 17 * open, 193 - open * (103 + 8 * sin(3 * t)), open * (-0.2 + 0.068 * cos(t * 2)), () => {
    const lacquer = wash(-133, 0, 135, 0, ink, green, '#689477', green, ink)
    oval(0, 8, 136, 33, ink, ink, 2.4)
    path(
      [-136, 8, -136, -2, [-133, -40, 134, -40, 136, -2], 136, 8, [135, 49, -133, 49, -136, 8]],
      lacquer,
      ink,
      2,
    )
    line([-133, 9, [-126, 43, 124, 43, 133, 9]], gold, 2.25)
    oval(0, -2, 136, 30, wash(-41, -32, 5, 26, green, '#659471', ink), ink, 2)
    dust(-136, -30, 272, 59, 270)
    oval(0, -2, 126, 26, null, gold, 1.6)
    oval(0, -2, 119, 23, null, paper, 0.83)
    oval(0, -2, 79, 15, null, gold, 0.97)
    oval(0, -3, 58, 12, ink, gold, 1.6)
    box(-26, -21, 52, 20, 9, wash(-26, -12, 26, -12, red, '#ed8a4f', red), ink, 1.7)
    oval(0, -20, 38, 11, red, ink, 2.1)
    oval(0, -24, 34, 9, wash(-25, -27, 18, -19, '#fac477', '#e87d40', red), ink, 1.6)
    line([-25, -23, [1, -15, 17, -22]], paper, 1.1)
  })
}
function saucer({ oval, line, wash, path, turn, dust }) {
  oval(356, 317, 69, 19, '#61311c2d')
  path(
    [293, 292, [295, 347, 411, 347, 420, 292]],
    wash(296, 296, 420, 297, green, '#abc29c', paper, '#b08648'),
    ink,
    1.7,
  )
  oval(356, 292, 64, 22, paper, ink, 2.1)
  oval(356, 292, 57, 17, null, green, 2.4)
  oval(356, 294, 48, 14, wash(348, 279, 361, 303, '#371e1b', '#752a19', '#ad4524'), ink)
  dust(304, 280, 104, 28, 57, '#f4ae61c5')
  for (let i = 0; i < 6; i++) oval(350 + 22 * cos(2 * i), 293 + 6 * sin(3 * i), 4, 2, green, gold, 0.8, i)
  for (const [x, y, a] of [
    [309, 343, -0.081],
    [307, 358, -0.019],
  ]) {
    turn(x, y, a, () => {
      path([-216, -1.6, 0, -5, [4, 0, 0, 5], -216, 1.6], wash(0, -4, 0, 4, ink, red, '#733327'), ink, 1.45)
      line([-214, 0, -14, -2], gold, 0.9)
      for (let i = 0; i < 4; i++) line([-13 - i * 5, -4, -13 - i * 5, 4], gold, 1.78)
    })
  }
}
export function drawMealPicture(g, { time = 0, still = false, level = 0 } = {}) {
  const t = still || !Number.isFinite(time) ? 0 : ((((time % 6) + 6) % 6) * tau) / 6
  const v = Math.min(1, Math.max(0, 0.99 + 1.18 * cos(t - 1.99)))
  const open = still ? 1 : v * v * (3 - 2 * v)
  g.save()
  try {
    g.lineCap = g.lineJoin = 'round'
    g.beginPath()
    g.rect(0, 0, 480, 400)
    g.clip()
    g.setLineDash([])
    const b = pictureBrushes(g)
    backdrop(b, t)
    lunch(b, open)
    steam(b, t, open, still || !Number.isFinite(level) ? 0 : Math.min(1, Math.max(0, level)))
    cover(b, t, open)
    saucer(b)
  } finally {
    g.restore()
  }
}
