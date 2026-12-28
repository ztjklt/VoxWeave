import { pictureBrushes } from './vitalPicture.js'
const ink = '#143832',
  deep = '#092a28',
  jade = '#388676',
  green = '#89b791',
  gold = '#dfb65f',
  red = '#c8482b',
  paper = '#fff3ce'
const { sin, cos, PI } = Math
function ramp(t, a, b) {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return u * u * (3 - 2 * u)
}
function paint(g, { time = 0, still = false, level = 0 } = {}, scene) {
  g.save()
  g.lineCap = g.lineJoin = 'round'
  g.setLineDash([])
  const b = pictureBrushes(g),
    { oval, wash, dust, line } = b
  const t = still ? 4.25 : time % 6,
    phase = (t * PI) / 3
  oval(237, 199, 185, 155, wash(128, 52, 300, 348, '#9ec8b691', '#f9e4b570', '#da923134'), null, 1, -0.31)
  dust(52, 36, 370, 330, 450)
  oval(236, 200, 193, 162, null, '#af78398e', 1, -0.29)
  oval(242, 201, 191, 161, null, '#41796577', 0.7, -0.42)
  oval(242, 336, 175, 13, '#183a3023')
  for (let i = 0; i < 6; i++) {
    const a = (i * PI) / 3 + 0.3,
      x = 240 + cos(a) * 203,
      y = 197 + sin(a) * 158 + sin(phase + i) * 4,
      s = (1 + 0.4 * sin(2 * phase + i)) * (5 + (still ? 0 : Math.min(1, level) * 3))
    line([x - s, y, x + s, y], '#b48642', 1.7)
    line([x, y - s, x, y + s], '#b48642', 1.7)
  }
  scene(b, t, phase)
  g.restore()
}
function brass({ wash }, x, w) {
  return wash(x, 0, x + w, 0, '#896032', gold, '#fff2ae', '#ce9341', '#946131')
}
export function drawScroll(g, options) {
  paint(g, options, scroll)
}
function scroll(b, t, p) {
  const { g, box, wash, dust, turn, disk, line, path, oval } = b
  const half = 66 + 107 * ramp(t, 0, 1.35) * ramp(t, 6, 5.1)
  const progress = ramp(t, 0.95, 2.75),
    fade = ramp(t, 5.2, 4.65)
  turn(237, 209, -0.095, () => {
    box(-half, -106, half * 2, 212, 1, wash(0, -110, 0, 110, jade, ink, jade), deep, 2)
    box(
      -half,
      -91,
      half * 2,
      182,
      0,
      wash(-half, 0, half, 0, '#c39854', paper, '#fff9e5', paper, '#c39854'),
      gold,
    )
    dust(-half, -90, half * 2, 180, 430)
    for (const side of [-1, 1]) {
      line([-half, side * 86, half, side * 86], '#b98345', 0.75)
      for (let x = -155; x <= 155; x += 13)
        if (Math.abs(x) < half - 5)
          line([x - 5, 99 * side, x, 94 * side, x + 5, 99 * side, x, 104 * side, x - 5, 99 * side], gold, 0.9)
    }
    g.save()
    box(-half, -85, 2 * half, 170, 0, null, null)
    g.clip()
    g.globalAlpha *= fade
    // The nib follows the same curve as both edges of the ink ribbon.
    const wave = (u) => 4 - 26 * sin(5 * u) - 18 * u + 8 * sin(9 * u)
    const x = (u) => -115 + 206 * u
    const width = (u) =>
      1 + 16 * (1 - u) ** 0.55 * (0.26 + 0.74 * ramp(u, 0, 0.07)) * (1 + 0.42 * sin(10 * u))
    if (progress > 0) {
      const top = [],
        bottom = []
      for (let i = 0; i <= 88; i++) {
        const u = (i * progress) / 88
        top.push(x(u), wave(u) - width(u) + sin(u * 371))
        bottom.unshift(x(u), wave(u) + width(u) + sin(u * 187))
      }
      path([...top, ...bottom], wash(-115, 0, 91, 0, ink, deep, '#366e5c', ink), null)
      dust(-114, -45, 210, 76, 315, '#fff5ce64')
      for (let k = 0; k < 4; k++) {
        const pts = []
        for (let i = 0; i <= 60; i++) {
          const u = (i * progress) / 60
          pts.push(x(u), wave(u) + (0.72 + 0.16 * k) * width(u) + sin(u * 143 + k))
        }
        line(pts, k % 2 ? '#163d35c1' : '#fbf4db95', 0.85)
      }
      for (let i = 0; i < 10; i++) disk(-119 + ((i * 11) % 36), -18 + 18 * sin(i * 5), 0.7 + (i % 3), ink)
    }
    if (t >= 3.33)
      turn(105, 45, 0.06, () => {
        box(-20, -20, 40, 40, 4, red, red)
        dust(-20, -20, 40, 40, 60, paper)
        box(-17, -17, 34, 34, 3, null, paper, 1)
        for (let i = 0; i < 6; i++) turn(0, 0, (i * PI) / 3, () => oval(0, -8, 3, 5, null, paper, 1.45))
      })
    g.restore()
    for (const s of [-1, 1])
      turn(s * half, 0, 0, () => {
        box(-7, -131, 14, 262, 4, brass(b, -7, 14))
        box(-15, -111, 30, 222, 3, wash(-15, 0, 15, 0, deep, jade, green, jade, deep))
        dust(-15, -111, 30, 222)
        for (const d of [-1, 1]) {
          box(-16, d * 105 - 5, 32, 10, 2, brass(b, -16, 32))
          line([-14, d * 94, 14, d * 94], gold, 2)
          oval(0, d * 114, 11, 3, ink, gold)
        }
      })
    // Lift the brush before dropping the stone seal.
    const lift = 1 - ramp(t, 0.5, 0.95) + ramp(t, 2.74, 3.12)
    const travel = ramp(t, 4.55, 5.88)
    const nib = x(progress) + lift * (112 * (1 - progress) - 51 * progress - 43 * travel)
    turn(
      nib,
      wave(progress) - lift * (23 + progress * (1 - travel) * 13 + 10 * travel),
      0.59 + 0.12 * cos(p * 2),
      () => {
        box(-7, -167, 14, 130, 5, brass(b, -7, 14))
        box(-8, -57, 16, 21, 2, ink)
        line([-7, -52, 7, -52], gold, 2)
        box(-8, -163, 16, 25, 3, red)
        for (const y of [-158, -142, -136, -60, -41]) line([-7, y, 7, y], gold, 1.7)
        path(
          [7, -37, [19, -16, 5, -4, 0, 0], [-1, -15, -19, -16, -7, -37]],
          wash(0, -37, 0, 0, paper, '#aa8960', deep, ink),
        )
        line([-4, -35, [-8, -23, 1, -18, 0, -6]], deep, 1)
      },
    )
    if (t > 2.91 && t < 4.6) {
      const up = 1 - ramp(t, 2.97, 3.34) + ramp(t, 3.56, 4.22)
      g.save()
      g.globalAlpha *= 1 - up
      turn(105, 63 - 96 * up, 0.055, () => {
        box(-22, -63, 44, 63, 4, wash(-20, 0, 22, 0, '#8d2619', '#ee8851', red, '#84281a'))
        box(-24, -10, 48, 10, 2, brass(b, -24, 48))
        oval(0, -63, 22, 6, red)
        disk(0, -75, 14, red)
        disk(-4, -79, 4, '#ffc682')
      })
      g.restore()
    }
  })
}

export function drawWeights(g, options) {
  paint(g, options, weights)
}
function weights(b, t, p) {
  const { g, box, wash, dust, turn, disk, line, path, oval } = b
  // A slow eccentric descent and a faster drive up, twice per cycle.
  const cycle = t % 3,
    lift = ramp(cycle, 0, 1.05) * ramp(cycle, 2.93, 1.49)
  const bounce = sin(2 * p)
  oval(230, 310, 173 - 34 * lift, 13 - 6 * lift, '#163c3626')
  for (const x of [74, 115, 295, 355]) {
    const y = 210 + sin(x) * 14 - 83 * lift
    line([x, y, x - 7, y + 48], '#b68140aa', 2)
    line([x + 9, y, x + 5, y + 28], jade, 1.5)
  }
  turn(230, 219 - lift * 96, -0.16 - 0.08 * bounce, () => {
    // Knurled steel grip with independently turning, stacked weight plates.
    box(-174, -12, 348, 24, 3, wash(0, -12, 0, 12, ink, '#a7bcad', paper, '#758c7f', ink), ink, 2.4)
    for (let i = -73; i < 73; i += 6) {
      line([i, -9, i + 7, 8], '#24463d90')
      line([i + 7, -9, i, 8], '#24463d90')
    }
    for (const s of [-1, 1]) {
      g.save()
      g.scale(s, 1)
      box(74, -17, 33, 34, 5, brass(b, 74, 33))
      for (const [i, x, r] of [
        [0, 103, 69],
        [1, 126, 68],
        [2, 150, 54],
      ]) {
        const side = i === 2 ? '#9c381d' : deep,
          face = i === 2 ? red : i === 1 ? '#265f55' : jade
        oval(x - 11, 0, r * 0.49, r, wash(0, -r, 0, r, green, face, side, deep), deep, 2.25)
        oval(x + 1, 0, r * 0.49, r, wash(x - 6, -r, x + 11, r, green, face, side), deep, 2.2)
        dust(x - r * 0.5, -r, r, 2 * r, 180)
        oval(x + 1, 0, r * 0.43, r - 6, null, i === 2 ? gold : green, 1.5)
        oval(x + 1, 0, r * 0.34, r - 13, side, deep)
        turn(x + 1, 0, 0, () => {
          g.scale(0.49, 1)
          for (let j = 0; j < 5; j++) {
            turn(0, 0, (j * 2 * PI) / 5 + lift * 1.35 + 0.22 * bounce, () => {
              oval(0, -r + 20, 11, 4, deep, '#d3bd859e')
            })
          }
        })
      }
      oval(161, 0, 11, 23, gold, ink, 2)
      box(160, -13, 30, 26, 4, wash(0, -13, 0, 13, ink, paper, '#7d9688', ink))
      oval(190, 0, 8, 13, ink, deep)
      oval(191, 0, 4, 8, brass(b, 185, 9))
      g.restore()
    }
  })
  // Loose plates remain on the floor as a fixed depth cue for the lift.
  for (let i = 0; i < 2; i++) {
    const y = 316 - i * 18
    oval(151, y + 15, 78, 18, ink, ink)
    box(73, y, 156, 15, 2, wash(73, 0, 229, 0, deep, jade, ink, deep))
    oval(151, y, 78, 18, jade, ink, 2)
    oval(151, y, 69, 14, null, green, 1.6)
    oval(151, y, 20, 7, deep, gold, 2)
  }
  turn(344, 348, 0.068, () => {
    oval(0, -3, 31, 8, '#27483a57')
    path(
      [-27, -4, -34, -98, 34, -98, 27, -4, [1, 6, -27, -4]],
      wash(-31, 0, 34, 0, '#bb7135', '#fae2a4', paper, '#d8994d'),
      ink,
      2,
    )
    dust(-31, -98, 62, 97)
    const slosh = 5 * sin(4 * p)
    path(
      [-27, -56 + slosh, [-13, -63 - slosh, 13, -48 + slosh, 27, -57 - slosh], 23, -8, [0, -1, -23, -8]],
      '#4b9885b7',
      null,
    )
    for (let i = 0; i < 4; i++) line([-25, -40 - 12 * i, -16, -40 - 12 * i], ink, 1.35)
    path([-4, -36, 11, -61, 7, -43, 17, -43, 0, -15, 4, -36], gold, ink, 1.4)
    path([-34, -100, -25, -117, 22, -117, 34, -100], ink)
    box(-37, -106, 74, 14, 5, wash(-34, 0, 34, 0, ink, jade, deep))
    box(-21, -126, 25, 11, 3, red)
    line([8, -117, [50, -161, 38, -100]], red, 6)
    line([-15, -83, -11, -12], '#ffffff92', 3)
  })
}

export function drawCabinet(g, options) {
  paint(g, options, cabinet)
}
function cabinet(b, t, p) {
  const { g, turn, box, path, oval, disk, line, dust, wash } = b
  const open = ramp(t, 0.1, 1.3) * ramp(t, 5.95, 4.65)
  turn(78, 68, 0, () => {
    for (const x of [9, 234, 265]) box(x, 233, 21, 26, 3, ink)
    path([256, 0, 294, 19, 294, 247, 256, 240], wash(256, 0, 294, 0, ink, deep))
    box(0, 0, 257, 242, 3, wash(0, 0, 250, 242, jade, deep, ink), deep, 3)
    box(-8, -10, 274, 16, 4, wash(0, -10, 0, 6, green, jade, ink))
    path([266, -10, 302, 9, 302, 24, 266, 6], deep)
    line([-6, 1, 262, 1], gold, 2)
    box(-5, 229, 268, 15, 4, jade)
    line([-1, 234, 258, 234], gold, 2)
    function drawer(x, y) {
      box(x, y, 58, 40, 2, wash(x, y, x + 10, y + 40, '#7dad8a', jade, '#235850'), deep, 2)
      dust(x, y, 58, 40, 63)
      box(x + 4, y + 4, 50, 32, 1, null, '#b6c992', 0.9)
      box(x + 17, y + 5, 24, 9, 1, paper, '#a77331', 1.3)
      disk(x + 29, y + 21, 5, brass(b, x + 24, 10), deep, 1)
      oval(x + 29, y + 26, 7, 6, null, deep, 3.5)
      oval(x + 29, y + 25, 7, 6, null, gold, 2.1)
    }
    for (let i = 0; i < 20; i++) {
      if (i === 5) continue
      drawer(8 + 61 * (i % 4), 11 + 43 * Math.floor(i / 4))
    }
    box(69, 54, 58, 40, 2, deep)
    const dx = -41 * open,
      dy = 49 * open
    if (open > 0) {
      // The front lip occludes the herbs until the drawer is pulled out.
      path(
        [69, 54, 127, 54, 127 + dx, 54 + dy, 69 + dx, 54 + dy],
        wash(0, 54, 0, 106, deep, '#88552d'),
        gold,
        2,
      )
      g.save()
      g.clip()
      for (let i = 0; i < 14; i++) {
        const x = 71 + dx * 0.72 + ((i * 21) % 50),
          y = 54 + dy + ((i * 17) % 29) - 24
        oval(x, y, 9, 5, i % 3 ? gold : paper, '#9d5028', 1, i)
        oval(x, y, 5, 2, null, '#b67b3c', 0.8, i)
      }
      g.restore()
      path([127, 54, 127 + dx, 54 + dy, 127 + dx, 94 + dy, 127, 94], wash(126, 0, 84, 0, deep, jade, ink))
    }
    drawer(69 + dx, 54 + dy)
  })
  // A leafy branch growing from behind the amber bottle.
  function branch(x, y, angle, s) {
    turn(
      x,
      y,
      angle,
      () => {
        line([0, 0, [4, -59, -8, -133]], ink, 3)
        for (let i = 0; i < 6; i++) {
          const side = i % 2 ? 1 : -1
          turn(
            -0.18 * i * i,
            -27 - i * 19,
            side * (1.04 - 0.07 * i) + 0.09 * sin(p * 2 + i),
            () => {
              path(
                [0, 0, [-26, -19, -7, -44, 0, -57], [10, -39, 25, -19, 0, 0]],
                wash(-15, 0, 14, 0, ink, jade, green),
                ink,
              )
              line([0, 0, [0, -20, 0, -48]], gold, 1)
              for (let j = 0; j < 3; j++) line([-6, -23 - 6 * j, 0, -15 - 6 * j, 7, -24 - 6 * j], green, 0.8)
            },
            1 - 0.05 * i,
          )
        }
      },
      s,
    )
  }
  branch(351, 302, 0.53 + 0.06 * sin(p), 1.12)
  branch(228, 338, -1.2 + 0.065 * cos(p), 0.84)
  turn(317, 350, -0.03, () => {
    oval(0, -4, 60, 10, '#153d3535')
    path(
      [
        -46,
        -11,
        -46,
        -101,
        [-46, -116, -30, -115, -30, -128],
        30,
        -128,
        [30, -115, 46, -116, 46, -101],
        46,
        -11,
        [46, 3, -46, 3, -46, -11],
      ],
      wash(-46, 0, 46, 0, '#542e21', '#ad4821', '#de8138', '#9b4020', '#542e21'),
      deep,
      2.4,
    )
    dust(-46, -120, 92, 117)
    box(-36, -151, 72, 29, 5, brass(b, -36, 72))
    for (let i = -31; i <= 31; i += 5) line([i, -146, i, -127], '#755128', 1.4)
    box(-47, -97, 94, 76, 3, wash(-46, 0, 46, 0, '#d7b675', paper, '#fff9de', '#dcbd82'))
    for (const y of [-90, -29]) line([-44, y, 44, y], jade, 3)
    disk(0, -59, 24, jade, gold, 2)
    turn(-1, -59, 0.67, () => {
      box(-8, -17, 16, 34, 8, paper)
      path([-8, 0, 8, 0, 8, 9, [8, 19, -8, 19, -8, 9]], red)
    })
    line([-34, -110, -36, -103], '#ffe5a0', 3)
  })
  for (let i = 0; i < 2; i++) {
    const hop = i === 0 ? 0 : 11 * open * (1 + sin(3 * p))
    oval(217 + 42 * i, 352, 25, 6, '#14383230')
    turn(211 + 42 * i, 342 - hop, i ? 0.3 + 0.02 * hop : -0.42, () => {
      box(-22, -10, 44, 20, 10, paper)
      path([0, -10, 12, -10, [26, -10, 26, 10, 12, 10], 0, 10], i ? jade : red)
      line([5, -5, 15, -5], '#fffcde91', 2)
    })
  }
}
