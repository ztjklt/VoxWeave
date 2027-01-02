// A moving botanical plate. Each petal opens along its own axis while its
// outer rim curls back. All motion derives from a ten-second scene clock.
const tau = Math.PI * 2
const { sin, cos } = Math
const jade = '#24594b',
  pine = '#183b35',
  cream = '#fff5d3',
  gold = '#cc9645'
const mix = (a, b, t) => a + (b - a) * t
const clamp = (n) => Math.min(1, Math.max(0, n))
const ramp = (x, a, b) => {
  const u = clamp((x - a) / (b - a))
  return u * u * (3 - 2 * u)
}
const frac = (x) => x - Math.floor(x)
const err = (k) => frac(8312.37 * sin(211.3 * k + 0.51))
function wash(g, x, y, u, v, ...colors) {
  const tint = g.createLinearGradient(x, y, u, v)
  colors.forEach((color, i) => tint.addColorStop(i / (colors.length - 1), color))
  return tint
}
function path(g, fill, stroke, w, p0, ...segments) {
  g.beginPath()
  g.moveTo(...p0)
  for (const p of segments) {
    if (p.length === 2) g.lineTo(...p)
    else if (p.length === 4) g.quadraticCurveTo(...p)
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
const mark = (g, color, width, ...rows) => path(g, null, color, width, ...rows)
function dot(g, x, y, rx, ry, fill, rotation = 0) {
  g.beginPath()
  g.ellipse(x, y, rx, ry, rotation, 0, tau)
  g.fillStyle = fill
  g.fill()
}
function field(g, t) {
  g.save()
  g.translate(243, 200)
  const ink = wash(g, 0, -170, 58, 152, '#aad0b94a', '#e4cb8f3b', '#76967b50')
  dot(g, 0, 0, 170, 169, ink)
  for (const [r, a, len, w] of [
    [174, 0.7, 4.7, 0.9],
    [178, 2, 1.7, 0.65],
    [174, 5.5, 1.31, 1.2],
    [182, 5.72, 0.92, 0.52],
  ]) {
    g.beginPath()
    g.arc(0, 0, r, a, a + len)
    g.strokeStyle = '#b68739b0'
    g.lineWidth = w
    g.stroke()
  }
  // Sparse flecks in the wash. They do not shimmer between frames.
  for (let j = 0; j < 120; j++) {
    const a = err(j) * tau,
      r = 140 + err(j + 120) * 48
    const w = 0.38 + err(j + 300) ** 5 * 1.86
    dot(g, cos(a) * r, sin(a) * r, w, w * 0.8, j % 3 ? '#498a692c' : '#b987328c', a)
  }
  // A little pollen floats out on the breeze.
  for (let j = 0; j < 20; j++) {
    const q = frac(t + err(j)),
      u = err(j + 6)
    const x = mix(-196, 199, q),
      y = (u - 0.46) * 272 + 13 * sin(tau * (q * 3 + u))
    const r = sin(Math.PI * q) ** 2 * (1.8 + u)
    dot(g, x, y, r, r * 0.6, '#daa54bba', q * 12)
  }
  g.restore()
}

// The two sides of the leaf take different washes. Highlights and veins
// curve toward the petiole, in the leaf's own moving frame.
const foliage = [
  ['#204d3d', '#68886a', '#19392f', '#3d6b54'],
  ['#105346', '#55977e', '#11443a', '#2e7562'],
  ['#48735b', '#aac190', '#2d5e4f', '#689774'],
]
function leaf(g, x, y, angle, len, span, palette, seed, t, wind) {
  const row = foliage[palette],
    phase = t * 2 + seed * 1.3
  g.save()
  g.translate(x, y)
  g.rotate(angle + wind * 0.014 + sin(phase) * 0.056)
  g.scale(len / 100, (span / 40) * (1 + 0.08 * cos(phase)))
  const dy = 6 * sin(seed * 27) + 2 * cos(phase)
  const hi = wash(g, 0, 0, 90, -15, row[0], row[1])
  const lo = wash(g, 5, 0, 96, 4, row[2], row[3])
  path(
    g,
    hi,
    '#244935',
    0.86,
    [0, 0],
    [21, -26, 59, -27 + dy, 80, -10 + dy],
    [95, dy, 100, dy - 1],
    [64, dy + 2, 32, -3, 0, 0],
  )
  path(
    g,
    lo,
    '#214737',
    0.84,
    [0, 0],
    [37, -3, 66, dy + 2, 100, dy - 1],
    [82, dy + 4, 67, dy + 19, 41, 16],
    [20, 16, 11, 8, 0, 0],
  )
  path(g, '#e3dfb5aa', null, 0, [4, -0.1], [35, -3, 62, dy + 3, 98, dy - 1], [67, dy + 4, 29, -0.7, 4, 1])
  for (let i = 0; i < 6; i++) {
    const x = 6 + i * 10
    const h = dy * x * 0.012
    const w = sin((i + 2) * 0.36) * 0.79
    mark(g, '#c2d9a984', 0.68, [x, h - 1], [x + 10, h - 11 * w, x + 27, h - 19 * w])
    mark(g, '#a6c3918a', 0.6, [x + 4, h + 1], [x + 13, h + 10 * w, x + 25, h + 14 * w])
    mark(g, '#133b305b', 0.8, [x + 2, h - 2], [x + 12, h - 12 * w, x + 26, h - 17 * w])
  }
  mark(g, '#e8eab488', 0.9, [9, -9], [27, -23, 46, -21 + dy * 0.8, 62, -18 + dy])
  if (seed % 4 === 0) {
    dot(g, 37, -9, 4.6, 3.7, '#183a2fa0', -0.6)
    dot(g, 36, -10, 3.9, 3.4, '#c9d7a6b0', -0.6)
    dot(g, 35, -11, 1.4, 0.9, cream, -0.6)
    dot(g, 29, -7, 1.4, 1.1, '#fff9d9bd')
  }
  g.restore()
}
const foliagePlan = [
  [143, 312, 0.75, 98, 46, 0],
  [138, 314, 1.55, 69, 36, 1],
  [123, 313, -2.92, 108, 47, 1],
  [111, 271, -2.45, 96, 50, 2],
  [106, 232, -2.96, 78, 36, 0],
  [123, 305, -1.17, 87, 40, 0],
  [206, 264, 0.5, 105, 55, 1],
  [209, 268, 1.34, 94, 40, 2],
  [268, 284, 0.94, 116, 48, 0],
  [311, 281, 0.73, 102, 48, 1],
  [378, 269, 0.26, 89, 32, 2],
  [378, 252, -0.55, 98, 49, 0],
  [329, 246, -1.03, 118, 54, 1],
  [303, 185, -0.42, 99, 43, 0],
  [296, 167, -1.05, 95, 38, 2],
  [269, 135, -1.68, 110, 44, 0],
  [204, 154, -1.94, 142, 60, 1],
  [168, 158, -2.45, 124, 46, 0],
  [151, 174, -2.81, 96, 54, 1],
  [101, 222, -1.27, 70, 30, 1],
]
function branch(g, t, wind) {
  path(
    g,
    wash(g, 111, 318, 183, 337, '#453727', '#846043', '#39372c'),
    '#373629',
    1,
    [31, 380],
    [88, 345, 131, 288, 197, 265],
    [204, 253, 223, 217, 227, 194],
    [234, 205],
    [218, 251, 217, 259],
    [260, 263, 301, 287, 376, 253],
    [374, 259],
    [303, 290, 253, 275, 211, 271],
    [132, 309, 102, 359, 46, 385],
  )
  mark(g, '#b68e5daa', 2.1, [42, 379], [102, 344, 155, 281, 205, 267])
  mark(g, '#d8bd8080', 1.1, [103, 338], [124, 322, 163, 292, 194, 280])
  mark(g, '#e1b56974', 1.4, [252, 271], [298, 278, 344, 268, 359, 262])
  path(
    g,
    '#4b462e',
    null,
    0,
    [133, 308],
    [111, 292, 108, 245, 99, 193],
    [90, 171],
    [107, 191],
    [119, 264, 122, 282, 143, 302],
  )
  mark(g, '#bc9f6399', 1.2, [133, 303], [110, 284, 108, 210, 102, 200])
  mark(g, '#41523b', 5, [210, 255], [275, 152, 281, 171, 291, 133])
  mark(g, '#96754b', 1.7, [208, 253], [275, 150, 281, 165, 291, 133])
  mark(g, pine, 4, [224, 189], [174, 119, 140, 129, 121, 96])
  mark(g, '#4f542e', 4, [158, 135], [170, 153, 190, 153, 215, 178])
  mark(g, '#4f542e', 3.4, [134, 156], [179, 183, 219, 171])
  mark(g, '#4f542e', 4.3, [212, 242], [266, 201, 302, 162, 340, 147])
  mark(g, '#4f542e', 3.6, [274, 125], [255, 178, 264, 185])
  mark(g, '#4f542e', 4, [342, 146], [359, 220, 340, 256])
  mark(g, '#4f542e', 3.8, [312, 280], [320, 269, 358, 257])
  mark(g, '#415236', 3.5, [260, 191], [319, 181, 338, 146])
  mark(g, '#415236', 3, [268, 284], [268, 263, 254, 271])
  for (let i = 0; i < foliagePlan.length; i++) {
    const [x, y, a, l, w, p] = foliagePlan[i]
    leaf(g, x, y, a, l, w, p, i, t, wind)
  }
}
// Longitudinal distance r and transverse distance w on one petal. Project
// the curved surface of the petal onto the inclined plane of the flower.
function petal(g, a, len, span, cup, id, light) {
  const u = cos(a),
    v = sin(a)
  const bend = (err(id) * 2 - 1) * 0.18
  const point = (r, w, z = 0) => {
    const q = len * r
    const x = q * (1 - cup * 0.53) + len * 0.08 * sin(r * Math.PI)
    const y = span * w + bend * q * r
    const h = q * cup + 12 * w * w + 9 * sin(r * Math.PI) + z
    return [x * u - y * v, 0.86 * (x * v + y * u) - h * 0.55]
  }
  const end = point(1, 0)
  const colors = light
    ? ['#ae4a33', '#f28d5f', '#ffd4a1', '#fff3d2']
    : [
        '#6e1820',
        id % 3 ? '#ac2825' : '#bc2821',
        id % 2 ? '#db422d' : '#e45134',
        id % 2 ? '#f8905b' : '#ffac73',
      ]
  const shade = wash(g, 0, 0, ...end, ...colors)
  const l = point(0.95, -0.66),
    r = point(0.88, 0.73)
  const crown = point(1.035, 0.04, 1.6)
  path(
    g,
    shade,
    light ? '#a9412899' : '#87281d',
    1.1,
    [0, 0],
    [...point(0.28, -0.7), ...point(0.68, -1.38), ...l],
    [...point(1.11, -0.51), ...point(1.01, -0.21), ...point(1.07, -0.16)],
    [...point(1.035, -0.08), ...crown],
    [...point(1.16, 0.22), ...point(1.02, 0.54), ...r],
    [...point(0.7, 1.17), ...point(0.21, 0.65), 0, 0],
  )
  path(
    g,
    light ? '#f29a573a' : '#9515194d',
    null,
    0,
    [0, 0],
    [...point(0.27, -0.55), ...point(0.69, -1.06), ...point(0.89, -0.68)],
    [...point(0.54, -0.54), ...point(0.62, -0.26), 0, 0],
  )
  mark(g, light ? '#fff8e5' : '#ffbc8cc8', 1.55, point(0.91, -0.69), [
    ...point(1.09, -0.5),
    ...point(0.99, -0.2),
    ...point(1.04, -0.15),
  ])
  mark(g, '#ffdf9fca', 0.97, crown, [...point(1.11, 0.23), ...point(1, 0.49), ...point(0.91, 0.66)])
  // Pigment collects in clusters at the foot of the petal.
  g.fillStyle = light ? '#ac503036' : '#46152236'
  g.beginPath()
  for (let j = 0; j < 16; j++) {
    const [x, y] = point(0.18 + 0.53 * err(17 * id + j), 0.65 * (err(23 * id + j) - 0.5))
    const r = 0.4 + err(12 * id + j) ** 3 * 0.85
    g.moveTo(x + r, y)
    g.arc(x, y, r, 0, tau)
  }
  g.fill()
  for (let j = -4; j <= 4; j++) {
    const w = j * 0.165
    const tip = 0.74 + err(id * 13 + j) * 0.19
    mark(g, j % 2 ? '#ffcb9f6b' : '#851d2542', j % 3 ? 0.74 : 1.27, point(0.13, w * 0.1), [
      ...point(0.37, w * 0.33),
      ...point(0.55, w * 1.1),
      ...point(tip, w),
    ])
  }
}
const layers = [
  [9, 112, 50, 0.06],
  [8, 86, 41, 0.18],
  [6, 64, 31, 0.25],
]
function bloom(g, x, y, scale, open, t, light = false, visitor) {
  g.save()
  g.translate(x, y)
  g.rotate((light ? 0.27 : -0.13) + 0.04 * sin(t * 2))
  g.scale(scale, scale)
  const rings = layers.map(([count, l, w, c], layer) => {
    const petals = []
    for (let j = 0; j < count; j++) {
      const id = layer * 10 + j
      const a = (tau * j) / count + layer * 1.61 + 0.19
      const phase = clamp((open - layer * 0.09 + 0.09 * err(id) - 0.02) / (1 - layer * 0.09))
      const len = l * (0.89 + 0.2 * err(id + 10)) * (0.64 + 0.36 * phase)
      const span = w * (0.55 + 0.52 * phase)
      const cup = c + (0.97 - c) * (1 - phase) + 0.032 * sin(t * 3 + id)
      petals.push({ a, len, span, cup, id })
    }
    return petals.sort((p, q) => sin(p.a) - sin(q.a))
  })
  const paint = (p) => petal(g, p.a, p.len, p.span, p.cup, p.id, light)
  for (const ring of rings) for (const p of ring) if (sin(p.a) < 0) paint(p)
  for (let i = rings.length - 1; i >= 0; i--) for (const p of rings[i]) if (sin(p.a) >= 0) paint(p)
  const radius = 0.35 + 0.65 * open
  g.scale(radius, radius)
  g.translate(0, -4)
  dot(g, 0, -5, 27, 18, '#8c1b18')
  let perch
  for (let j = 0; j < 34; j++) {
    const a = j * 2.4
    const d = 19 + 12 * err(j)
    const x = d * cos(a),
      y = d * 0.68 * sin(a) - 10
    // The outermost upper-right anther leaves the centre of the bloom visible.
    if (visitor === 'bee' && (!perch || x - y > perch[0] - perch[1])) perch = [x, y]
    mark(g, j % 2 ? '#ffa540' : '#ffdc76', 1.32, [x * 0.21, 1], [x * 0.92, 1 + y * 0.18, x, y])
    dot(g, x, y, 2.7, 1.6, j % 3 ? '#ffdb73' : '#fcb249', a)
    dot(g, x - 0.4, y - 0.69, 1.66, 0.66, cream, a)
  }
  dot(g, 0, -4, 8.6, 6.7, '#c2671c')
  for (let i = 0; i < 8; i++) dot(g, 6 * cos(i * 0.8), 4 * sin(i * 0.8) - 5, 2.4, 2.6, '#e9b345')
  dot(g, 0.2, -7, 3, 2.9, cream)
  if (perch) {
    // Follow the flower in its own frame without growing the bee as the petals open.
    g.translate(...perch)
    g.scale(0.95 / radius, 0.95 / radius)
    bee(g, t)
  }
  g.restore()
}
function bud(g, x, y, a, k) {
  g.save()
  g.translate(x, y)
  g.rotate(a)
  g.scale(k, k)
  const washA = wash(g, 0, -51, 5, 0, '#ffaf70', '#d1452e', '#842426')
  path(g, washA, '#923728', 1, [0, 0], [-27, -6, -20, -50, -4, -55], [16, -54, 21, -14, 0, 0])
  path(g, washA, '#9f342a', 1, [0, -2], [-24, -20, -11, -42, 5, -49], [29, -36, 14, -12, 0, -2])
  mark(g, '#ffd69d', 1.3, [-10, -32], [-7, -42, 4, -48])
  path(
    g,
    jade,
    pine,
    0.8,
    [0, 0],
    [-12, -1, -24, -17, -22, -35],
    [-14, -24, -4, -27, 2, -11],
    [10, -30, 18, -27, 20, -41],
    [23, -14, 9, -1, 0, 0],
  )
  mark(g, '#a6af70', 1, [-1, -4], [-13, -24, -18, -27])
  mark(g, '#96af77', 1, [2, -4], [9, -21, 15, -26])
  g.restore()
}

// Seen in three-quarter profile. Each small hindwing follows the trailing
// edge of its forewing, with both pairs hinged at the thorax.
function beeWings(g, near, flex) {
  g.save()
  g.translate(near ? 22 : 20, -22)
  g.rotate(near ? -0.52 + flex : -1.16 - flex * 0.7)
  if (!near) g.scale(0.9, 0.8)
  const vein = '#265659bd'
  path(g, '#89ded4a0', vein, 0.76, [1, 1], [15, 0, 26, 2, 26, 6], [26, 11, 11, 11, 1, 1])
  mark(g, vein, 0.54, [4, 2], [13, 7, 23, 8], [18, 4])
  const silk = wash(g, 1, 0, 36, -4, '#81c6b993', '#8adfddbc', '#e0fff3c8')
  path(g, silk, pine, 0.97, [0, 0], [8, -5, 28, -11, 35, -6], [41, 0, 31, 6, 21, 5], [11, 5, 4, 2, 0, 0])
  mark(g, vein, 0.67, [1, 0], [15, -2, 23, -2], [31, -2, 35, -5])
  mark(g, vein, 0.61, [6, 1], [15, 2], [22, -2], [25, -7])
  mark(g, vein, 0.55, [13, -4], [16, -1], [15, 2], [21, 5])
  mark(g, vein, 0.52, [18, 1], [26, 1.5], [30, 4])
  mark(g, vein, 0.48, [24, -2], [26, 1.5], [35, -1])
  mark(g, '#fffde4dd', 0.91, [8, -2.9], [21, -7.1, 29, -6.8])
  mark(g, '#377975bc', 0.92, [25, -6.8], [26, -7, 28, -7])
  mark(g, cream, 0.69, [32, -6], [35, -5, 35, -3])
  g.restore()
}

function beeAbdomen(g, breath) {
  g.save()
  g.translate(29, -15)
  g.rotate(0.05 + 0.045 * breath)
  const honey = wash(g, 0, -10, 1, 9, '#fff0bc', '#edad36', '#e59224', '#944619')
  const band = wash(g, 0, -9, 0, 8, '#776037', '#352922', '#162b29')
  path(g, honey, '#39291c', 1.18, [-1, -5], [7, -13, 21, -10, 26, -5],
    [29, -3, 31, 0, 31, 2], [25, 10, 9, 12, 1, 5], [-1, 1, -1, -5])
  // The dark rims curve under the abdomen and taper towards the tail.
  path(g, band, null, 0, [4, -8], [7, -9, 10, -9.5], [15, -5, 14, 4, 9, 8], [6, 7.5], [9, 2, 9, -4, 4, -8])
  path(g, band, null, 0, [14, -9], [19, -8], [24, -4, 22, 5, 17, 8.6], [13, 8.6], [18, 4, 19, -4, 14, -9])
  path(g, band, null, 0, [22, -7.2], [27, -5, 30, -2, 31, 2], [29, 5, 25, 7, 20, 8], [24, 4, 26, -2, 22, -7.2])
  mark(g, '#ffe5a8ca', 0.86, [3, -6], [9, -10, 19, -7, 22, -5])
  mark(g, '#ffc86fa6', 0.65, [10, 6], [19, 9, 28, 3])
  mark(g, '#e6ad67bc', 0.72, [26, -3], [28, 0, 27, 3])
  for (let i = 0; i < 14; i++) {
    const x = 6 + 1.4 * i
    const y = 5 + 1.94 * sin(i * 0.25)
    mark(g, '#ffcc7b86', 0.41, [x, y], [x + 1.4, y + 0.38 + err(i)])
  }
  g.restore()
}

function beeHead(g, ink, sip) {
  g.save()
  g.translate(-0.4 * sip, sip)
  // Elbowed antennae and staggered facets under the amber glaze.
  mark(g, ink, 1.02, [6, -14], [1, -21], [-4, -26, -8, -24])
  dot(g, -8, -24, 0.78, 0.52, ink, -0.5)
  dot(g, 8, -11.5, 8, 7.7, ink, -0.55)
  dot(g, 6, -10, 5.7, 5.8, wash(g, 4, -15, 8, -5, '#ffdc7c', '#ab6825', '#583820'), -0.45)
  dot(g, 9, -12, 4.87, 6.16, '#edb657', 0.47)
  const eye = wash(g, 7, -17, 10, -7, '#ffde85ba', '#a96a1fdb', '#3f3227f2', '#273129ec', '#e8a333a6')
  dot(g, 9, -12, 4.4, 5.66, eye, 0.47)
  for (let i = 0; i < 16; i++) {
    const row = Math.floor(i / 4)
    dot(g, 6.7 + (i % 4) * 1.48 - row * 0.24, -14 + row * 1.5 + (i % 2) * 0.7, 0.57, 0.59, '#15201da1')
  }
  dot(g, 8.2, -15, 1.56, 0.91, cream, -0.52)
  dot(g, 10.8, -15.1, 0.58, 0.52, '#fff1c9db')
  mark(g, '#ffdf8dba', 0.55, [8, -7.8], [10, -8, 11, -10])
  mark(g, ink, 1.1, [3, -12], [-2, -17], [-10, -22, -14, -16])
  dot(g, -14, -16, 0.95, 0.66, ink, -0.78)
  g.restore()
}

// The origin is the tip of a real anther. The tongue and all six feet
// keep their purchase as the chest lifts and the abdomen flexes.
function bee(g, t) {
  g.rotate(-0.13)
  const breath = 0.68 * sin(3 * t) + 0.32 * sin(2 * t + 0.6)
  const lift = 0.74 * breath
  const flex = 0.043 * sin(2 * t + 0.4)
  const sip = (0.5 + 0.5 * cos(2 * t + 1.4)) ** 4
  const ink = '#23271e'
  dot(g, 28, -2, 28, 5, '#56172540', -0.07)
  function leg(x, knee, ankle, foot, near) {
    const color = near ? ink : '#4a281bb8'
    const hip = [x, -10 + lift]
    mark(g, color, near ? 2.1 : 1.48, hip, knee)
    mark(g, color, near ? 1.54 : 1.1, knee, ankle)
    const tip = foot[0] > ankle[0] ? 2.3 : -2.3
    mark(g, color, 1, ankle, foot, [foot[0] + tip, foot[1] - 0.6])
    if (near) mark(g, '#e8ac53', 0.61, hip, knee)
  }
  leg(16, [10, -9], [6, -3], [4, -2], false)
  leg(21, [18, -5], [18, -1], [16, 0], false)
  leg(25, [29, -4], [32, 0], [35, 0.4], false)
  mark(g, ink, 1.23, [5 - 0.4 * sip, -7 + lift + sip], [1, -5 + sip, 2, -1, 0, 0])
  g.save()
  g.translate(0, lift)
  beeWings(g, false, flex)
  beeAbdomen(g, breath)
  const fur = wash(g, 17, -26, 24, -6, '#ffeaaa', '#c78327', '#433220', ink)
  dot(g, 22, -16, 11.2, 10.5, ink, -0.3)
  dot(g, 22, -16.6, 10.35, 9.35, fur, -0.3)
  for (let j = 0; j < 31; j++) {
    const a = 2.52 + j * 0.115
    const r = 9.8 + 1.3 * err(j)
    const x = 22 + (r + 1) * cos(a), y = -16 + r * sin(a)
    const length = 1.4 + 2.9 * err(j + 40)
    mark(g, j % 3 ? '#ffe7b0cd' : '#ae6e27cc', 0.62, [x, y],
      [x - length * cos(a + 0.62), y - length * sin(a + 0.62)])
  }
  beeHead(g, ink, sip)
  beeWings(g, true, flex)
  dot(g, 22, -21, 3, 1.6, '#69421e', -0.3)
  mark(g, cream, 0.81, [20, -22], [22, -23, 24, -22])
  g.restore()
  leg(16, [12, -7.2], [11, 0.6], [7, 3], true)
  leg(22, [25, -5], [22, 4], [19, 5], true)
  leg(27, [36, -6], [42, 1], [46, 2], true)
  // Pollen packed on the broadened hind tibia.
  dot(g, 39, -2.5, 5.8, 2.3, ink, 0.85)
  dot(g, 38, -1.8, 4.1, 2.8, '#da7821', 0.8)
  dot(g, 37, -2.4, 2.6, 1.8, '#ffd262', 0.66)
  dot(g, 36, -3, 0.8, 0.6, cream)
  dot(g, 39, -1, 0.7, 0.45, '#ad5419')
  dot(g, 37, 0.5, 0.83, 0.68, gold)
  dot(g, 34.8, -1.8, 0.56, 0.54, '#e9a836')
  dot(g, 38, -4, 0.6, 0.65, '#ffcf59')
}

// Two hindwings with swallow tails, two independently pitched forewings.
// The dark leading edge stays readable even when the wings are edge on.
function wing(g, side, beat, bank) {
  g.save()
  g.transform(side * (0.21 + 0.79 * beat), 0.24 * (beat - 1) + side * bank, 0, 1, 0, 0)
  const edge = '#142e2d',
    blue = '#64baac'
  const pattern = wash(g, 9, 2, 51, 1, '#53795b', '#4c9484', '#244542', '#152827')
  path(
    g,
    pattern,
    edge,
    1.2,
    [0, -4],
    [15, -21, 41, -3, 37, 14],
    [36, 24, 29, 21, 31, 28],
    [24, 27, 28, 34, 23, 33],
    [20, 38, 19, 48, 13, 48],
    [15, 43, 23, 33, 16, 34],
    [6, 35, 3, 23, 0, 7],
  )
  path(g, blue, null, 0, [3, 1], [18, 4, 31, 4, 32, 13], [26, 25, 12, 28, 7, 17])
  path(g, '#dca244', null, 0, [4, 1], [16, 11, 25, 3, 31, 10], [23, 15, 21, 25, 11, 18])
  dot(g, 13, 28, 4.8, 3.2, '#f18a40', 0.83)
  dot(g, 13, 28, 2.3, 1.9, edge, 0.85)
  for (let i = 0; i < 4; i++) {
    mark(g, edge, 1.4, [3, 0], [38 - i * 8, 11 + i * 6])
    dot(g, 34 - i * 4.4, 15 + i * 4.8, 1.3, 1.66, cream, 0.9)
  }
  g.rotate(0.08 * cos(beat * 3.1))
  path(
    g,
    edge,
    edge,
    1,
    [0, -5],
    [8, -27, 42, -49, 54, -46],
    [60, -43, 46, -12, 39, 3],
    [33, 13, 11, 9, 0, 6],
  )
  path(
    g,
    wash(g, 0, -13, 37, -16, '#68b298', '#9dddba', '#5ab9b5'),
    null,
    0,
    [3, 1],
    [10, -22, 32, -33, 46, -39],
    [40, -36, 41, -9, 31, 1],
    [22, 9, 7, 6, 3, 1],
  )
  path(
    g,
    '#f9da83',
    null,
    0,
    [6, -7],
    [15, -22, 32, -29, 41, -32],
    [31, -20, 32, -8, 25, -3],
    [17, 1, 10, -3, 6, -7],
  )
  for (let j = 0; j < 5; j++) {
    const x = 43 - 2.8 * j - j * j * 0.48,
      y = -33 + j * 10
    mark(g, edge, 1.34, [2, -4], [x * 0.63, y * 0.1 - 9, x, y])
    dot(g, x + 5.1, y - 2, 1.47, 2.4, cream, 0.45)
  }
  mark(g, edge, 1.8, [6, -9], [15, -11, 25, -10, 32, -28])
  mark(g, edge, 1.1, [15, -11], [23, -15, 30, -12, 37, -9])
  mark(g, '#9cbe98', 0.9, [9, -20], [23, -36, 38, -40, 49, -43])
  dot(g, 36, 1, 2.9, 1.86, '#e89947', -0.9)
  g.restore()
}
// Cubic segments meet at a stationary contact point above the stamens.
// Entry and exit both pass the same point at the same velocity.
const flight = [
  [0, 371, 96, -0.92],
  [1.3, 343, 74, 264, 63, 290, 101, -3.49],
  [2.3, 311, 143, 282, 154, 264, 150, -1.76],
  [3.2, 245, 148, 246, 156, 246, 156, -2.24],
  [5.3, 246, 156, 246, 156, 246, 156, -2.24],
  [6.9, 223, 91, 69, 54, 86, 121, -3.4],
  [7.65, 96, 173, 146, 248, 234, 251, -4.73],
  [8.8, 332, 256, 406, 201, 391, 156, -6.59],
  [10, 378, 119, 399, 118, 371, 96, -0.92 - tau],
]
function butterfly(g, s, level) {
  const i = flight.findIndex((p) => p[0] > s)
  const last = flight[i - 1],
    next = flight[i]
  const u = (s - last[0]) / (next[0] - last[0]),
    v = 1 - u
  const axis = (a) =>
    last[last.length - 3 + a] * v * v * v +
    3 * next[1 + a] * u * v * v +
    3 * next[3 + a] * u * u * v +
    next[5 + a] * u * u * u
  const x = axis(0),
    y = axis(1)
  const resting = ramp(s, 2.4, 3.35) - ramp(s, 5.1, 5.65)
  const fast = 0.5 + 0.5 * cos(tau * 4.4 * s)
  const beat = mix(fast, 0.5 + 0.26 * sin(s * tau) + 0.075 * sin(4 * tau * s), resting)
  const angle = mix(last.at(-1), next.at(-1), ramp(u, 0, 1))
  const scale = 1.04 - 0.24 * resting + 0.09 * sin(tau * s * 0.3)
  g.save()
  g.translate(x, y + (1 - resting) * 3.7 * cos(tau * 2 * s) - level)
  g.rotate(angle)
  g.scale(scale, scale)
  dot(g, 0, 8, 8 + beat * 21, 18, '#1e352510', -0.12)
  for (const side of [-1, 1]) {
    const bank = 0.21 * sin(tau * s * 0.3)
    wing(g, side, clamp(0.15 + beat * 0.9 + side * bank), bank)
    mark(g, pine, 1.1, [0, -9], [3 * side, -15, 5 * side, -19, 14 * side, -24])
    dot(g, 14 * side, -24, 2, 1.1, pine, -side * 0.48)
    mark(g, pine, 0.93, [0, 4], [8 * side, 13], [10 * side, 16])
  }
  dot(g, 0, 8, 2.25, 14, '#182222')
  dot(g, 0, -1, 3.1, 8, pine)
  dot(g, 0, -9, 3.4, 3.4, '#182222')
  mark(g, cream, 0.8, [-1, -6], [-1, 2])
  for (let i = 0; i < 3; i++) mark(g, gold, 0.72, [-1.5, 8 + i * 4], [0.8, 8 + i * 4])
  g.restore()
}
function petals(g, t) {
  for (let i = 0; i < 6; i++) {
    const u = frac(t * 2 + i / 6)
    const side = i % 2 === 0 ? -1 : 1
    const x = 208 + side * (52 + 133 * u + 24 * sin(u * 9.4 + i))
    const y = 156 + 187 * u * u + 24 * u + 14 * cos(i + u * 8)
    const scale = (0.64 + 0.3 * sin(i * 7)) * ramp(u, 0, 0.21) * (1 - ramp(u, 0.77, 0.96))
    if (!scale) continue
    g.save()
    g.translate(x, y)
    g.rotate(3.4 * sin(u * 7 + i) + i * 4)
    g.scale(scale, scale * (0.24 + 0.76 * Math.abs(sin(u * 13 + i))))
    path(
      g,
      wash(g, -8, 6, 7, -6, '#a62f1e', '#eb5233', '#ffb974'),
      '#983828',
      0.95,
      [-17, 0],
      [-9, -11, 8, -16, 12, -9],
      [19, -11, 21, 0, 14, 4],
      [6, 16, -5, 4, -17, 0],
    )
    mark(g, '#ffd3a4', 0.9, [-13, 0], [-2, -7, 11, -5])
    g.restore()
  }
}

// 'bee' rests on the main bloom, 'none' leaves it bare. Omission keeps the original flight.
export function drawGardenPicture(
  g,
  { time = 0, level = 0, still = false, variant = 'bloom', visitor = 'butterfly' } = {},
) {
  const phase = still ? 0.35 : frac(time * 0.1),
    t = phase * tau
  const wind = sin(t * 2) + 0.5 * sin(3 * t + 0.1) + (still ? 0 : clamp(level))
  const open = ramp(phase, 0, 0.24) - ramp(phase, 0.75, 1)
  g.save()
  g.beginPath()
  g.rect(0, 0, 480, 400)
  g.clip()
  g.lineCap = g.lineJoin = 'round'
  field(g, phase)
  g.translate(32, 383)
  g.rotate(wind * 0.018)
  g.translate(-32, -383)
  branch(g, t, wind)
  bud(g, 99, 199, -0.42 + 0.09 * sin(t * 3), 0.98)
  // A side shoot uncurls while the first blossom opens.
  const growth = ramp(phase, 0.035, 0.24) - ramp(phase, 0.78, 1)
  g.save()
  g.translate(291, 133)
  g.rotate(-0.3 * (1 - growth) + 0.06 * wind)
  const k = 0.48 + 0.52 * growth
  g.scale(k, k)
  mark(g, jade, 4, [0, 0], [14, -25, 15, -47])
  mark(g, '#bc9f63', 1.2, [1, 0], [15, -25, 16, -47])
  leaf(g, 9, -22, -1.98, 0.5 * 48 + 24 * growth, 24, 2, 18, t, wind)
  leaf(g, 12, -30, -0.86, 42, 23, 1, 21, t, wind)
  bud(g, 15, -45, 0.2, 0.82)
  g.restore()
  bloom(g, 357, 258, 0.57, 0.74 + 0.2 * cos(t + 0.6), t, true)
  bloom(g, 214, 184, 1, 0.43 + 0.57 * open, t, false, visitor)
  petals(g, phase)
  if (visitor === 'butterfly') butterfly(g, phase * 10, still ? 0 : clamp(level))
  g.restore()
}
