import { pictureBrushes } from './vitalPicture.js'

const ink = '#153934',
  dark = '#112e2d',
  jade = '#3e8875',
  gold = '#e6b85d',
  red = '#c14c2e',
  skin = '#f5c397',
  paper = '#fff5db'
const { sin, cos, PI } = Math
function ease(t) {
  const u = Math.min(1, Math.max(t, 0))
  return u * u * (3 - 2 * u)
}

// Measured from upright. Carry every joint from the ankle up, so the
// soles cannot slide and the leg segments keep their length.
function pose(depth) {
  const shin = 0.04 + 0.56 * depth,
    thigh = -0.08 - 1.51 * depth,
    lean = 0.045 + 0.65 * depth
  const kx = 205 + 72 * sin(shin),
    ky = 339 - 72 * cos(shin)
  const hipX = kx + 84 * sin(thigh),
    hipY = ky - 84 * cos(thigh)
  const sx = hipX + 85 * sin(lean),
    sy = hipY - 85 * cos(lean)
  return { shin, thigh, lean, kx, ky, hipX, hipY, sx, sy }
}
function leg(b, p, far) {
  const { g, turn, path, line, oval, wash, dust } = b
  const cloth = far ? dark : wash(-19, 0, 22, 0, ink, '#315e57', ink)
  g.save()
  if (far) g.translate(27, -8)
  turn(205, 339, p.shin, () => {
    path(
      [-8, 1, -8, -15, [-17, -36, -19, -57, -14, -74], [-6, -92, 18, -87, 15, -66], 9, -11, 8, 1],
      cloth,
      ink,
      2,
    )
    line([-10, -54, [-14, -42, -6, -19]], '#689384', 1.5)
    path([-10, -15, 10, -15, 9, 3, -9, 3], paper)
    line([-9, -9, 8, -9], red, 2)
  })
  turn(p.kx, p.ky, p.thigh, () => {
    path(
      [
        -13,
        4,
        [-21, -16, -28, -46, -25, -83],
        [-23, -114, 19, -115, 22, -88],
        [27, -65, 18, -25, 14, 2],
        [10, 20, -11, 17, -13, 4],
      ],
      far ? dark : wash(-25, 0, 23, 0, dark, '#2b5752', '#315f5d', ink),
      dark,
      2,
    )
    dust(-24, -86, 48, 96, 155)
    line([-14, -83, [-16, -38, -9, -7]], gold, 2)
    line([-3, -73, [2, -53, 16, -55]], '#a4c1a1', 1.2)
    line([-9, -14, [-4, -8, 4, -8]], '#628578', 1.5)
  })
  turn(205, 339, 0, () => {
    path(
      [-12, 12, [-14, -3, -12, -8, -7, -6], [4, -1, 9, -10, 13, -7], [24, 7, 48, 0, 46, 15], 37, 18, -10, 18],
      far ? '#9b3e29' : red,
      dark,
      2,
    )
    path(
      [-12, 11, [5, 14, 33, 13, 46, 10], 47, 15, [46, 19, 36, 19], -10, 19, [-14, 17, -12, 11]],
      paper,
      ink,
      1.7,
    )
    line([0, 6, 12, 2, 4, 9, 19, 5], gold, 2)
    for (let i = 0; i < 3; i++) line([13 + i * 5, -6 + i * 3, 9 + i * 5, -1 + i * 3], paper, 1.7)
  })
  g.restore()
}
function arm(b, p, depth, far) {
  const { g, turn, path, line, wash, dust } = b
  const a = (far ? 0.76 : 0.96) * (1 - depth) + (far ? -0.04 : 0.09)
  const c = a - 0.18 + 0.09 * depth
  const fill = far ? '#d29068' : skin
  turn(p.sx + (far ? 12 : -5), p.sy + (far ? -6 : 3), a, () => {
    path([18, -11, 53, -8, [65, -7, 64, 8, 53, 9], 18, 11], fill, ink, 1.8)
    turn(53, 0, c - a, () => {
      path(
        [
          -4,
          -8,
          [7, -12, 32, -5, 49, -5],
          58,
          -10,
          [65, -13, 64, -7, 60, -5],
          71,
          -4,
          [81, -3, 74, 2, 68, 3],
          [68, 9, 52, 7, 48, 5],
          [24, 5, 3, 13, -4, 8],
        ],
        fill,
        ink,
        1.6,
      )
      line([60, 2, 71, 2], '#a05638')
      path([37, -6, 45, -6, 45, 6, 37, 6], far ? jade : red, ink, 1.2)
    })
    path(
      [-9, -11, [6, -19, 23, -14, 32, -12], 31, 14, [15, 15, -8, 15, -12, 9], [-18, 1, -15, -7, -9, -11]],
      far ? ink : wash(0, -12, 0, 14, '#91c0a0', jade, ink),
      ink,
      1.8,
    )
    dust(-13, -15, 46, 30, 52)
    line([26, -12, 25, 14], gold, 3)
  })
}
function head(b, p, depth, t) {
  const { turn, path, disk, oval, line, wash, dust } = b
  const x = p.sx + 30 * sin(p.lean) + 5,
    y = p.sy - 32 * cos(p.lean) - 3 - depth * 8
  turn(x, y, 0.04 + depth * 0.12, () => {
    turn(-26, -14, 0.25 * sin(t - 0.9) - 0.2 * depth, () => {
      const wave = 8 * sin(t - 1.7)
      path(
        [
          2,
          -3,
          [-24, -31, -45, 11, -74, wave],
          [-65, 14 + wave, -46, 23 + wave, -25, 10],
          [-35, 21, -45, 23, -48, 24],
          [-21, 25, -9, 5, 2, 5],
        ],
        wash(0, -15, 0, 21, dark, ink, '#306357'),
        dark,
        1.9,
      )
      line([-8, -5, [-32, -7, -33, wave + 13, -60, wave + 7]], '#68927b', 1.7)
      path([0, 0, -25, 26 + wave, -24, 16 + wave, -35, 18 + wave], red, ink, 1.2)
      disk(-2, 0, 7, red, dark)
      disk(-4, -3, 2, gold)
    })
    path(
      [
        -18,
        12,
        [-31, -14, -10, -34, 17, -22],
        [29, -16, 24, -1, 31, 3],
        [35, 7, 27, 8, 27, 9],
        [26, 31, 11, 32, -5, 25],
      ],
      skin,
      ink,
      2,
    )
    path(
      [
        -15,
        22,
        [-34, 13, -39, -16, -18, -28],
        [-2, -40, 18, -33, 25, -19],
        28,
        -24,
        [29, -15, 22, -12, 15, -13],
        [19, -7, 22, -6, 22, -6],
        [13, -5, 8, -10, 6, -12],
        [7, -3, -6, 2, -6, 11],
      ],
      dark,
      ink,
      1.8,
    )
    dust(-28, -28, 50, 44, 110, '#f2d69a52')
    line([-22, -16, [-10, -32, 7, -31, 16, -24]], '#55796a', 2)
    path([-31, -12, [-10, -21, 18, -21, 25, -18], 26, -12, [4, -16, -29, -5]], red, ink, 1.1)
    oval(-11, 9, 7, 8, skin, ink, 1.4)
    line([-14, 10, [-11, 4, -9, 10]], '#b06036', 1.2)
    disk(-10, 17, 2.9, gold, ink, 0.9)
    line([10, -3, [15, -5, 20, -2]], ink, 2)
    oval(17, 4, 2.6, 4.2, dark)
    disk(17.7, 2.7, 1, paper)
    oval(8, 12, 6, 3, '#dd734caa')
    line([15, 14, [18, 18, 24, 14]], ink, 1.6)
  })
}
export function drawSquat(g, { time = 0, level = 0, still = false } = {}) {
  const b = pictureBrushes(g),
    { turn, path, line, oval, wash, dust } = b
  const t = still ? 1.6 : time % 3.5
  const phase = (t * 2 * PI) / 3.5
  const depth = ease((t - 0.1) / 1.4) * ease((3.22 - t) / 1.25)
  const p = pose(depth)
  g.save()
  g.lineCap = g.lineJoin = 'round'
  g.setLineDash([])
  oval(237, 199, 185, 155, wash(128, 52, 300, 348, '#9ec8b691', '#f9e4b570', '#da923134'), null, 1, -0.31)
  dust(52, 36, 370, 330, 450)
  oval(236, 200, 193, 162, null, '#af78398e', 1, -0.29)
  oval(242, 201, 191, 161, null, '#41796577', 0.7, -0.42)
  oval(232, 355, 129, 10, '#21473e30')
  line([99, 359, 344, 359], '#9d814f', 1.4)
  for (let j = 0; j < 3; j++) {
    const u = depth * 78 + 11 * j
    line([102 - j * 10, 145 + u, [91 - j * 10, 167 + u, 93 - j * 10, 187 + u]], j === 1 ? jade : gold, 1.8)
  }
  for (let j = 0; j < 4; j++) {
    const x = 330 + j * 21,
      y = 87 + sin(j * 4) * 18 + cos(phase + j) * 6,
      r = 5 + sin(phase * 2 + j) * 2 + (still ? 0 : level * 3)
    line([x - r, y, x + r, y], gold, 1.6)
    line([x, y - r, x, y + r], gold, 1.6)
  }
  leg(b, p, true)
  arm(b, p, depth, true)
  leg(b, p, false)
  turn(p.hipX, p.hipY, p.lean, () => {
    path([-12, -78, -7, -113, 11, -113, 13, -77], skin)
    path(
      [
        -27,
        1,
        [-18, -27, -34, -57, -16, -87],
        [-13, -93, 1, -106, 16, -93],
        [38, -67, 22, -46, 24, -25],
        29,
        -6,
        [19, 8, -19, 8, -27, 1],
      ],
      wash(-24, 0, 23, 0, ink, jade, '#78b49b'),
      ink,
      2.1,
    )
    dust(-25, -92, 50, 98, 190)
    path([-25, -9, [0, -5, 26, -16], 29, -6, [14, 7, -27, 1]], red, ink)
    line([-23, -11, [1, -7, 24, -18]], gold, 2)
    line([-15, -33, [0, -23, 19, -31]], ink, 1.6)
    line([-10, -24, [1, -21, 9, -25]], gold, 1.6)
  })
  head(b, p, depth, phase)
  arm(b, p, depth, false)
  g.restore()
}
