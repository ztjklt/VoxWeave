import { pictureBrushes } from './vitalPicture.js'

const ink = '#153c35',
  night = '#0f302e',
  jade = '#92c3a4',
  green = '#437c66',
  paper = '#fff2ce',
  red = '#be4529',
  gold = '#e1ad5e'
const { sin, cos, PI } = Math,
  tau = 2 * PI
function smooth(x) {
  const v = Math.max(0, Math.min(1, x))
  return v * v * (3 - 2 * v)
}
function fish(b, x, y, angle, t) {
  const { turn, oval, disk, line, path, wash, dust } = b
  turn(x, y, angle, () => {
    turn(-34, 2, 0.46 * sin(3 * t), () => {
      path(
        [
          3,
          -4,
          [-21, -3, -28, -25, -46, -20],
          [-36, -13, -41, -2, -22, 1],
          [-36, 2, -34, 17, -42, 22],
          [-22, 20, -14, 4, 3, 5],
        ],
        red,
        ink,
        1.7,
      )
      for (const sign of [-1, 1]) line([0, 1, [-21, sign * 2, -24, sign * 10, -36, sign * 15]], gold, 1.2)
    })
    path([-22, -9, [-31, -21, -8, -32, 4, -27], 13, -14], gold, ink)
    path(
      [
        -42,
        -2,
        [-19, -5, -8, -24, 18, -20],
        [34, -19, 50, -7, 46, 0],
        [42, 14, 15, 24, -1, 16],
        [-20, 8, -22, 4, -42, 6],
      ],
      wash(-3, -20, 1, 16, '#e34e2a', gold, paper),
      ink,
      2,
    )
    dust(-39, -20, 81, 39, 90)
    path([-13, -8, [-8, -21, 14, -25, 24, -17], [16, -2, 8, 3, -13, -8]], paper, null)
    path([11, -8, [6, 0, 13, 11, 4, 13], [-5, 15, -13, 4, -9, -5], [-6, -10, 1, -3, 11, -8]], red, null)
    line([22, -12, [15, -1, 21, 8, 27, 11]], ink, 1.2)
    disk(33, -4, 4, night, paper, 1.5)
    disk(34, -5, 1, paper)
    line([45, 0, [43, 3, 38, 3]], ink, 1.2)
    turn(8, 6, 0.34 * sin(3 * t), () => {
      path([0, 0, [-7, 3, -25, 8, -21, 22], [-13, 24, 3, 14, 0, 0]], red, ink)
      line([-5, 7, -17, 18], gold, 1.5)
    })
    oval(-19, 1, 5, 2, paper, null, 1, 0.23)
  })
}

function movie(b, t) {
  const { g, box, line, disk, oval, path, turn, wash, dust } = b
  g.save()
  box(59, 58, 362, 161, 4, wash(240, 57, 240, 214, ink, green, '#d9daa5', '#ffe6ac'), null)
  g.clip()
  disk(310, 122, 46, paper)
  for (let i = 0; i < 16; i++)
    disk(64 + ((i * 83) % 353), 65 + ((i * 31) % 52), 1 + 0.6 * sin(i + t * 2), paper)
  for (let i = 0; i < 6; i++) {
    const x = 94 + i * 50 + 21 * sin(t + i)
    line([x, 89 + i * 11, x + 21 + 12 * sin(i), 89 + i * 11], '#fff5c680', 1.3)
  }
  path(
    [
      50, 116, 90, 95, 117, 123, 155, 90, 163, 103, 175, 98, 199, 125, 232, 109, 283, 153, 341, 121, 390, 154,
      430, 117, 430, 196, 50, 196,
    ],
    '#588771a1',
    null,
  )
  path(
    [49, 122, 94, 142, 137, 117, 199, 153, 238, 137, 303, 173, 387, 127, 430, 143, 430, 193, 49, 193],
    ink,
    null,
  )
  box(58, 175, 364, 45, 0, wash(220, 175, 220, 221, jade, green, night), null)
  for (let i = 0; i < 11; i++) {
    const x = 313 + 16 * sin(i * 3 + t)
    line([x - 24 + 10 * cos(i), 178 + i * 3, x + 18 + 8 * sin(i), 178 + i * 3], i % 3 ? paper : gold, 1.4)
  }
  // The fish moves below the surface at the loop seam.
  const p = t / tau
  const x = 34 + 412 * p
  const u = (p - 0.5) * 3.1
  const y = 112 + 112 * u * u
  for (const s of [-1, 1]) {
    const f = smooth((p - (s > 0 ? 0.72 : 0.24)) * 6)
    if (f <= 0 || f >= 1) continue
    g.save()
    g.globalAlpha *= sin(f * PI)
    for (let i = 0; i < 3; i++) oval(240 + s * 100, 190 + i * 4, 14 + f * 38 + i * 5, 4 + i, null, paper, 1.2)
    for (let i = 0; i < 9; i++) {
      const h = 18 + ((i * 31) % 45)
      oval(
        240 + s * 100 + f * (i - 4) * 19,
        182 - h * sin(f * PI),
        2.3,
        5 - (i % 3),
        paper,
        null,
        1,
        (i - 4) * 0.21,
      )
    }
    g.restore()
  }
  fish(b, x, y, Math.atan(1.68 * u), t * 3)
  path([56, 198, [147, 182, 293, 211, 426, 192], 426, 226, 56, 226], '#254f49b5', null)
  for (let i = 0; i < 14; i++) {
    const x = 62 + i * 25 + 10 * cos(t * 3 + i),
      y = 200 + ((i * 5) % 17)
    line([x, y, [x + 9, y + 3, x + 21, y]], jade, 1.5)
  }
  for (const side of [-1, 1])
    turn(side < 0 ? 59 : 421, 58, 0, () => {
      g.scale(side, 1)
      path(
        [1, -8, -33, -8, [-41, 25, -38, 53, -5, 73], [-36, 96, -20, 135, -27, 165], 5, 165],
        wash(0, 4, -42, 3, '#802b1c', red, '#de7644'),
        ink,
        2,
      )
      line([-25, -1, [-26, 29, -17, 49, -1, 60]], gold, 2.3)
      line([-18, 81, [-12, 75, 0, 77]], gold, 5)
      line([-7, 85, [-20, 126, -14, 159]], gold, 2)
    })
  g.restore()
  box(59, 58, 362, 161, 4, null, gold, 2)
  dust(59, 58, 362, 161, 360)
}

function tracks(b, scan, t, voice) {
  const { box, line } = b
  box(56, 221, 368, 100, 4, night, null)
  // The bright bar and sound envelope share the lens playhead.
  for (const [j, widths] of [
    [32, 20, 44, 34, 18, 46, 20, 24],
    [37, 14, 49, 21, 35, 26, 18, 39],
  ].entries()) {
    let x = 91
    for (const width of widths) {
      const y = 237 + 18 * j
      const lit = Math.abs(x + width / 2 - scan) < width * 0.5 + 5
      const color = lit ? '#ff8352' : x < scan ? gold : paper
      line([x, y, x + width, y], color, lit ? 8 : 5.5)
      x += width + 8
    }
  }
  for (let i = 0; i < 60; i++) {
    const x = 92 + i * 5
    const accent = Math.exp(-((x - scan) ** 2) / 570)
    const a =
      3 +
      10 * (0.54 + 0.46 * sin(i * 0.48 + t * 5)) * (0.6 + 0.4 * cos(i * 1.7 - t * 6)) +
      accent * (4 + 4 * voice)
    line([x, 291 - a, x, 291 + a], accent > 0.45 ? '#ff8452' : x < scan ? gold : jade, 2.7)
  }
}

function lens(b, scan, t, voice) {
  const { g, disk, line, box, turn, wash, oval } = b
  const y = 264 + 7 * sin(t * 2)
  turn(scan, y, -0.68 + 0.08 * sin(t), () => {
    box(-8, 51, 16, 43, 4, gold, ink, 2.7)
    box(-14, 75, 28, 65, 12, wash(-14, 97, 14, 96, '#721f19', red, '#ee8952', '#902912'), ink, 3)
    box(-14, 76, 28, 9, 2, gold, ink, 2)
    for (let i = 0; i < 3; i++) line([-10, 118 + i * 5, 10, 118 + i * 5], gold, 1.65)
  })
  disk(scan, y, 63, wash(scan - 50, y - 41, scan + 48, y + 48, paper, gold, '#ad6331', gold), ink, 3.4)
  disk(scan, y, 57, ink, paper, 1.6)
  disk(scan, y, 52, night, gold, 2.5)
  g.save()
  g.clip()
  g.translate(scan, y)
  g.scale(1.42, 1.42)
  g.translate(-scan, -y)
  tracks(b, scan, t, voice)
  g.restore()
  disk(scan, y, 52, wash(scan - 43, y - 40, scan + 30, y + 29, '#95ebdb63', '#c2faec09', '#5dc2b332'))
  line([scan - 41, y - 19, [scan - 30, y - 45, scan - 8, y - 44]], '#fff7dacf', 3)
  oval(scan + 35, y + 24, 8, 2, '#fff5d890', null, 1, -0.84)
}

export function drawSubtitles(g, { time = 0, level = 0, still = false } = {}) {
  const t = ((still || !Number.isFinite(time) ? 3 : ((time % 6) + 6) % 6) * tau) / 6
  const voice = still || !Number.isFinite(level) ? 0 : Math.max(0, Math.min(1, level))
  const b = pictureBrushes(g)
  const { oval, box, disk, line, wash, dust } = b
  g.save()
  try {
    g.lineJoin = g.lineCap = 'round'
    g.setLineDash([])
    g.beginPath()
    g.rect(0, 0, 480, 400)
    g.clip()
    oval(240, 199, 195, 168, '#81aa895e', null, 1, -0.35)
    dust(44, 26, 390, 347, 405)
    oval(241, 199, 199, 171, null, '#ab783ba3', 1, -0.38)
    oval(240, 346, 202, 16, '#75411e25')
    box(43, 42, 394, 284, 11, wash(55, 38, 245, 351, green, ink, night), ink, 3)
    box(51, 49, 378, 272, 7, null, gold, 1.4)
    for (const y of [40, 327]) {
      box(29, y - 8, 422, 19, 8, wash(0, y - 8, 0, y + 11, gold, paper, gold, '#a9612b'), ink, 2.7)
      for (const x of [29, 447]) {
        box(x - 5, y - 11, 15, 25, 5, red, ink, 2.6)
        line([x + 2, y - 5, x + 2, y + 8], gold, 2)
      }
    }
    movie(b, (t + (still ? 0 : tau * 0.32)) % tau)
    const scan = 98 + 257 * smooth(t / tau < 0.86 ? t / (tau * 0.86) : (1 - t / tau) / 0.14)
    tracks(b, scan, t, voice)
    lens(b, scan, t, voice)
  } finally {
    g.restore()
  }
}
