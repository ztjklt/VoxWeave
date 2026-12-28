import { pictureBrushes } from './vitalPicture.js'

const { PI, sin, cos } = Math
const tau = 2 * PI,
  ink = '#122f2b',
  jade = '#357365',
  cream = '#fff1c9',
  gold = '#d7a148',
  red = '#bc4229'
function ground({ line, dust, oval, wash, turn, path }, t) {
  oval(247, 211, 174, 158, wash(227, 90, 267, 365, '#ecd59d87', '#b1ceb8ac', '#95ae8f3e'), null, 1, -0.62)
  dust(53, 45, 378, 328, 448)
  oval(245, 210, 184, 166, null, '#c39957b8', 0.95, -0.65)
  oval(244, 208, 186, 163, null, '#4a796957', 1.06, -0.47)
  for (let i = 0; i < 10; i++)
    line(
      [53 + i * 9, 347 + i * 2, [190, 341 + i * 2, 388, 346 + i * 2, 425 - i * 7, 351 + i * 2]],
      '#78462636',
      0.78,
    )
  oval(248, 346, 162, 15, '#5a37272a')
  for (const [i, [x, y]] of [
    [334, 74],
    [372, 96],
    [392, 182],
    [419, 156],
    [78, 228],
    [58, 266],
    [101, 47],
  ].entries()) {
    turn(
      x,
      y + 6 * sin(t + i),
      0,
      () =>
        path(
          [0, -1, [0.04, -0.08, 0.81, 0], [0.08, 0.08, 0, 1], [-0.12, 0.06, -0.81, 0], [-0.08, -0.11, 0, -1]],
          i % 2 ? red : gold,
          null,
        ),
      7 + 5 * sin(2 * t + i),
    )
  }
}
function cabinet({ turn, line, path, oval, disk, box, dust, wash }, t) {
  const brass = (y, h) => wash(0, y, 0, y + h, '#f2ca80', '#f8df9e', gold, '#9a542c')
  const lacquer = wash(121, 217, 333, 344, '#813827', '#ca6b37', '#7b3021', '#9e4028', '#663522')
  for (const x of [138, 339]) {
    oval(x, 338, 18, 14, '#713824', ink, 2)
    oval(x, 345, 14, 5, gold, ink)
  }
  box(95, 313, 281, 25, 7, brass(313, 25), ink, 2.1)
  box(90, 318, 291, 13, 5, lacquer, ink, 2.4)
  line([96, 323, 370, 323], '#ebaa65', 1)
  box(107, 236, 258, 81, 6, lacquer, ink, 2.25)
  dust(103, 235, 264, 84, 258)
  box(139, 252, 193, 56, 6, wash(150, 239, 342, 309, ink, jade, ink), ink, 2)
  box(144, 257, 182, 46, 4, null, gold, 1)
  for (let j = 0; j < 8; j++) {
    const x = 161 + j * 21
    line([x, 264, x, 296], ink, 6)
    line([x + 3, 264, x + 3, 296], '#ecc06d7a', 0.83)
  }
  for (const x of [117, 341]) {
    box(x, 245, 15, 66, 6, wash(x, 0, x + 15, 0, '#8f5329', cream, gold, '#914029'))
    for (const y of [251, 299]) box(x - 3, y, 21, 8, 3, brass(y, 8))
  }
  disk(235, 280, 25, brass(255, 50), ink, 2)
  disk(235, 280, 21, ink, gold, 1.3)
  for (let j = 0; j < 8; j++)
    turn(235, 280, (j * PI) / 4, () => path([0, -4, [-7, -13, 0, -19], [7, -13, 0, -4]], gold, null))
  disk(235, 280, 5, red, cream, 0.91)
  box(90, 229, 291, 14, 5, brass(229, 14), ink, 2.2)
  path(
    [90, 232, [92, 221, 118, 192, 129, 191], 340, 191, [357, 194, 378, 222, 381, 232]],
    wash(0, 191, 0, 234, '#713428', '#c4703c', '#994828'),
    ink,
    2,
  )
  line([99, 235, 369, 235], cream, 1.24)
  for (let i = 0; i < 7; i++) {
    const y = 224 + i * 1.02
    line([111, y, [164, y - 1.9, 222, y - 0.4, 284, y + 0.25]], '#410e0d6b', 0.56)
    line([325, y, [345, y - 0.69, 362, y + 0.1]], '#340d075c', 0.48)
  }
  for (let i = 0; i < 5; i++) {
    const y = 324 + i * 1.1
    line([96, y, [190, y - 3 + cos(i), 250, y + 1, 329, y + 0.35]], '#33171355', 0.63)
  }
  // The winding handle makes a foreshortened orbit in the side plane.
  oval(365, 276, 10, 15, gold, ink, 2)
  const a = t + 0.38
  const x = 399 + 11 * cos(a),
    y = 277 + 35 * sin(a)
  line([365, 277, 394, 277, x, y, x + 25, y], ink, 10)
  line([365, 277, 394, 277, x, y, x + 25, y], gold, 5)
  box(x + 8, y - 8, 34, 16, 8, wash(0, y - 8, 0, y + 8, ink, jade, ink), ink, 1.8)
  line([x + 14, y - 4, x + 32, y - 4], cream, 0.92)
}
function horn(b, t, level) {
  const { line, path, turn, wash, dust, box, disk } = b
  const metal = wash(262, 78, 304, 215, '#ffc876', '#df9040', '#8c3b20', '#facc71', '#a95326')
  path(
    [
      158,
      40,
      [227, 10, 276, 30, 314, 66],
      [353, 99, 360, 145, 353, 169],
      [351, 183, 342, 187, 339, 193],
      340,
      204,
      317,
      204,
      317,
      184,
      [319, 166, 340, 164, 328, 134],
      [302, 119, 267, 206, 157, 205],
    ],
    metal,
    ink,
    2.4,
  )
  dust(164, 21, 205, 188, 433)
  line([241, 49, [316, 57, 329, 93, 343, 128]], cream, 3)
  line([232, 66, [311, 75, 316, 88, 337, 123]], '#793924', 1.65)
  line([242, 160, [277, 158, 316, 110, 334, 131]], gold, 2)
  for (let j = 0; j < 13; j++)
    line([316 + j * 2, 114 + (j - 6) * 0.4, 322 + j * 2, 109 + (j - 5) * 0.7], '#5c351492', 0.81)
  for (let j = 0; j < 3; j++)
    box(312, 182 + j * 7, 33, 7, 3, wash(312, 188, 345, 188, gold, cream, '#89412b'))
  // Hand-spun flutes converge on an off-centre throat. The rim responds
  // gently to the live audio energy but is present even in a silent room.
  turn(
    191,
    118,
    0.42,
    () => {
      const n = 12,
        throat = 32
      const sector = (i, k = 1) => [k * 83 * cos((tau * i) / n), k * 98 * sin((tau * i) / n)]
      const colors = [
        '#ae5b26',
        '#c17332',
        '#e29a44',
        '#efc466',
        '#e6ad53',
        '#c67b31',
        '#965026',
        '#ba6529',
        '#ca7c32',
        '#ce833a',
        '#be6a2b',
        '#a35726',
      ]
      for (let j = 0; j < n; j++) {
        const [a, y] = sector(j),
          [x, v] = sector(j + 1)
        const edge = sector(j + 0.5, 1.16)
        const ridge = (i) => {
          const [u, w] = sector(i, 0.44)
          return [u + 11, w * 1.11]
        }
        path(
          [throat, 0, [...ridge(j), a, y], [...edge, x, v], [...ridge(j + 1), throat, 0]],
          wash(throat, 0, (x + a) * 0.5, (y + v) * 0.5, '#342622', '#703126', colors[j], '#ffdc84'),
          '#71341e',
          1.35,
        )
        line([throat, 0, [...ridge(j), a, y]], '#efac57', 1.12)
        line([a, y, [...edge, x, v]], ink, 5)
        line([a, y, [...edge, x, v]], '#f4be68', 2.7)
        for (let k = 1; k <= 4; k++) {
          const [p, q] = sector(j + k / 5, 0.78)
          line([throat, 0, [p * 0.7 + 13, q * 0.53, p, q]], '#6e311944', 0.76)
        }
      }
      for (let j = 0; j < n; j++) {
        const [a, y] = sector(j),
          [x, v] = sector(j + 1)
        const edge = sector(j + 0.5, 1.16)
        for (let i = 0; i < 9; i++) {
          const u = (i + 0.5) / 9
          const m = 1 - u
          const X = m * m * a + 2 * u * m * edge[0] + u * u * x,
            Y = m * m * y + 2 * u * m * edge[1] + u * u * v
          line([X * 0.94, Y * 0.94, X * 0.9 - 2 * cos(i), Y * 0.9 - 3 * sin(i)], '#6d371e78', 0.72)
        }
      }
      disk(29, 0, 13, '#481f1a', null)
      disk(31, 1, 8, '#251f1c')
      for (let i = 0; i < 81; i++) {
        const [x, y, r] = [75 * sin(i * 8), 80 * cos(i * 81), 0.57 + 0.55 * cos(i)]
        disk(x, y, r, '#ffdfa284')
      }
    },
    0.985 + 0.018 * level + 0.007 * cos(6 * t),
  )
}
function record(b, t) {
  const { g, line, path, wash, disk, oval, box, turn } = b
  oval(215, 215, 104, 20, '#271e1b', ink, 2)
  oval(215, 212, 104, 21, wash(129, 194, 234, 232, jade, ink, '#081e21'), ink)
  turn(215, 212, 0, () => {
    g.scale(1, 0.195)
    for (let r = 46; r <= 98; r += 6) disk(0, 0, r, null, '#96ac9280', 1.13)
    for (let i = 0; i < 3; i++)
      turn(0, 0, 6 * t + (tau * i) / 3, () => path([0, 0, 85, -50, [99, -30, 100, -19]], '#fffdde3a', null))
    disk(0, 0, 39, red, gold, 3)
    disk(0, 0, 31, null, cream, 2)
    disk(21 * cos(6 * t), 21 * sin(6 * t), 5, cream)
  })
  oval(215, 210, 6, 4, gold, ink)
  box(211, 199, 8, 12, 3, gold, ink)
  const x = 277 + 16 * cos(t),
    y = 218 + 1.2 * sin(6 * t)
  const arm = [330, 198, 330, 168, [335, 145, x + 5, 150, x, 195], x, y - 11]
  line(arm, ink, 14)
  line(arm, gold, 9)
  line(arm, cream, 1.6)
  line([x, y - 9, x - 5, y], ink, 2.5)
  disk(x, y - 15, 12, ink, gold, 2.4)
  disk(x, y - 15, 7, jade, cream)
  disk(x, y - 15, 3, gold)
}
function melody(b, t, level) {
  const { g, turn, line, oval, path } = b
  for (let i = 0; i < 3; i++) {
    const p = ((t * 3) / tau + i / 3) % 1
    const x = 145 - p * 112
    g.save()
    g.globalAlpha *= Math.pow(sin(p * PI), 0.66) * (0.67 + level * 0.27)
    line([x + 12, 89 - p * 33, [x - 7 - 20 * p, 110, x - 13 - 18 * p, 139, x + 4, 157 + p * 9]], '#ecad50', 3)
    g.restore()
  }
  for (let j = 0; j < 3; j++) {
    const p = ((t * 2) / tau + j / 3 + 0.17) % 1
    g.save()
    g.globalAlpha *= Math.min(1, p * 9, (1 - p) * 6)
    turn(
      202 - 169 * p,
      129 - p * 69 + 18 * sin(p * tau),
      0.25 + 0.25 * sin(3 * t + p * tau),
      () => {
        const fill = j === 1 ? red : ink
        oval(-8, 2, 10, 7, fill, cream, 1, -0.4)
        path([-2, 1, -2, -36, [14, -29, 15, -20, 9, -14], [13, -24, 4, -22, 2, -25], 2, 0], fill, cream, 0.82)
      },
      0.78 + 0.26 * sin(p * PI) + 0.13 * level,
    )
    g.restore()
  }
}
export function drawSoundPicture(g, { time = 0, level = 0, still = false } = {}) {
  const t = still || !Number.isFinite(time) ? 0 : ((((time % 6) + 6) % 6) * tau) / 6
  const energy = still || !Number.isFinite(level) ? 0 : Math.min(1, Math.max(0, level))
  g.save()
  try {
    g.beginPath()
    g.rect(0, 0, 480, 400)
    g.clip()
    g.lineJoin = g.lineCap = 'round'
    g.setLineDash([])
    const b = pictureBrushes(g)
    ground(b, t)
    cabinet(b, t)
    horn(b, t, energy)
    record(b, t)
    melody(b, t, energy)
  } finally {
    g.restore()
  }
}
