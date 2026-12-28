// A vintage glass nursery. The sprig, sun and filament share a local clock.
const { PI, sin, cos } = Math
const TAU = 2 * PI
const ink = '#16382f',
  night = '#102d29',
  jade = '#29705d',
  celadon = '#9db797',
  red = '#c63c21',
  paper = '#fff2c7',
  gold = '#e0ac51',
  umber = '#613b26'
function atelier(g) {
  g.lineCap = g.lineJoin = 'round'
  g.setLineDash([])
  function paint(c, s, w) {
    if (c) {
      g.fillStyle = c
      g.fill()
    }
    if (s) {
      g.strokeStyle = s
      g.lineWidth = w
      g.stroke()
    }
  }
  function p(a, c, s = ink, w = 1.4) {
    g.beginPath()
    g.moveTo(a[0], a[1])
    for (let i = 2; i < a.length; i++) {
      const b = a[i]
      if (typeof b === 'number') g.lineTo(b, a[++i])
      else if (b.length === 4) g.quadraticCurveTo(...b)
      else g.bezierCurveTo(...b)
    }
    if (c) g.closePath()
    paint(c, s, w)
  }
  const line = (a, c, w) => p(a, null, c, w)
  function circle(x, y, r, c, s, w = 1.35) {
    g.beginPath()
    g.arc(x, y, r, 0, TAU)
    paint(c, s, w)
  }
  function oval(x, y, a, b, ang, c, s, w = 1.35) {
    g.beginPath()
    g.ellipse(x, y, a, b, ang, 0, TAU)
    paint(c, s, w)
  }
  function grad(x, y, u, v, ...colors) {
    const a = g.createLinearGradient(x, y, u, v)
    colors.forEach((c, i) => a.addColorStop(i / (colors.length - 1), c))
    return a
  }
  function star(x, y, r, c) {
    p(
      [
        x,
        y - r * 1.47,
        [x + 1, y - 1, x + r, y],
        [x + 1, y + 1, x, y + r * 1.47],
        [x - 1, y + 1, x - r, y],
        [x - 1, y - 1, x, y - r * 1.47],
      ],
      c,
      null,
    )
  }
  function stipple(size, n) {
    g.beginPath()
    for (let j = 0; j < n; j++) {
      const d = size * Math.sqrt(((j + 1) * 0.53841) % 1),
        a = j * 2.399
      g.rect(cos(a) * d, sin(a) * d, 0.76 + 0.45 * cos(j * 7), 0.87 + 0.5 * cos(j * 17))
    }
    g.fillStyle = '#ffffc94c'
    g.fill()
  }
  return { g, p, line, circle, oval, grad, star, stipple }
}
const smooth = (x, a, b) => {
  const p = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return p * p * (3 - 2 * p)
}
function bloom(b, x, y, k, t) {
  const { g, oval, circle, line } = b
  g.save()
  g.translate(x, y)
  g.scale(k, k)
  g.rotate(t)
  for (let i = 0; i < 5; i++) {
    g.rotate(TAU / 5)
    oval(0, -7, 5.8, 7.8, 0, i % 2 ? '#ef763e' : '#c14724', '#8e2816', 0.9)
    line([0, -10, 0, -3], paper, 0.8)
  }
  circle(0, 0, 4.3, gold, umber, 0.7)
  circle(-0.8, -1.8, 1.6, paper)
  g.restore()
}
function leaf(b, x, y, a, len, t) {
  const { g, p, line, grad } = b
  g.save()
  g.translate(x, y)
  g.rotate(a + 0.11 * sin(3 * t + x))
  g.scale(len / 42, len / 42)
  p(
    [0, 1, [-16, -12, -9, -28, 1, -44], [13, -28, 13, -9, 0, 1]],
    grad(-9, -3, 13, -19, night, jade, '#a7bc7d'),
    ink,
    1.3,
  )
  line([0, 2, [2, -19, 1, -39]], '#e1d690', 1)
  for (let i = 0; i < 4; i++) line([-6, -13 - i * 5, 0, -8 - i * 5, 6, -15 - i * 5], '#f5edac89', 0.65)
  g.restore()
}
function sapling(b, t, growth) {
  const { g, p, line, grad } = b
  g.save()
  g.translate(0, 241)
  // Tapered trunk and offshoots open from the same root. The terminal
  // buds follow the moving end of the branch rather than a fixed pin.
  g.scale(0.33 + 0.67 * growth, 0.29 + 0.71 * growth)
  g.rotate(0.021 * sin(2 * t))
  p(
    [
      -23,
      6,
      [12, -19, -38, -36, -9, -79],
      [16, -110, -17, -129, 3, -156],
      [-6, -113, 24, -108, 0, -72],
      [-14, -40, 19, -18, 23, 6],
    ],
    grad(-14, 0, 14, 0, ink, umber, '#c78d42', night),
    ink,
    1.9,
  )
  line([-11, 3, [9, -22, -28, -36, -6, -72], [11, -101, -2, -108, 0, -123]], '#f3c876', 1.2)
  for (const [index, [x, y, twig, tip, angle]] of [
    [-9, -48, -72, -84, -1.5],
    [2, -83, 64, -126, 1.1],
    [-11, -72, -57, -123, -0.79],
    [0, -29, 75, -65, 1.3],
    [1, -110, 7, -156, 0.17],
  ].entries()) {
    g.save()
    g.translate(x, y)
    const k = 0.07 + 0.93 * smooth(growth, 0.05 + index * 0.1, 0.72 + index * 0.07)
    g.scale(k, k)
    g.rotate(0.041 * sin(2 * t + index))
    const dx = twig - x,
      dy = tip - y,
      s = dx < 0 ? -1 : 1
    p(
      [
        -s * 3,
        0,
        [dx * 0.56, dy * 0.82, dx * 0.8, dy * 0.31, dx, dy],
        [dx * 0.78, dy * 0.45, dx * 0.55, dy * 0.98, s * 3, -6],
      ],
      umber,
      ink,
      1.2,
    )
    const size = 30 + 6 * sin(index * 4 + t * 2)
    leaf(b, dx, dy, angle, size, t)
    leaf(b, dx * 0.73, dy * 0.57, 0.21 * s, size * 0.82, t)
    leaf(b, dx * 0.61, dy * 0.53, 1.97 * s, size * 0.87, t)
    leaf(b, dx, dy, angle - s * 0.81, size * 0.6, t)
    const petals = smooth(growth, 0.55 + index * 0.065, 0.82 + index * 0.041)
    if (petals > 0) bloom(b, dx, dy, petals * (0.84 + 0.088 * cos(index * 4 + t * 2)), 0.14 * sin(index + t))
    g.restore()
  }
  g.restore()
}
function bulb(b, t, light, growth) {
  const { g, p, circle, grad, line, stipple, star } = b
  const shell = [
    -56,
    288,
    [-58, 238, -127, 222, -127, 148],
    [-127, 73, -68, 28, 0, 28],
    [70, 28, 127, 79, 127, 148],
    [127, 222, 58, 238, 56, 288],
  ]
  p(shell, grad(-131, 0, 128, 0, ink, '#83a894', celadon, '#e6d5a4', celadon, '#7ca18d', ink), ink, 3.7)
  g.save()
  g.clip()
  g.save()
  g.globalAlpha *= 0.22 + 0.78 * light
  const glow = g.createRadialGradient(0, 144, 3, 0, 144, 152)
  glow.addColorStop(0, '#fffbe4')
  glow.addColorStop(0.59, '#ffeb98')
  glow.addColorStop(0.78, '#f5aa56b6')
  glow.addColorStop(1, '#f5973a00')
  circle(0, 144, 151, glow)
  g.restore()
  circle(43, 140 - 39 * growth, 28, grad(0, 75, 0, 135, red, '#f9a94f'))
  for (let j = 0; j < 3; j++) {
    const pts = [-150, 300]
    for (let i = -145; i < 146; i += 2) {
      const x = i + sin(t) * (3 + j * 5)
      const y =
        156 +
        24 * j +
        15 * sin(x * 0.06 + j) -
        14 * cos(x * 0.097 + j * 5) +
        2 * sin(i * 0.77) +
        sin(i * 2.17)
      pts.push(i, y)
    }
    p(
      [...pts, 150, 300],
      grad(
        0,
        119 + j * 30,
        0,
        230 + j * 24,
        ['#8eae86', '#5d8d77', '#244c42'][j],
        [paper, '#b5c29d', night][j],
      ),
      null,
    )
  }
  for (let j = 0; j < 7; j++) {
    const x = -70 + 14 * j + 10 * sin(2 * t + j)
    line([x, 202 + 4 * j, x + 33 + 11 * sin(j), 201 + 4 * j], '#f4dda670', 1.2)
  }
  g.save()
  g.translate(0, 154)
  stipple(135, 610)
  g.restore()
  for (const s of [-1, 1]) {
    g.save()
    g.scale(s, 1)
    const root = [5, 235, [33, 217, 42, 253, 15, 260], 15, 289]
    line(root, umber, 6)
    line(root, gold, 3.7)
    line(root, paper, 1.2)
    g.restore()
  }
  sapling(b, t, growth)
  leaf(b, 0, 243, 1.2, 30 + 2 * sin(3 * t), t)
  leaf(b, 0, 243, -1.2, 25, t)
  b.oval(0, 244, 17, 4, 0, gold, umber)
  for (let j = 0; j < 19; j++) {
    const k = ((t / TAU) * 2 + j * 0.381) % 1,
      x = sin(j * 77 + 2 * k) * k * 112
    g.save()
    g.globalAlpha *= sin(k * PI)
    star(x, 247 - 165 * k, (4 + 2 * cos(j)) * light + 1, j % 2 ? paper : '#ffe07a')
    g.restore()
  }
  p([-119, 148, [-119, 87, -64, 41, -29, 43], [-77, 66, -96, 83, -119, 148]], '#ffffe5ca', null)
  p([91, 202, [120, 167, 114, 121, 110, 104], [134, 156, 99, 209, 70, 220]], '#fffce59c', null)
  line([-111, 166, [-106, 185, -92, 198]], paper, 4)
  line([-101, 187, -93, 198], paper, 2)
  line([64, 54, [97, 70, 105, 93]], paper, 3)
  g.save()
  g.translate(0, 147)
  g.scale(0.953, 0.95)
  g.translate(0, -147)
  line(shell, '#fff5cbba', 1.7)
  g.restore()
  g.restore()
}
function cap(b) {
  const { g, p, oval, grad, line, circle } = b
  const brass = grad(-60, 0, 60, 0, umber, gold, paper, '#b37730', gold, '#ffe694', umber)
  oval(0, 356, 27, 16, 0, ink, night, 2.4)
  p([-56, 283, [-45, 333, -40, 357, -28, 358], [2, 362, 42, 360, 42, 345], 56, 283], brass, ink, 2.6)
  for (let j = 0; j < 4; j++) {
    const w = 51 - j * 3,
      y = 300 + j * 14
    p(
      [-w, y + 3, [-w - 6, y + 9, -w + 2, y + 14], [13, y + 11, w, y + 5], [w + 5, y - 1, w - 2, y - 6]],
      brass,
      umber,
      1.9,
    )
    line([-w + 4, y + 12, w - 1, y + 4], ink, 1.3)
  }
  p(
    [-61, 267, [-17, 273, 17, 273, 61, 267], 57, 298, [0, 310, -57, 298]],
    grad(0, 265, 0, 300, jade, night, ink),
    ink,
    2.7,
  )
  for (let j = -4; j <= 4; j++) {
    const x = 12 * j,
      y = 289 - 0.00136 * x * x
    p([x, y - 9, x + 3.7, y, x, y + 7, x - 3.7, y], gold, umber, 0.8)
    circle(x, y, 1.45, paper)
  }
  for (const y of [267, 296])
    p(
      [-58, y, [-67, y + 2, -60, y + 8], [0, y + 16, 60, y + 8], [66, y + 1, 58, y], [0, y + 8, -58, y]],
      brass,
      ink,
      1.8,
    )
}
export function drawSparkPicture(g, { time = 0, still = false, level = 0 } = {}) {
  g.save()
  const phase = still ? 3.25 : ((((time % 8) + 8) % 8) * TAU) / 8
  const b = atelier(g),
    { star, circle, oval, p } = b
  const growth = smooth(phase, 0, 1.99) - smooth(phase, 5.16, TAU)
  const light = Math.min(1, 0.23 + 0.57 * growth + 0.15 * sin(phase * 4) + 0.17 * (still ? 0 : level))
  g.translate(240, 0)
  for (let j = 0; j < 6; j++) oval(0, 377, 74 + j * 8, 3 + j * 0.91, 0, '#17332d12')
  g.translate(0, 4 * sin(phase * 2))
  g.save()
  g.translate(0, 154)
  g.scale(1, 0.73)
  const halo = g.createRadialGradient(0, 0, 85, 0, 0, 200)
  halo.addColorStop(0, '#fab93b9b')
  halo.addColorStop(1, '#ffc33d00')
  g.save()
  g.globalAlpha *= light
  circle(0, 0, 200, halo)
  g.restore()
  g.restore()
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const theta = -0.8 + 0.314 * i
      g.save()
      g.translate(0, 152)
      g.rotate(s * theta)
      g.scale(s, 1)
      const length = 16 + 21 * light + 10 * cos(phase * 4 + i)
      p([140, -1, 148, -3, 139 + length, 0, 146, 2], i % 3 ? gold : red, umber, 0.77)
      g.restore()
    }
    for (let i = 0; i < 32; i++) {
      const a = 0.84 * i,
        d = 179 + 32 * sin(i * 3.82)
      const x = s * (46 + Math.abs(cos(a)) * (d - 35)),
        y = 173 + (151 + 11 * sin(i * 23)) * sin(a) + 6 * sin(phase * 3 + i)
      if (i % 8 === 0) star(x, y, 7 + 5 * cos(i + phase * 3), i % 3 ? gold : jade)
      else circle(x, y, 1 + 0.75 * sin(i * 2), i % 2 ? gold : jade)
    }
  }
  bulb(b, phase, light, growth)
  cap(b)
  star(-92, 66, 8 + 6 * light, paper)
  g.restore()
}
