import { pictureBrushes } from './vitalPicture.js'

const { sin, cos, PI } = Math
const ink = '#153b35',
  red = '#c24c2a',
  gold = '#e2a243',
  cream = '#fff6db'
function ring(b, x, y, t, width, level) {
  const { g, oval } = b
  for (let j = 0; j < 2; j++) {
    const u = (t * 0.43 + j * 0.5) % 1,
      r = width * (0.2 + u) * (0.95 + level * 0.14)
    g.save()
    g.globalAlpha *= sin(u * PI) ** 0.7
    oval(x, y, r, r * 0.155, null, '#327a716b', 1.15)
    oval(x - 3, y + 1, r + 6, r * 0.155 + 1, null, '#fffaf2b1', 1.8)
    g.restore()
  }
}

function leaf(b, x, y, r, t, angle) {
  const { g, turn, path, line, wash, dust, disk } = b
  turn(x, y, angle + 0.033 * sin(t), () => {
    g.scale(r, r * 0.39)
    const points = [-8, -2]
    for (let i = 0; i <= 55; i++) {
      const a = 0.32 + (i * (2 * PI - 0.52)) / 55,
        d = 0.96 + 0.05 * cos(a * 8 + t * 0.75) + 0.018 * sin(i * 3)
      points.push(d * cos(a) * 55, d * sin(a) * 55)
    }
    path(points, wash(-43, -33, 27, 34, '#97b497', '#488677', '#1f594c'), ink, 1)
    dust(-55, -55, 110, 110, 144, '#f1f6ca4f')
    for (let i = 0; i < 11; i++) {
      const a = 0.53 + i * 0.53
      line([-8, -2, [17 * cos(a - 0.24), 15 * sin(a - 0.24), 47 * cos(a), 47 * sin(a)]], '#e7d182ad', 1.25)
    }
    disk(-8, -2, 3, gold)
    const drop = 17 + sin(t) * 3
    b.oval(drop, 22, 5, 9, '#d5eff099', cream, 1.3)
    disk(drop - 1, 18, 1.9, cream)
    disk(drop + 9, 13, 2, cream)
  })
}
function flower({ turn, path, wash, line, disk }, x, y, t) {
  turn(x, y, 0.06 * sin(t), () => {
    for (const i of [0, -1, 1, -2, 2, -3, 3]) {
      turn(0, -2, 0.45 * i + 0.03 * i * sin(t), () => {
        const h = 48 - Math.abs(i) * 5
        path(
          [0, 0, [-22, -13, -7, -h + 10, 1, -h], [4, -h + 12, 24, -8, 0, 0]],
          wash(0, 0, 0, -h, cream, '#f4ceaf', '#c95133'),
          '#ae593e',
          1,
        )
        line([0, -3, [-3, -16, 0, -h + 5]], '#c8684f82', 1)
      })
    }
    for (let i = -3; i <= 3; i++) disk(i * 3, -8 + 0.4 * i * i, 2.3, gold, '#bf652a', 0.7)
  })
}
function fish(b, t, phase, y, scale, color, reverse, level) {
  const { g, turn, path, line, oval, disk, wash, dust } = b
  const u = (t / 13 + phase) % 1
  const x = 42 + 716 * u
  const swim = t * 4.7 + phase * 8
  const flex = (8 + level * 3) * sin(swim)
  g.save()
  if (reverse) {
    g.translate(800, 0)
    g.scale(-1, 1)
  }
  g.globalAlpha *= Math.min(1, u * 7, (1 - u) * 7)
  const pos = y + 5 * sin(2 * PI * u * 2) + 2 * sin(swim * 0.5)
  ring(b, x + 24 * scale, pos, t + phase, 42 * scale, level)
  turn(
    x,
    pos,
    0.083 * cos(u * PI * 4) + 0.034 * sin(swim),
    () => {
      oval(-8, 8, 47, 13, '#1a5c4f2b')
      for (const s of [-1, 1])
        turn(9, s * 9, 0.14 * s * cos(swim), () => {
          g.scale(1, s)
          path([0, 0, [-7, 1, -17, 5, -19, 17], [-8, 17, 4, 10, 0, 0]], '#f9d797bf', '#b0653c', 1)
          for (let j = 0; j < 3; j++) line([0, 1, -15 + j * 4, 15 - j * 0.7], '#c2563299', 0.8)
        })
      turn(-40, flex, -0.32 * sin(swim - 0.5), () => {
        for (const s of [-1, 1]) {
          g.save()
          g.scale(1, s)
          path(
            [2, -2, [-9, 0, -18, -1, -31, 12], [-15, 10, -6, 13, 2, 3]],
            wash(-27, 0, 2, 1, color, cream, '#f1bd71'),
            color,
            0.9,
          )
          line([0, 1, [-8, 3, -18, 5, -25, 10]], color, 0.8)
          g.restore()
        }
      })
      path(
        [
          -43,
          flex - 3,
          [-24, flex - 4, -13, -20, 14, -15],
          [31, -13, 37, -5, 38, 0],
          [36, 13, 13, 19, -2, 13],
          [-20, 9, -24, flex + 6, -43, flex + 3],
        ],
        wash(0, -15, 0, 15, '#e1ae79', cream, '#f5d7a9'),
        '#8e633c',
        1.1,
      )
      g.save()
      g.clip()

      oval(21, -5, 11, 15, color)
      dust(10, -20, 22, 30, 42, cream)
      oval(15, 3, 7, 9, color)
      oval(-11, 5, 12, 10, color)
      oval(-29, flex - 3, 7, 6, color)
      oval(-1, -8, 5, 4, ink)
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++) {
          const x = -17 + i * 7 + 3 * (j % 2),
            y = -9 + j * 5
          line([x, y, [x - 5, y + 3, x, y + 5]], '#965c377c', 0.82)
        }
      line([-32, flex, [-15, -2, -5, -4, 15, -2]], '#fff9dca6', 2)
      g.restore()
      for (const s of [-1, 1]) {
        disk(28, 8 * s, 2.75, ink, cream, 0.7)
        disk(28.6, 7.65 * s, 0.82, cream)
        line([36, s * 3, [43, s * 2, 45, s * 6]], '#a2693d', 0.85)
      }
    },
    scale,
  )
  g.restore()
}

export function pondVerse(g, t = 0, age = 1, level = 0, mirror = false) {
  if (age <= 0) return
  g.save()
  g.setLineDash([])
  g.lineCap = g.lineJoin = 'round'
  if (mirror) {
    g.translate(800, 0)
    g.scale(-1, 1)
  }
  g.globalAlpha *= Math.min(1, age / 0.76)
  const b = pictureBrushes(g),
    { turn, oval, line, disk } = b
  // One dragonfly above the words, with a separate beat for each wing pair.
  turn(573 + 98 * sin(0.78 * t), 61 + 8 * cos(t * 2.1), -0.3 + 0.16 * sin(t), () => {
    for (const side of [-1, 1])
      for (let i = 0; i < 2; i++) {
        const span = 12 + 5 * sin(t * 17 + 0.4 * i)
        oval(i * 7, side * span * 0.55, 3, span, '#accdbd83', '#375b50', 0.88, side * (0.39 - 0.67 * i))
      }
    line([-23, 0, 11, 0], red, 3)
    for (let i = 0; i < 5; i++) disk(-21 + i * 4, 0, 1, gold)
    disk(12, -1.65, 2.3, ink)
    disk(12, 1.65, 2.3, ink)
  })
  g.beginPath()
  g.rect(26, 277, 748, 137)
  g.clip()

  turn(402, 344, 0, () => {
    g.scale(1, 0.174)
    const water = g.createRadialGradient(0, 0, 20, 0, 0, 365)
    water.addColorStop(0, '#5898884f')
    water.addColorStop(0.81, '#6796853b')
    water.addColorStop(1, '#689a8600')
    oval(0, 0, 366, 366, water)
  })
  for (let i = 0; i < 28; i++) {
    const dx = 306 * sin(6.4 * i * i + 2) + 12 * sin(t + i),
      x = 400 + dx,
      y = 344 + cos(i * 7) * 44 * (1 - 0.000006 * dx * dx)
    line(
      [x - 42, y, [x - 12, y + 2, x + 9, y - 1, x + 33, y]],
      i % 3 ? '#4683784f' : '#fff9dda6',
      i % 3 ? 1 : 2,
    )
  }
  ring(b, 606, 337, t, 70, level)
  ring(b, 139, 368, t + 1, 84, level)
  for (let i = 0; i < 5; i++) {
    const x = 208 + 92 * i,
      y = 345 + sin(i * 8) * 22
    const size = 3 + 2 * sin(3 * t + i) + level
    line([x - size, y, x + size, y], '#d39b4f', 1.5)
    line([x, y - size, x, y + size], cream, 1.8)
  }
  fish(b, t, 0.27, 313, 0.96, red, false, level)
  fish(b, t, 0.77, 312, 0.74, ink, false, level)
  fish(b, t, 0.52, 366, 1.06, red, true, level)
  leaf(b, 652, 315, 1.17, t, -0.11)
  leaf(b, 709, 344, 0.74, t + 3, 0.24)
  leaf(b, 111, 351, 0.96, t, 0.09)
  leaf(b, 179, 374, 1.07, t + 1, -0.14)
  flower(b, 139, 347 + 2 * sin(t), t)
  g.restore()
}
