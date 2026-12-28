// A tiny mechanical letterpress. A single clock controls the paper, the
// print carriage and the two arms so seeks, live playback and still exports
// can all draw a complete frame without replaying the preceding ones.
const tau = 2 * Math.PI
const { sin, cos } = Math
const ink = '#1b332e',
  coal = '#112d29',
  moss = '#3a7667',
  brass = '#c48a42',
  vermilion = '#c44728',
  cream = '#fff4d3',
  paper = '#fff9e8'
const clamp = (x) => Math.max(0, Math.min(1, x))
function soft(t, a = 0, b = 1) {
  const x = clamp((t - a) / (b - a))
  return x * x * (3 - 2 * x)
}
const mix = (a, b, u) => a + (b - a) * u
const between = (t, a, b, c, d) => soft(t, a, b) - soft(t, c, d)
const specs = Array.from({ length: 420 }, (_, i) => [
  0.5 + 0.5 * sin(i * 293.21 + 2.7),
  0.5 + 0.5 * sin(i * i * 93.773 + 7),
  1 + sin(i * 17.346),
])
function brushes(g) {
  const grad = (x, y, u, v, ...stops) => {
    const f = g.createLinearGradient(x, y, u, v)
    stops.forEach((s, i) => f.addColorStop(i / (stops.length - 1), s))
    return f
  }
  function paint(fill, edge, w) {
    if (fill) {
      g.fillStyle = fill
      g.fill()
    }
    if (edge) {
      g.strokeStyle = edge
      g.lineWidth = w
      g.stroke()
    }
  }
  function path(a, fill = null, edge = ink, w = 1.5) {
    g.beginPath()
    g.moveTo(a[0], a[1])
    for (let i = 2; i < a.length; i++) {
      const p = a[i]
      if (typeof p === 'number') g.lineTo(p, a[++i])
      else if (p.length === 4) g.quadraticCurveTo(...p)
      else g.bezierCurveTo(...p)
    }
    if (fill) g.closePath()
    paint(fill, edge, w)
  }
  function stroke(a, c = ink, w = 1.3) {
    path(a, null, c, w)
  }
  function oval(x, y, rx, ry, fill, edge = null, w = 1.5, rot = 0) {
    g.beginPath()
    g.ellipse(x, y, rx, ry, rot, 0, tau)
    paint(fill, edge, w)
  }
  function dot(x, y, r, fill, edge = null, w = 1.5) {
    oval(x, y, r, r, fill, edge, w)
  }
  function box(x, y, w, h, r, fill, edge = null, weight = 1.5) {
    g.beginPath()
    g.roundRect(x, y, w, h, r)
    paint(fill, edge, weight)
  }
  // A stipple plate attached to each part, stationary in its local space.
  function tooth(x, y, w, h, amount = 160, c = '#4716022d') {
    g.save()
    g.clip()
    g.beginPath()
    for (let i = 0; i < amount; i++) {
      const [a, b, m] = specs[i]
      g.rect(x + a * w, y + b * h, 0.34 + m * 0.56, 0.45 + m * 0.32)
    }
    g.fillStyle = c
    g.fill()
    g.restore()
  }
  function hatch(x, y, n, dx, dy, length, c = '#1428215e') {
    g.beginPath()
    for (let i = 0; i < n; i++) {
      const u = x + i * dx,
        v = y + i * dy
      g.moveTo(u, v)
      g.lineTo(u + length * (0.51 + 0.12 * sin(i * 7)), v - length + sin(i * 9))
    }
    g.strokeStyle = c
    g.lineWidth = 0.64
    g.stroke()
  }
  return { g, grad, path, stroke, oval, dot, box, tooth, hatch }
}

function glint({ g, path }, x, y, r, c = brass) {
  if (r <= 0) return
  g.save()
  g.translate(x, y)
  g.scale(r, r)
  path(
    [0, -1, [0.12, -0.1, 0.74, 0], [0.09, 0.15, 0, 1], [-0.11, 0.1, -0.74, 0], [-0.12, -0.14, 0, -1]],
    c,
    null,
  )
  g.restore()
}

// Reuse the inked layers, not the animation. Browsers can retain five
// small plates at twice the working scale. The vector fallback is also
// available to print contexts with no offscreen surface.
const sheets = new WeakMap()
function sheet(b, paint, x, y, w, h) {
  const g = b.g
  const Surface =
    typeof OffscreenCanvas !== 'undefined'
      ? OffscreenCanvas
      : g.canvas?.constructor?.name === 'CanvasElement'
        ? g.canvas.constructor
        : null
  if (!Surface || !g.drawImage) return paint(b)
  if (!sheets.has(Surface)) sheets.set(Surface, new Map())
  const map = sheets.get(Surface)
  if (!map.has(paint)) {
    const surface = new Surface(2 * w, 2 * h)
    const c = surface.getContext('2d')
    if (!c) return paint(b)
    c.scale(2, 2)
    c.translate(-x, -y)
    c.lineJoin = c.lineCap = 'round'
    paint(brushes(c))
    map.set(paint, surface)
  }
  g.drawImage(map.get(paint), x, y, w, h)
}

// Thin dry brush textures and two broken printing rings frame the scene.
// They are drawn on the bare slide, with no rectangular background.
function ground(b) {
  const { oval, grad, stroke, dot, tooth } = b
  oval(242, 214, 181, 165, grad(126, 56, 316, 376, '#9dbda876', '#d9e1c2b5', '#e8d1a03c'), null, 0, -0.26)
  tooth(54, 46, 376, 337, 420, '#334e4331')
  oval(249, 209, 186, 166, null, '#5f7d6752', 0.86, -0.35)
  oval(239, 216, 191, 171, null, '#9d763c85', 0.68, -0.54)
  oval(242, 210, 188, 170, null, '#486d5946', 0.55, -0.41)
  for (let i = 0; i < 7; i++) {
    const x = 405 + i * 2.4,
      y = 170 + i * 4
    stroke([x - 32, y - 24, [x - 4, y + 28, x + 12, y - 27, x + 45, y - 21]], '#5f90796a', 0.77)
  }
  for (let j = 0; j < 5; j++) {
    const y = 230 + j * 4.2
    stroke([22, y + 8, [56, y + 12, 57, y - 22, 98, y - 8]], '#3676666c', 0.72)
  }
  for (let i = 0; i < 35; i++) {
    const x = 240 + (178 + 18 * sin(i * 9)) * cos(i * 4),
      y = 209 + (168 + 16 * cos(i * 3)) * sin(i * 4)
    dot(x, y, (i % 4) * 0.43 + 0.45, i % 5 === 0 ? '#c8482ec4' : '#47736078')
  }
  for (let j = 0; j < 6; j++) {
    const a = -0.86 + 0.09 * j
    const x = 196 + 161 * cos(a),
      y = 205 + 170 * sin(a)
    dot(x, y, j === 2 ? 3.1 : 1.48, j === 2 ? vermilion : '#8d774857')
  }
  // a sun printed slightly out of register
  dot(230, 107, 45, grad(223, 56, 241, 147, '#ce522d', '#e6924f', '#ecae6480'))
  tooth(183, 57, 96, 100, 225, '#ffecbc60')
  oval(230, 107, 49, 49, null, '#b3813b96', 0.8)
  // a scalloped oval of paper under the machine
  oval(239, 328, 216, 43, grad(249, 282, 245, 368, '#dce0c1', '#f6e7bf', '#efddb5ad'), null, 1, -0.036)
  tooth(20, 290, 431, 78, 310)
  stroke([24, 331, [38, 368, 273, 395, 438, 339]], '#99743f8c', 1.2)
  stroke([22, 328, [50, 362, 100, 357, 146, 364]], '#4c62498a', 1.1)
  stroke([253, 370, [354, 365, 421, 351, 449, 330]], '#405f4c9e', 0.85)
  for (let i = 0; i < 8; i++) {
    const x = 48 + ((i * 37) % 110),
      y = 317 + i * 4.8
    stroke([x, y, x + 154 + 33 * sin(i * 15), y - 10], '#99743f52', 0.8)
  }
  oval(249, 319, 178, 27, '#506c5343', null, 0, -0.056)
  oval(262, 319, 146, 18, '#243e314a', null, 0, -0.039)
}

function backdrop(b, t) {
  const { path } = b
  sheet(b, ground, 16, 19, 446, 381)
  for (let j = 0; j < 6; j++) {
    const x = 207 + 3 * j + 9 * sin(t + j * 0.1),
      y = 98 + j * 4.3
    path(
      [
        x - 40,
        y,
        [x + 31, y - 2, x + 85 + sin(j * 2) * 29, y - 0.3],
        [x + 19, y + 1 + sin(j * 5), x - 40, y],
      ],
      '#fff5d696',
      null,
    )
  }
  for (const [x, y, r] of [
    [89, 80, 8],
    [106, 63, 3],
    [410, 106, 13],
    [428, 76, 5],
    [63, 190, 8],
    [440, 221, 6],
    [224, 33, 5],
  ]) {
    glint(b, x, y, r * (0.78 + 0.22 * cos(2 * t + x)), x === 410 || x === 63 ? vermilion : '#bb893d')
  }
}

function gear(b, x, y, r, turn, teeth = 12) {
  const { g, path, grad, stroke, dot } = b
  g.save()
  g.translate(x, y)
  const face = grad(-r, -r, r * 0.5, r, cream, '#e5ad58', '#986232')
  g.rotate(turn)
  const a = []
  for (let i = 0; i < teeth; i++) {
    for (const j of [0, 0.11, 0.2, 0.51, 0.6, 0.77]) {
      const k = ((i + j) * tau) / teeth
      const d = j >= 0.2 && j <= 0.51 ? r : r * 0.79
      a.push(d * cos(k), d * sin(k))
    }
  }
  path(a, face, '#553b23', 1.14)
  dot(0, 0, r * 0.7, null, cream, 1)
  dot(0, 0, r * 0.58, coal, '#5c4431', 1.2)
  for (let i = 0; i < 6; i++) {
    const k = (i * tau) / 6
    stroke([0, 0, r * 0.61 * cos(k), r * 0.61 * sin(k)], '#e6b76e', r * 0.16)
  }
  dot(0, 0, r * 0.25, '#eed096', ink, 1)
  dot(0, 0, r * 0.12, ink)
  g.restore()
}

function sprig(b, x, y, angle, size, t) {
  const { g } = b
  g.save()
  g.translate(x, y)
  g.rotate(angle + 0.036 * sin(t + angle * 3))
  g.scale(size, size)
  sheet(b, leaf, -36, -101, 75, 105)
  g.restore()
}
function leaf(b) {
  const { g, path, grad, stroke, dot } = b
  stroke([0, 0, [-6, -19, -7, -45, 3, -78]], '#315c4d', 1.7)
  for (let i = 0; i < 8; i++) {
    const side = i % 2 ? 1 : -1
    const u = 1 - i * 0.049
    g.save()
    g.translate(-4.7 + Math.max(0, (i - 3) * 1.15), -19 - i * 8)
    g.scale(side * u, u)
    g.rotate(0.08 * sin(i) - 0.06 * i)
    path(
      [0, 0, [7, -25, 15, -14, 24, -20], [23, -14, 19, 1, 0, 0]],
      grad(0, 0, 23, -21, i % 3 ? ink : '#326958', i % 3 ? '#4a8967' : '#80a87c'),
      ink,
      0.78,
    )
    stroke([0, 0, [5, -4, 9, -10, 17, -14]], '#ecd395', 0.8)
    g.restore()
  }
  dot(4, -80, 4.6, vermilion, ink, 1)
  dot(2.8, -81.2, 1.2, '#f5ce82')
}

function robotBody(b, t) {
  const { g, path, stroke, grad, oval, dot, box, tooth, hatch } = b
  oval(155, 322, 65, 14, '#1f392e4a')
  // folded legs and enamel boots
  for (const x of [125, 181]) {
    box(x - 13, 290, 26, 29, 7, ink, coal, 1.8)
    for (let i = 0; i < 3; i++) stroke([x - 9, 294 + i * 6, x + 10, 293 + i * 6], brass, 2.5)
    path(
      [
        x - 24,
        321,
        [x - 21, 302, x - 4, 306],
        [x + 22, 304, x + 27, 320],
        x + 25,
        326,
        [x - 1, 331, x - 24, 326],
      ],
      grad(x, 308, x, 329, '#598d7c', '#17493b', ink),
      ink,
      2.3,
    )
    stroke([x - 21, 322, [x, 325, x + 23, 320]], brass, 1.75)
    stroke([x - 18, 314, [x - 13, 308, x - 1, 309]], '#f1f2c4', 2.1)
  }
  g.save()
  g.translate(0, 1.6 * sin(t * 2))
  box(106, 227, 43, 56, 13, grad(106, 218, 151, 264, '#528472', '#1c4035'), ink, 2)
  for (let i = 0; i < 4; i++) stroke([108, 242 + i * 7, 116, 240 + i * 7], cream, 1.4)
  path(
    [
      121,
      236,
      [128, 214, 175, 211, 192, 227],
      [220, 244, 215, 281, 203, 296],
      [184, 308, 135, 309, 118, 292],
      [107, 277, 110, 251, 121, 236],
    ],
    grad(125, 224, 201, 299, '#7fbaa5', '#276b58', '#164036', ink),
    ink,
    2.5,
  )
  tooth(100, 214, 110, 92, 160, '#ffebbc3d')
  stroke([119, 286, [145, 300, 183, 300, 207, 285]], '#e6b560', 2.5)
  hatch(125, 292, 11, 3, 1, 8)
  oval(161, 226, 38, 15, ink, ink, 2)
  oval(161, 222, 34, 15, brass, ink, 1.8)
  oval(161, 218, 32, 15, coal)
  for (let i = 0; i < 3; i++)
    stroke([137, 211 + i * 5, [162, 218 + i * 5, 188, 211 + i * 5]], '#eba851', 1.34)
  box(146, 243, 51, 38, 12, grad(150, 235, 192, 282, paper, '#ead9ac', '#b6986d'), ink, 2.2)
  box(151, 248, 40, 19, 6, coal)
  for (let i = 0; i < 6; i++) {
    const h = 5 + 7 * (0.5 + 0.5 * sin(i * 2 + t * 5))
    box(156 + i * 5.35, 263 - h, 2.8, h, 1.1, i === 5 ? vermilion : '#a4d8ac')
  }
  for (let i = 0; i < 3; i++) dot(157 + i * 6, 273, 1.5, i === 0 ? vermilion : ink)
  g.restore()
}

function robotHead(b, s) {
  const { g, stroke, grad, dot, box } = b
  const { t, level, joy, type, look } = s
  g.save()
  g.translate(148 + look * 3, 158 + 4 * sin(t * 2) - joy * 6 + type * 1.3)
  g.rotate(-0.082 + 0.038 * sin(t) + 0.104 * type - 0.11 * joy + 0.06 * look)
  // brass aerial and flexible signal lamp
  const dx = 3.7 * sin(4 * t) + level * 4
  stroke([-19, -58, [-24, -85, -34 + dx, -91]], ink, 5)
  stroke([-20, -58, [-25, -85, -35 + dx, -91]], '#eab062', 2.4)
  dot(-34 + dx, -94, 10, grad(-39, -101, -35, -83, '#f69252', vermilion, '#83251c'), ink, 2)
  dot(-37 + dx, -98, 2.6, paper)
  for (let i = 0; i < 3; i++) {
    const a = 3.5 + i * 0.85
    const d = 21 + 2.7 * sin(t * 6 + i) + 4 * level
    stroke(
      [-34 + dx + 15 * cos(a), -94 + 15 * sin(a), -34 + dx + d * cos(a), -94 + d * sin(a)],
      vermilion,
      2.15,
    )
  }
  box(-33, -70, 34, 21, 8, grad(-33, -70, -3, -65, brass, cream, brass), ink, 2)
  sheet(b, enamel, -94, -75, 191, 148)
  eyes(b, s)
  g.restore()
}
function enamel(b) {
  const { path, stroke, grad, oval, tooth, hatch } = b
  // the raised ear on the far side
  oval(73, 6, 16, 26, brass, ink, 2.5)
  path(
    [
      -80,
      10,
      [-85, -54, -53, -66, 0, -66],
      [57, -66, 80, -49, 81, 0],
      [83, 49, 52, 64, 0, 65],
      [-50, 66, -79, 51, -80, 10],
    ],
    grad(-54, -67, 7, 62, '#9cc5a9', '#46836c', '#255e50', '#114236', ink),
    ink,
    3,
  )
  tooth(-81, -66, 165, 135, 410, '#f9edbf44')
  stroke([-71, -23, [-66, -60, -21, -67, 22, -61]], '#d1e1b0', 2.8)
  stroke([-57, -37, [-48, -53, -30, -53, -22, -55]], paper, 2.4)
  stroke([-67, 31, [-49, 66, 15, 68, 53, 51]], '#6dad8e', 1.4)
  hatch(-46, 50, 13, 4, 0.7, 11)
  // the ivory gasket has a slightly asymmetrical printed edge
  path(
    [
      -58,
      2,
      [-58, -30, -37, -38, 9, -39],
      [51, -40, 72, -32, 75, 2],
      [78, 33, 61, 49, 16, 51],
      [-31, 53, -56, 41, -58, 2],
    ],
    grad(-32, -31, 32, 48, paper, '#f5ecc6', '#ceaa6b'),
    ink,
    2.45,
  )
  tooth(-57, -39, 134, 93, 160)
  path(
    [
      -49,
      3,
      [-49, -24, -32, -30, 11, -31],
      [46, -32, 64, -27, 67, 2],
      [71, 33, 43, 42, 15, 43],
      [-28, 44, -46, 30, -49, 3],
    ],
    grad(0, -34, -5, 44, '#365146', '#0e2d29', '#18362e'),
    '#453b29',
    2,
  )
  stroke([-43, -4, [-39, -27, -17, -25, 6, -27]], '#ccd6ab99', 1.5)
  stroke([64, 5, [66, 28, 43, 35, 30, 37]], '#7dbaa161', 1)
  for (let i = 0; i < 5; i++) stroke([-27 + i * 4, -19, -20 + i * 4, -25], '#d7dcb533', 1.5)
  // a forehead badge and left ear cup
  oval(12, -51, 9.4, 7.5, '#e9b35d', ink, 1.7)
  glint(b, 12, -51, 6, ink)
  oval(-71, 6, 18.4, 30, grad(-74, -28, -75, 26, cream, brass, '#77462b'), ink, 2.5)
  oval(-77, 5, 12, 24, grad(-86, 0, -66, 4, '#194f43', '#4b8871', ink), ink, 1.6)
  oval(-80, 3, 6.6, 15, '#d29147', ink, 1.3)
  for (let i = 0; i < 4; i++) stroke([-82, -5 + i * 5, -78, -6 + i * 5], ink, 1.6)
  stroke([-68, -18, [-66, -26, -65, -38, -58, -41]], ink, 2)
}
function eyes(b, s) {
  const { g, path, stroke, dot, oval } = b
  const { u, joy, look, type, level } = s
  // Turn pupils towards the incoming envelope and blink on each keystroke flurry.
  const blink = 1 - between(u, 0.17, 0.184, 0.195, 0.208) - between(u, 0.68, 0.697, 0.706, 0.717)
  const dxEyes = look * 12 + 3
  const dyEyes = type * 4 - joy * 4 + 5 * between(u, 0.2, 0.29, 0.34, 0.46)
  g.save()
  g.translate(dxEyes, dyEyes)
  for (const x of [-14, 35]) {
    const h = 10 * blink * (1 - joy)
    if (h > 0.6) {
      oval(x, 3, 6, h, '#a7dda5')
      oval(x, 1, 4.2, h * 0.8, '#e2f6bf')
      dot(x - 1, -1, h * 0.19, paper)
    }
    if (h < 7) stroke([x - 7, 5, [x, -8 * joy + 5, x + 7, 5]], '#e1f7ba', 3)
    oval(x + (x < 0 ? -8 : 8), 17, 8.8, 3.8, '#f0855e')
    for (let i = 0; i < 3; i++) {
      const p = x + (x < 0 ? -12 : 4) + 4 * i
      stroke([p, 18, p + 2, 15], '#ffd9ab', 0.82)
    }
  }
  path(
    [3, 14, [11, 19, 19, 13], [17, 20 + level * 10 + 5 * joy, 6, 23 + level * 10 + 5 * joy, 3, 14]],
    '#d1694b',
    cream,
    1.6,
  )
  g.restore()
}

function arm(b, x, y, ex, ey, tx, ty, angle) {
  const { g, stroke, grad, dot, box } = b
  stroke([x, y, ex, ey, tx, ty], ink, 18)
  stroke([x, y, ex, ey, tx, ty], brass, 13)
  stroke([x, y - 3, ex, ey - 3, tx, ty - 3], '#f6dc8a', 2.4)
  // Telescoping brass sleeve. The narrow piston is visible when the
  // hand reaches across the desk to post an envelope.
  const r = Math.hypot(tx - ex, ty - ey)
  g.save()
  g.translate(ex, ey)
  g.rotate(Math.atan2(ty - ey, tx - ex))
  const length = Math.min(38, r * 0.63)
  box(4, -9, length, 18, 3, grad(4, -9, 4, 10, cream, brass, '#6e502b'), ink, 1.5)
  stroke([7, -4, length, -4], paper, 1.5)
  for (let i = 0; i < 3; i++) stroke([length - 3 * i, -7, length - 3 * i, 7], ink, 1.1)
  g.restore()
  dot(x, y, 16, grad(x - 9, y - 18, x + 5, y + 17, '#92bfa2', moss, ink), ink, 2)
  dot(x, y, 8.8, brass, ink, 1.6)
  dot(x, y, 3.8, ink)
  dot(ex, ey, 10, ink)
  dot(ex, ey, 7, '#d8b867')
  stroke([ex - 3, ey + 3, ex + 3, ey - 3], ink, 2)
  g.save()
  g.translate(tx, ty)
  g.rotate(angle)
  box(-16, -10, 23, 22, 6, grad(-12, -10, -3, 12, '#8cba97', moss, ink), ink, 2)
  stroke([-10, -7, -10, 9], cream, 1.45)
  for (let i = 0; i < 3; i++) {
    const x = i * 8
    box(x, -7 + i, 9, 15, 4, '#eddfb6', ink, 1.8)
  }
  g.restore()
}

function machine(b, s) {
  const { g, path, box } = b
  const { t, type, level, media } = s
  g.save()
  g.translate(0, type * sin(t * 23) * 1.7)
  sheet(b, machineCase, 184, 167, 248, 177)
  gear(b, 389, 277, 20, t * 4, 12)
  gear(b, 381, 246, 15, (-t * 16) / 3 + 0.52, 9)
  const k = type * 38 * sin(t * 4)
  box(287 + k, 197, 22, 10, 3, vermilion, ink, 1.2)
  if (media) path([287, 228, 300, 236, 287, 244], cream, null)
  else glint(b, 292, 236, 12 + 1.2 * cos(t * 5) + level, cream)
  if (type) keys(b, t, type)
  else sheet(b, keys, 202, 256, 171, 53)
  g.restore()
}
function machineCase(b) {
  const { grad, path, stroke, tooth, oval, box, hatch } = b
  oval(323, 325, 104, 14, '#34473857')
  // iron body with a side hatch exposing a geared drive
  path(
    [257, 184, 370, 181, [393, 182, 399, 203], 420, 285, [425, 312, 404, 319], 339, 329, 225, 307],
    grad(314, 177, 390, 315, '#8da786', '#327260', '#164835', ink),
    ink,
    2.6,
  )
  tooth(330, 182, 91, 147, 210, '#faecb446')
  path(
    [362, 212, 382, 211, [394, 213, 397, 225], 412, 281, [416, 301, 400, 303], 352, 309],
    grad(382, 221, 402, 308, ink, coal, moss),
    ink,
    2,
  )
  stroke([397, 304, [414, 305, 415, 287, 410, 268]], '#bad1a5', 1.5)
  for (const x of [219, 331, 391]) box(x, x === 391 ? 306 : 318, 20, 14, 3, ink)
  // carriage
  box(235, 173, 153, 30, 11, grad(241, 174, 242, 198, '#a1a98e', '#14352e', '#50684e'), ink, 2)
  box(219, 176, 16, 24, 4, brass, ink, 2)
  box(384, 174, 18, 30, 6, grad(390, 174, 390, 203, cream, brass, '#9e5e2d'), ink, 2)
  for (let i = 0; i < 6; i++) stroke([387, 179 + i * 3.5, 398, 178 + i * 3.5], '#73512d', 1)
  path(
    [225, 198, [227, 184, 244, 185], 357, 183, [377, 181, 376, 203], 365, 290, 217, 294],
    grad(260, 181, 272, 292, paper, '#ecd5a4', '#bb9155'),
    ink,
    2.5,
  )
  tooth(216, 179, 169, 115, 210)
  box(238, 197, 120, 10, 4, ink)
  stroke([245, 200, 348, 199], '#789179', 1.1)
  // turquoise vitreous enamel hood
  path(
    [213, 268, 223, 227, [225, 215, 240, 215], 348, 213, [369, 212, 369, 227], 362, 278],
    grad(233, 210, 243, 274, '#98b894', moss, '#194d40', ink),
    ink,
    2.2,
  )
  tooth(215, 211, 153, 65, 186, '#f5ddb234')
  stroke([222, 242, 226, 225, [227, 219, 241, 219], 320, 217], '#bbddba', 2.1)
  stroke([225, 235, 229, 225, [229, 222, 240, 222]], cream, 1.3)
  for (const x of [244, 337])
    for (let i = 0; i < 3; i++) stroke([x + i * 4, 229, x + i * 4 - 2, 245], ink, 2.2)
  // star-shaped lamp or playback light
  oval(292, 236, 21, 17, brass, ink, 1.9)
  oval(292, 236, 17, 14, ink, cream, 1.2)
  // keyboard in perspective
  path(
    [218, 262, 361, 258, 375, 301, 374, 317, [371, 326, 358, 327], 204, 329, [190, 329, 191, 314], 193, 300],
    grad(204, 268, 214, 333, moss, '#32745e', '#143f34', ink),
    ink,
    2.3,
  )
  path(
    [
      193,
      301,
      217,
      262,
      [219, 258, 227, 258],
      355,
      256,
      [363, 256, 364, 263],
      375,
      301,
      [375, 312, 362, 313],
      203,
      315,
      [186, 315, 193, 301],
    ],
    '#77a383',
    ink,
    1.75,
  )
  path([201, 298, 223, 264, 358, 262, 367, 303, 199, 306], coal, ink, 1.35)
  stroke([204, 319, 359, 317], '#9db890', 1.4)
  hatch(336, 324, 11, 2, 0.02, 4)
}
function keys(b, t = 0, type = 0) {
  const { box, oval } = b
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 9; j++) {
      const x = 231 + 15.1 * j - i * (6 - 0.9 * j),
        y = 268 + 12.3 * i - 0.21 * j + type * (2 + 2 * sin(t * 20 - j * 3 + i * 8))
      oval(x, y + 3, 6 + i * 0.45, 4.14, '#a57a4b', ink, 1.15)
      oval(
        x,
        y,
        6 + i * 0.45,
        4.0,
        (j === 8 && i === 0) || (j === 0 && i === 1) ? '#e8744d' : cream,
        ink,
        1.03,
      )
    }
  }
  box(245, 300, 74, 9, 4, brass, ink, 1)
  box(245, 299, 74, 6, 3, cream, ink, 1)
}

function seal(b, x, y, r) {
  const { g, dot, stroke } = b
  dot(x + 1, y + 2, r, ink)
  dot(x, y, r, vermilion, '#793320', 1.3)
  dot(x, y, r * 0.72, null, '#fec877', 0.86)
  g.save()
  g.translate(x, y)
  g.scale(r / 11, r / 11)
  stroke([-4, 0.3, -1, 3.5, 5, -3.4], cream, 2.5)
  g.restore()
}

function envelope(b, x, y, size, angle) {
  const { g, path, box, grad, stroke, tooth } = b
  g.save()
  g.translate(x, y)
  g.rotate(angle)
  g.scale(size, size)
  box(-46, -28, 92, 56, 4, grad(-39, -27, -18, 29, '#f8eacc', '#e3c17d'), ink, 1.85)
  tooth(-46, -28, 92, 56)
  path([-45, 26, -4, -3, 5, -3, 45, 25], cream, '#97733c', 1.3)
  path([-45, -26, 44, -26, 7, 3, [-1, 10, -7, 3]], paper, '#93764a', 1.22)
  stroke([-44, -24, -6, 5, [0, 9, 8, 4], 43, -22], '#6c5435', 0.6)
  for (const x of [-44, 40])
    for (let i = 0; i < 6; i++)
      path(
        [x, -21 + i * 8, x + 4, -24 + i * 8, x + 4, -19 + i * 8, x, -16 + i * 8],
        i % 2 === 0 ? moss : vermilion,
        null,
      )
  seal(b, 0, 3, 9)
  g.restore()
}

function report(b, s) {
  const { g, grad, path, box, dot, stroke } = b
  const { t, media } = s
  if (media) {
    box(-48, -47, 96, 74, 3, ink)
    for (let i = 0; i < 9; i++) for (const y of [-44, 20]) box(-43 + 10 * i, y, 5, 4, 1, cream)
    g.save()
    box(-43, -36, 86, 52, 2, grad(0, -36, 0, 15, '#89ad9a', paper, '#ecc77d'))
    g.clip()
    dot(18 + 7 * cos(t), -18 + 5 * sin(t), 11, vermilion)
    for (let i = 0; i < 3; i++) {
      const x = 18 * sin(t + i * 1.4),
        y = i * 7
      path(
        [
          -65,
          20,
          -62,
          y - 22,
          [x - 32, y - 28, x - 6, y + 4, x + 26, y - 15],
          [52, y - 25, 69, y - 10],
          72,
          18,
        ],
        ['#679478', '#347360', ink][i],
        null,
      )
    }
    dot(0, -10, 13, '#183c32ab', paper, 1.25)
    path([-4, -17, 7, -10, -4, -3], paper, null)
    g.restore()
  } else {
    dot(-34, -42, 10, vermilion)
    box(-17, -49, 55, 5, 2, ink)
    box(-17, -39, 37, 3, 1, moss)
    stroke([-47, -25, 45, -26], '#ae8d53', 1)
    for (let i = 0; i < 5; i++) {
      const h = [10, 16, 24, 19, 34][i]
      box(-43 + i * 17, 25 - h, 12, h, 2, [moss, '#9eb288', ink, brass, vermilion][i])
    }
    stroke([-43, 6, -7, -13, 11, -6, 39, -26], ink, 2.2)
    stroke([31, -25, 40, -27, 39, -19], ink, 2.1)
  }
  for (let i = 0; i < 3; i++) box(-46, 34 + 6 * i, [62, 55, 34][i], 2.6, 1, '#537565')
  seal(b, 34, 41, 13)
}

// Two folded corners turn the sheet into a dart. The seam becomes the
// keel as the wings bank into the outgoing arc.
function paperFeed(b, s) {
  const { g, path, grad, tooth, stroke } = b
  const { u, t } = s
  const feed = soft(u, 0.57, 0.915)
  const fold = u < 0.32 ? soft(u, 0.032, 0.12) : 0
  const fly = u < 0.32 ? soft(u, 0.12, 0.32) : 0
  if (u >= 0.32 && feed === 0) return
  const y = u < 0.32 ? 0 : 133 * (1 - feed) + 0.8 * sin(60 * t) * (1 - feed)
  g.save()
  if (u > 0.32) {
    g.beginPath()
    g.rect(210, 10, 222, 176)
    g.clip()
  }
  if (fly > 0) {
    g.save()
    g.globalAlpha *= between(fly, 0, 0.22, 0.72, 1)
    const n = Math.floor(3 + 17 * fly)
    for (let i = 0; i < n; i++) {
      const v = i / 20
      const x = 283 + 145 * v,
        y = 132 - 74 * v + 17 * sin(v * 5.5)
      b.dot(x, y, 1.65 - 0.8 * v, i % 5 ? moss : vermilion)
    }
    for (let i = 0; i < 3; i++) {
      const x = 269 + i * 11,
        y = 109 + i * 16
      b.stroke([x, y, [x + 20, y + 4, x + 47, y - 8]], i === 1 ? vermilion : brass, 1.7 - i * 0.28)
    }
    g.restore()
  }
  g.translate(311 + 9 * fold + 142 * fly, 116 + y - 24 * fold - 61 * fly + 8 * sin(tau * fly))
  g.rotate(0.05 + fold * 1.08 - 0.34 * fly + 0.22 * sin(fly * tau))
  const scale = 1 - 0.56 * fly
  g.scale(scale, scale)
  g.globalAlpha *= 1 - soft(fly, 0.74, 0.99)
  const k = 1 - fold
  const w = 60 - 16 * fold,
    h = 63 - 12 * fold
  const shoulders = h * (1 - 2 * k)
  const shape = [-w, h, -w, shoulders, -w * k, -h, w * k, -h, w, shoulders, w, h, 0, h - 29 * fold]
  path(shape, grad(-53, -35, 27, 56, paper, cream, '#e9cc8f'), ink, 2)
  g.save()
  g.clip()
  tooth(-w, -h, 2 * w, 2 * h)
  g.globalAlpha *= 1 - soft(fold, 0, 0.9)
  report(b, s)
  g.restore()
  if (fold > 0) {
    g.globalAlpha *= soft(fold, 0, 0.52)
    for (const side of [-1, 1]) {
      path(
        [side * w, shoulders, side * w * k, -h, side * w * k * k, shoulders],
        grad(-21, 0, 37, 0, '#fff7db', '#d3a463', paper),
        '#936833',
        1.1,
      )
      path([side * w, h, 0, -h, side * 10 * fold, h - 27 * fold], side === 1 ? paper : '#ffedca', ink, 1.34)
      path(
        [side * 10 * fold, h - 27 * fold, 0, -h, 0, h + 3 * fold],
        side === 1 ? vermilion : '#a33b24',
        ink,
        0.9,
      )
    }
    stroke([0, -h, 0, h + 3 * fold], ink, 1.2)
  }
  g.restore()
}

// The near hand lifts the top letter, meets the slot and lets the rollers
// take over. The unprinted envelopes form the stack below it. No jump cut
// between the sealed envelope and the first corner of the printed sheet.
function letter(b, s) {
  const { g } = b
  const { t, u, type } = s
  const reach = soft(u, 0.202, 0.295)
  const carry = soft(u, 0.305, 0.461)
  const slot = soft(u, 0.46, 0.54)
  const release = soft(u, 0.482, 0.564)
  const replenish = soft(u, 0.54, 0.71)
  const lift = sin(carry * Math.PI)
  const x = mix(94, 304, carry),
    y = mix(335, 226, carry) - 39 * lift - 53 * slot
  envelope(b, 100, 339, 0.85, 0.09)
  if (replenish > 0) envelope(b, 100 - 6 * replenish, 339 - 4 * replenish, 0.85, 0.09 - 0.2 * replenish)
  if (slot < 1) {
    g.save()
    g.beginPath()
    g.rect(35, 201, 335, 181)
    g.clip()
    envelope(b, x, y, 0.85, -0.11 - 0.27 * lift + 0.1 * carry)
    g.restore()
  }
  if (slot > 0 && slot < 1) {
    for (let i = 0; i < 3; i++) {
      const a = i * 7
      b.stroke([247 + a, 205, 245 + a, 211 + 3 * sin(slot * Math.PI)], brass, 1.4)
    }
  }
  const uArm = reach * (1 - release)
  const ex = 157 - 74 * uArm * (1 - carry) + 23 * uArm * carry
  const ey = 288 + 8 * uArm * (1 - carry) - 38 * uArm * carry - 6 * type
  const tx = mix(217 + type * 18 * sin(4 * t), x - 28, uArm)
  const ty = mix(278 + type * 8 * cos(t * 14), Math.max(214, y + 10), uArm)
  arm(b, 122, 252, ex, ey, tx, ty, -0.2 + 0.61 * uArm * (1 - carry) - 0.16 * lift)
}
export function drawWorkshopPicture(g, { time = 0, level = 0, still = false, variant = 'agent' } = {}) {
  // Leave the first half second for the illustration to be revealed.
  const clock = still || !Number.isFinite(time) ? 0 : time
  const u = ((((clock - 0.394) % 5.2) + 5.2) % 5.2) / 5.2
  const t = tau * u
  const type = between(u, 0.53, 0.62, 0.88, 0.96)
  const joy = between(u, 0.07, 0.14, 0.21, 0.28)
  const look = 0.37 - 1.1 * between(u, 0.205, 0.289, 0.313, 0.425)
  const s = {
    u,
    t,
    type,
    joy,
    look,
    media: variant === 'media',
    level: still || !Number.isFinite(level) ? 0 : clamp(level),
  }
  const b = brushes(g)
  g.save()
  g.beginPath()
  g.rect(0, 0, 480, 400)
  g.clip()
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.setLineDash([])
  try {
    backdrop(b, t)
    sprig(b, 102, 302, -0.67, 1.15, t)
    sprig(b, 404, 302, 0.45, 1.15, t)
    robotBody(b, t)
    paperFeed(b, s)
    machine(b, s)
    arm(b, 200, 245, 228, 249, 281 + type * 21 * sin(3 * t), 264 - 8 * type * cos(t * 14), -0.3)
    robotHead(b, s)
    letter(b, s)
  } finally {
    g.restore()
  }
}
