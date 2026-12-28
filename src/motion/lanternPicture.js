// Mechanical illustrations. Rotations use absolute elapsed seconds rather
// than a frame counter, so dropped frames never slow the reels or the globe.
const ink = '#173e39',
  jade = '#306759',
  light = '#93b9a1',
  gold = '#d6a660',
  red = '#bd4b2e',
  paper = '#fff5db'
const tau = Math.PI * 2
const { sin, cos, sqrt } = Math
function oval(g, x, y, a, b, fill, stroke = ink, w = 1.35, angle = 0) {
  g.beginPath()
  g.ellipse(x, y, a, b, angle, 0, tau)
  if (fill) {
    g.fillStyle = fill
    g.fill()
  }
  if (stroke) {
    g.strokeStyle = stroke
    g.lineWidth = w
    g.stroke()
  }
}
function box(g, x, y, w, h, r, fill, stroke = ink, lw = 1.6) {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  if (fill) {
    g.fillStyle = fill
    g.fill()
  }
  if (stroke) {
    g.lineWidth = lw
    g.strokeStyle = stroke
    g.stroke()
  }
}
function path(g, pts, fill, stroke = ink, w = 1.4) {
  g.beginPath()
  for (const [i, p] of pts.entries()) {
    if (!i) g.moveTo(...p)
    else if (p.length === 2) g.lineTo(...p)
    else g.bezierCurveTo(...p)
  }
  if (fill) {
    g.closePath()
    g.fillStyle = fill
    g.fill()
  }
  if (stroke) {
    g.lineWidth = w
    g.strokeStyle = stroke
    g.stroke()
  }
}
function glint(g, x, y, r, c) {
  path(
    g,
    [
      [x - r, y],
      [x - r * 0.22, y - r * 0.15, x - 0.14 * r, y - 0.29 * r, x, y - r * 1.4],
      [x + 0.17 * r, y - 0.19 * r, x + 0.14 * r, y - 0.12 * r, x + r, y],
      [x + 0.2 * r, y + 0.1 * r, x + 0.08 * r, y + 0.2 * r, x, y + r * 1.4],
      [x - 0.13 * r, y + 0.2 * r, x - 0.19 * r, y + 0.16 * r, x - r, y],
    ],
    c,
    null,
  )
}
function fleck(g, x, y, r, t, n = 46) {
  for (let j = 0; j < n; j++) {
    const d = r * sqrt(((j * 71) % 91) / 90),
      a = j * 3.88
    const u = x + cos(a) * d,
      v = y + sin(a) * d * 0.82
    if (j % 6 === 0) glint(g, u, v, 3 + sin(t * 2 + j) * 1.5, j % 4 ? gold : red)
    else oval(g, u, v, 1.4, 1.1, j % 2 ? '#cc9d70bb' : '#3963566b', null)
  }
}
function atmosphere(g, x, y, r) {
  const l = g.createRadialGradient(x, y, 5, x, y, r)
  l.addColorStop(0, '#ecbe7670')
  l.addColorStop(0.76, '#e9c38536')
  l.addColorStop(1, '#eed9b100')
  oval(g, x, y, r, r, l, null)
}
function winding(g, r, t) {
  oval(g, 0, 0, r + 2, r + 2, ink)
  oval(g, 0, -2, r, r, gold)
  oval(g, 0, -2, r - 3, r - 3, paper)
  oval(g, 0, -2, r - 7, r - 7, light, ink, 1)
  g.save()
  g.translate(0, -2)
  g.rotate(t)
  for (let j = 0; j < 6; j++) {
    g.rotate(tau / 6)
    oval(g, 0, -r * 0.56, r * 0.195, r * 0.225, '#12342f', ink, 2)
    path(
      g,
      [
        [-r * 0.17, -r * 0.56],
        [-r * 0.17, -r * 0.74, r * 0.13, -r * 0.86, r * 0.17, -r * 0.56],
      ],
      null,
      gold,
      1.3,
    )
    oval(g, 0, -r * 0.87, 1.25, 1.25, ink, null)
  }
  g.restore()
  oval(g, 0, -2, 8, 8, paper)
  oval(g, 0, -2, 4, 4, red)
}
export function drawCinemaPicture(g, { time = 0, still = false, level = 0 } = {}) {
  const t = still ? 1.4 : time
  g.save()
  g.lineJoin = g.lineCap = 'round'
  atmosphere(g, 246, 196, 190)
  fleck(g, 241, 181, 214, t)
  // A little travelling landscape inside the projection screen.
  g.save()
  g.translate(315, 178)
  g.rotate(-0.045)
  box(g, -132, -107, 264, 210, 6, '#254f43')
  box(g, -134, -114, 266, 208, 5, paper)
  box(g, -127, -107, 252, 194, 3, '#a2c9b1')
  g.save()
  g.clip()
  const sky = g.createLinearGradient(0, -106, 0, 76)
  sky.addColorStop(0, '#6a9c8a')
  sky.addColorStop(0.53, '#f7e4b6')
  sky.addColorStop(1, '#e8b678')
  g.fillStyle = sky
  g.fillRect(-128, -108, 256, 196)
  oval(g, 63, -46 - 6 * sin(t * 0.35), 27, 27, '#cc5635', null)
  for (let j = 0; j < 4; j++) {
    const pts = [[-132, 90]]
    for (let x = -132; x <= 136; x += 2) {
      const p = x + t * (6 + j * 9) + 33 * j
      pts.push([
        x,
        -21 + j * 25 + 14 * sin(p * 0.032) + 10 * sin(p * 0.048) + 5 * sin(p * 0.107) + sin(p * 0.46),
      ])
    }
    pts.push([136, 90])
    path(g, pts, ['#74988899', '#598d7f', '#2d655b', '#163f39'][j], null)
  }
  for (let i = 0; i < 3; i++) {
    const x = ((t * 24 + 130 + i * 16) % 330) - 170,
      y = -50 + 4 * sin(t * 2 + i) - i * 8,
      a = 6 * sin(t * 7 - i * 0.52)
    path(
      g,
      [
        [x - 8, y - a],
        [x - 5, y - a / 2, x - 2, y - 1, x, y + 3],
        [x + 3, y - 1, x + 4, y - a / 2, x + 9, y - a],
      ],
      null,
      ink,
      1.5,
    )
  }
  for (let i = 0; i < 20; i++) {
    const u = ((t * 57 + i * 73) % 249) - 126
    oval(g, u, -104 + ((i * 71) % 186), 0.78, 0.6, paper, null)
  }
  g.restore()
  box(g, -140, -118, 278, 9, 4, ink)
  for (const x of [-129, 121]) box(g, x, -118, 5, 9, 1, gold, null)
  g.restore()
  for (const i of [-1, 1])
    path(
      g,
      [
        [110, 269],
        [112 + i * 55, 362],
      ],
      null,
      ink,
      7,
    )
  path(
    g,
    [
      [110, 266],
      [113, 355],
    ],
    null,
    jade,
    6,
  )
  oval(g, 111, 365, 104, 6, '#1646361f', null)
  // Projector beam flickers with the shutter.
  const beam = g.createLinearGradient(200, 213, 438, 190)
  beam.addColorStop(0, '#fffadeec')
  beam.addColorStop(1, '#fff6c50e')
  g.save()
  g.globalAlpha = 0.78 + 0.15 * cos(18 * t) + 0.07 * level
  path(
    g,
    [
      [186, 199],
      [431, 83],
      [431, 254],
      [193, 233],
    ],
    beam,
    null,
  )
  for (let j = 0; j < 10; j++) {
    const a = (t * 36 + j * 31) % 219
    oval(g, 198 + a, 213 - sin(j * 31) * a * 0.25 - (36 * a) / 220, 1.7, 1.6, '#fff9daae', null)
  }
  g.restore()
  g.translate(0, 1.2 * sin(t * 5))
  for (const [x, y, r, dir] of [
    [71, 134, 48, 1],
    [165, 123, 52, -1],
  ]) {
    g.save()
    g.translate(x, y)
    winding(g, r, t * dir * 1.95)
    g.restore()
    path(
      g,
      [
        [x, y + 5],
        [x + 12, 192],
      ],
      null,
      ink,
      4,
    )
  }
  box(g, 56, 184, 124, 97, 12, ink)
  box(g, 45, 177, 125, 96, 11, jade)
  box(g, 50, 182, 115, 86, 8, '#235048', gold, 1.3)
  for (let i = 0; i < 6; i++) box(g, 60 + i * 6, 192, 3, 28, 1.5, ink, null)
  for (let i = 0; i < 9; i++)
    path(
      g,
      [
        [57 + i * 5, 263],
        [72 + i * 5, 239],
      ],
      null,
      '#bbd2b544',
      0.8,
    )
  oval(g, 129, 207, 17, 17, gold)
  oval(g, 129, 207, 11, 11, ink)
  path(
    g,
    [
      [129, 207],
      [129 + 9 * cos(1.65 * t), 207 + 9 * sin(1.65 * t)],
    ],
    null,
    paper,
    2,
  )
  box(g, 99, 235, 49, 18, 3, paper)
  for (let i = 0; i < 5; i++) box(g, 104 + i * 8, 239, 5, 10, 1, i < 2 ? red : jade, null)
  box(g, 164, 197, 30, 39, 4, ink)
  box(g, 168, 194, 13, 45, 3, gold)
  oval(g, 197, 216, 12, 26, jade)
  oval(g, 200, 215, 9, 22, '#ffdd91')
  oval(g, 201, 215, 6, 17, paper, null)
  for (const [x, y, r] of [
    [38, 64, 8],
    [167, 35, 5],
    [222, 52, 7],
    [412, 306, 5],
  ])
    glint(g, x, y, r + sin(t * 3 + x), red)
  // A film leader unwinds along two moving edges of the same ribbon.
  for (let x = 188; x < 460; x += 2) {
    const wave = (u) => 326 + sin(u * 0.026 + t * 0.8) * 17 + 8 * sin(u * 0.052 + t * 0.76)
    const y = wave(x),
      v = wave(x + 2)
    path(
      g,
      [
        [x, y - 19],
        [x + 2.5, v - 19],
        [x + 2.5, v + 19],
        [x, y + 19],
      ],
      ink,
      null,
    )
  }
  for (let i = 0; i < 27; i++) {
    const x = 192 + ((i * 10 + t * 35) % 264)
    const y = 326 + sin(x * 0.026 + t * 0.8) * 17 + 8 * sin(x * 0.052 + t * 0.76)
    g.save()
    g.translate(x, y)
    g.rotate(Math.atan(0.44 * cos(x * 0.026 + t * 0.8) + 0.416 * cos(x * 0.052 + t * 0.76)))
    for (let a of [-1, 1]) box(g, -2, a * 15 - 1.5, 4, 3, 1, paper, null)
    if (i % 3 === 0 && x > 203 && x < 445) {
      box(g, -13, -11, 26, 22, 1, '#97b3a1', null)
      oval(g, 4, -4, 4, 4, '#cd5d35', null)
      path(
        g,
        [
          [-13, 8],
          [-2, -5],
          [4, 4],
          [9, 0],
          [13, 6],
          [13, 11],
          [-13, 11],
        ],
        '#355c51',
        null,
      )
    }
    g.restore()
  }
  g.restore()
}

function craft(g, x, y, a, s) {
  g.save()
  g.translate(x, y)
  g.rotate(a)
  g.scale(s, s)
  for (const side of [-1, 1]) {
    box(g, side * 19 - 12, -8, 24, 16, 2, jade)
    for (let j = 0; j < 5; j++)
      path(
        g,
        [
          [side * 19 - 9 + j * 4, -7],
          [side * 19 - 9 + j * 4, 7],
        ],
        null,
        gold,
        0.7,
      )
    path(
      g,
      [
        [side * 19 - 11, 0],
        [side * 19 + 11, 0],
      ],
      null,
      paper,
      0.7,
    )
  }
  box(g, -8, -13, 16, 26, 4, gold)
  box(g, -7, -7, 14, 11, 2, paper)
  oval(g, 0, -1, 3, 3, red)
  path(
    g,
    [
      [0, -15],
      [0, -25],
    ],
    null,
    ink,
    1.3,
  )
  oval(g, 0, -25, 3, 3, red)
  g.restore()
}
export function drawOrbitPicture(g, { time = 0, level = 0, still = false, variant } = {}) {
  const t = still ? 2.2 : time
  const sky = variant === 'sky'
  g.save()
  g.translate(240, 200)
  g.lineCap = 'round'
  g.lineJoin = 'round'
  atmosphere(g, 0, 0, 196)
  fleck(g, 0, 0, 232, t, 65)
  const radius = 119
  const spans = [
    [-0.37, 219, 71, 0.62],
    [0.59, 200, 77, -0.44],
    [-1.2, 187, 92, 0.36],
  ]
  const wave = (i, phase, back) => {
    g.save()
    const [a, w, h, v] = spans[i]
    g.rotate(a)
    const r = phase + t * v
    if (phase === 0) {
      g.beginPath()
      g.ellipse(0, 0, w, h, 0, back ? Math.PI : 0, back ? tau : Math.PI)
      g.strokeStyle = [red, ink, gold][i]
      g.lineWidth = i === 0 ? 1.4 : 0.8
      g.stroke()
    }
    if (sin(r) < 0 === back) {
      const x = cos(r) * w,
        y = sin(r) * h
      const scale = 0.92 + 0.22 * sin(r)
      if (!i && !phase) craft(g, x, y, 0.31 * t, scale)
      else {
        oval(g, x, y, scale * 8, scale * 8, i === 1 ? red : gold, paper, 2)
        oval(g, x - 1, y - 2, 1.8, 1.7, paper, null)
      }
    }
    g.restore()
  }
  for (let j = 0; j < 3; j++) for (const p of [0, 2.2, 4.5]) wave(j, p, true)
  oval(g, 0, 4, 123, 123, paper, ink, 1.7)
  const deep = g.createRadialGradient(-45, -58, 0, -10, -8, 141)
  deep.addColorStop(0, '#438273')
  deep.addColorStop(0.64, '#20574c')
  deep.addColorStop(1, '#0e342f')
  oval(g, 0, 0, radius, radius, deep)
  g.save()
  g.clip()
  g.rotate(-0.27)
  const point = (lat, lon) => {
    const x = cos(lat) * sin(lon),
      z = cos(lat) * cos(lon),
      y = sin(lat)
    return [x * radius, (y * 0.98 + z * 0.196) * radius, z * 0.98 - y * 0.196]
  }
  const meridian = (a, b, horizontal) => {
    g.beginPath()
    let pen = false
    for (let i = 0; i <= 86; i++) {
      const s = (i / 86) * tau - Math.PI
      let [x, y, z] = point(horizontal ? a : s / 2, horizontal ? s : b)
      if (z >= 0) {
        if (pen) g.lineTo(x, y)
        else g.moveTo(x, y)
        pen = true
      } else pen = false
    }
    g.strokeStyle = '#e3edce70'
    g.lineWidth = 0.65
    g.stroke()
  }
  for (let i = -5; i < 6; i++) meridian(i * 0.27, 0, true)
  for (let j = 0; j < 18; j++) meridian(0, t * 0.22 + (j * tau) / 18, false)
  for (let j = 0; j < 630; j++) {
    const lat = Math.asin((2 * (j + 0.5)) / 630 - 1),
      lon = j * 2.399963
    const [x, y, z] = point(lat, lon + t * 0.22)
    if (z < 0) continue
    const field = cos(lat * 8 + sin(lon * 4)) + sin(lon * 6 + cos(lat * 6)) + sin(lon * 13 + lat * 10) * 0.67
    if (field < 0.24) continue
    const flicker = 0.35 + 0.3 * sin(lon * 4 + t * 2.4)
    oval(g, x, y, 1.4 + z + flicker, 1.6 + z, j % 4 ? '#a1c6a6' : '#d7c785', null)
  }
  for (let j = 0; j < 5; j++) {
    const s = j * 0.74 + t * 0.22,
      center = ((s + Math.PI) % tau) - Math.PI
    if (Math.abs(center) > 1.7) continue
    const a = point(0.76 * cos(j * 7), s - 0.5),
      b = point(0.76 * sin(j * 13), s + 0.7)
    if (Math.min(a[2], b[2]) < 0) continue
    const u = (j * 0.63 + t * 0.65) % 1
    let steps = []
    for (let i = 0; i <= 48; i++) {
      const f = i / 48
      steps.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - 34 * sin(f * Math.PI)])
    }
    path(g, steps, null, '#fff5d2ba', 1)
    for (const c of [a, b]) oval(g, c[0], c[1], 4, 4, gold, paper, 1)
    const [x, y] = steps[Math.floor(u * 48)]
    glint(g, x, y, 5 + level * 2, paper)
  }
  g.restore()
  for (let j = 0; j < 3; j++) for (const p of [0, 2.2, 4.5]) wave(j, p, false)
  for (let i = 0; i < 5; i++) {
    const x = 132 + i * 15,
      y = -107 - i * 13
    const f = (i * 0.28 + t * 0.32) % 1
    if (sky) {
      glint(g, x, y, 4 + 3 * sin(t * 2 + i), gold)
      continue
    }
    const h = 10 + 23 * f
    box(g, x, y - h, 8, h, 2, i % 2 ? red : jade, null)
  }
  g.restore()
}
