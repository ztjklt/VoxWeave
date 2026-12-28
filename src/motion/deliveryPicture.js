import { pictureBrushes } from './vitalPicture.js'

const ink = '#173b33',
  dark = '#102d2b',
  jade = '#8eb89a',
  green = '#397560',
  gold = '#dfa957',
  red = '#bc4328',
  paper = '#fff2cf'
const { sin, cos, PI } = Math,
  tau = 2 * PI

function street(b, t) {
  const { g, oval, disk, line, path, turn, wash, dust } = b
  oval(239, 202, 194, 166, wash(204, 27, 250, 335, '#e2bc737a', '#94bfab77', '#f4d99065'), null, 1, -0.49)
  dust(44, 34, 390, 333, 440)
  oval(243, 203, 198, 165, null, '#a6754099', 1, -0.46)
  g.save()
  g.clip()
  disk(379, 122, 35, '#d45b32b0')
  for (let i = 0; i < 2; i++) {
    const shift = (((t * (i + 1)) / 6) % 1) * 236
    for (let j = 0; j < 3; j++)
      turn(j * 236 - shift, 143 + i * 38, 0, () => {
        path(
          [0, 44, [41, 13, 62, 55, 96, 13], [139, -32, 167, 8, 236, 44], 236, 173, 0, 173],
          i ? '#29594970' : '#6fa18e94',
          null,
        )
        line([68, 29, [109, -13, 125, -16, 157, 4]], paper, 1.4)
      })
  }
  for (let i = 0; i < 4; i++)
    turn(i * 174 - ((t / 2) % 1) * 174, 305, 0, () => {
      line([0, 0, -3, -84], ink, 3)
      for (let j = 0; j < 3; j++)
        path(
          [0, -115 + j * 20, -25 - j * 4, -68 + 20 * j, [0, -60 + 20 * j, 26 + j * 4, -68 + 20 * j]],
          green,
          paper,
          1.1,
        )
    })
  g.restore()
  oval(242, 348, 199, 17, '#80502c34')
  for (let i = 0; i < 11; i++) {
    const x = 39 + ((37 * i + (1 - (t % 1)) * tau * 65) % (tau * 65)),
      y = 351 + 6 * (i % 4)
    const fade = Math.max(0, Math.min(1, (x - 40) / 40, (447 - x) / 40))
    if (fade) line([x, y, x + (12 + 6 * sin(i)) * fade, y], i % 2 ? gold : green, 1.6 * fade)
  }
}
function wheel(b, x, t) {
  const { turn, disk, line } = b
  turn(x, 287, t * tau, () => {
    disk(0, 0, 60, '#fff0cbbb', dark, 10)
    disk(0, 0, 56, null, gold, 2.4)
    disk(0, 0, 52, null, ink, 1.2)
    for (let i = 0; i < 14; i++)
      turn(0, 0, (i * tau) / 14, () => {
        line([-3, 0, 0, -52], green, 1.3)
        if (!(i % 7)) line([-11, -44, 9, -44], red, 5)
      })
    disk(0, 0, 10, gold, ink, 2)
    disk(0, 0, 4, ink)
  })
  line([x - 62, 265, [x - 45, 208, x + 25, 225]], dark, 8)
  line([x - 62, 265, [x - 45, 208, x + 25, 225]], red, 4)
}
function pedal(b, a, near) {
  const { path, line } = b
  const x = 238 + 24 * cos(a),
    y = 276 + 24 * sin(a)
  line([238, 276, x, y], ink, 7)
  line([x - 12, y, x + 14, y], dark, 6)
  // Equal-length femur and shin, forward-facing knee.
  const dx = x - 217,
    dy = y - 9 - 202
  const k = Math.sqrt(53 ** 2 / (dx * dx + dy * dy) - 0.25)
  const kneeX = 217 + dx / 2 + dy * k,
    kneeY = 202 + dy / 2 - dx * k
  const leg = [217, 202, kneeX, kneeY, x, y - 9]
  line(leg, dark, 27)
  line(leg, near ? green : ink, 22)
  line([217, 199, kneeX, kneeY], near ? jade : green, 2)
  path(
    [
      x - 13,
      y - 17,
      x + 10,
      y - 17,
      [x + 12, y - 13, x + 23, y - 11],
      [x + 29, y - 3, x + 18, y - 3],
      x - 12,
      y - 3,
    ],
    paper,
    dark,
    2,
  )
  line([x - 9, y - 9, x + 4, y - 9], red, 3)
}
function courier(b, t, a, level) {
  const { turn, line, path, oval, disk, box, dust, wash } = b
  const bob = sin(a * 2) * 2.5
  turn(0, bob, 0, () => {
    const flap = sin(2 * tau * t) * (6 + 5 * level)
    path(
      [
        243,
        129,
        [203, 135, 157, 77 + flap, 91, 91 - flap],
        118,
        102 - flap,
        103,
        116 - flap,
        [176, 93 + flap, 186, 162, 235, 154],
      ],
      red,
      ink,
      2,
    )
    line([213, 142, [184, 129, 147, 98 + flap, 125, 104 - flap]], gold, 2)
    path(
      [221, 124, [190, 142, 189, 177, 181, 202], [209, 215, 252, 208], 279, 144],
      wash(195, 150, 256, 173, green, jade, gold),
      ink,
      3,
    )
    dust(180, 124, 87, 88, 160)
    line([192, 186, 249, 192], paper, 6)
    line([229, 155, 269, 186, 323, 166 - bob], ink, 26)
    line([229, 155, 269, 186, 323, 166 - bob], green, 21)
    line([230, 151, 269, 182, 312, 166 - bob], jade, 3)
    disk(321, 166 - bob, 12, gold, ink, 2.3)
    oval(250, 141, 40, 11, red, ink, 2, 0.13)
    turn(258, 93, 0.055 * sin(a), () => {
      oval(0, 4, 55, 48, wash(-24, -22, 21, 49, gold, '#efb164', paper), ink, 2.8)
      path(
        [-49, 14, [-36, 37, -9, 8, 13, 14], [25, 5, 44, 20, 54, 10], [51, 62, -35, 68, -49, 14]],
        paper,
        null,
      )
      oval(0, 4, 55, 48, null, ink, 2.5)
      for (let i = 0; i < 3; i++) line([-51, 1 + i * 8, -38, 4 + i * 7], '#8b492d', 3)
      const blink = Math.max(0.06, 1 - 1.1 * Math.pow(Math.max(0, cos(t * PI - 2.4)), 90))
      for (const x of [-5, 36]) {
        oval(x, 4, 5, 8 * blink, dark)
        if (blink > 0.6) disk(x + 1, 1, 1.8, paper)
      }
      oval(-17, 17, 9, 4, '#e87c55')
      path([11, 13, 24, 13, [19, 22, 11, 13]], dark)
      line([5, 20, [13, 28, 18, 18], [24, 27, 30, 20]], ink, 2.2)
      for (let i = 0; i < 2; i++) line([-33, 19 + 6 * i, -63, 18 + 11 * i], ink, 1.45)
      path(
        [-57, -7, [-67, -73, 27, -82, 50, -30], 69, -25, [72, -16, 51, -15], [-6, -23, -57, -7]],
        wash(-43, -44, 53, -26, green, jade, green),
        ink,
        3,
      )
      line([-55, -14, [-7, -31, 48, -24]], paper, 4)
      for (const [x, y] of [
        [-39, -38],
        [24, -46],
      ]) {
        path([x - 16, y + 12, x - 9, y - 18, [x - 7, y - 23, x + 14, y + 4]], gold, ink, 2)
        path([x - 10, y + 6, x - 7, y - 10, x + 6, y], red, null)
      }
      disk(4, -38, 10, gold, ink, 2)
      path([-1, -42, 10, -38, -1, -33], red, null)
    })
  })
  box(58, 111, 119, 96, 10, wash(57, 110, 131, 188, '#e58040', red, '#943223'), ink, 3)
  dust(57, 110, 119, 100, 165, '#ffdc9138')
  box(52, 108, 129, 20, 6, gold, ink, 2.6)
  line([60, 115, 174, 115], paper, 2)
  for (const x of [68, 155]) box(x, 123, 12, 21, 2, green, ink)
  path([85, 166, 148, 166, [143, 190, 117, 190], [91, 189, 85, 166]], paper, ink, 2)
  line([107, 190, 128, 190], ink, 5)
  line([94, 173, 139, 173], gold, 3)
  for (let i = 0; i < 3; i++) {
    const x = 102 + 15 * i,
      k = 5 * sin(a * 2 + i)
    line([x, 159, [x - k, 151, x + k, 149, x, 139]], paper, 2.5)
  }
}
export function drawDelivery(g, { time = 0, level = 0, still = false } = {}) {
  const t = still || !Number.isFinite(time) ? 0 : ((time % 6) + 6) % 6
  const a = (t * tau * 4) / 6
  const b = pictureBrushes(g),
    { line, disk } = b
  g.save()
  try {
    g.lineCap = g.lineJoin = 'round'
    g.setLineDash([])
    g.beginPath()
    g.rect(0, 0, 480, 400)
    g.clip()
    street(b, t)
    wheel(b, 128, t)
    wheel(b, 365, t)
    pedal(b, a + PI, false)
    for (const frame of [
      [128, 287, 216, 221, 238, 276, 128, 287],
      [238, 276, 324, 214, 216, 221],
      [365, 287, 324, 214, 316, 169, 340, 163],
      [216, 221, 210, 205],
      [61, 210, 183, 210, 128, 287, 74, 211],
    ]) {
      line(frame, dark, 11)
      line(frame, gold, 6)
    }
    line([190, 207, 235, 207], ink, 13)
    disk(238, 276, 30, red, ink, 3)
    disk(238, 276, 24, null, paper, 2)
    pedal(b, a, true)
    courier(b, t, a, still || !Number.isFinite(level) ? 0 : Math.max(0, Math.min(1, level)))
    for (let i = 0; i < 4; i++) {
      const y = 151 + 15 * i
      line([13 + 7 * sin(a + i), y, 47, y], i % 2 ? gold : green, 2)
    }
  } finally {
    g.restore()
  }
}
