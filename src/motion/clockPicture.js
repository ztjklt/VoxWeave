// A pocket watch with an open escapement and a small travelling compass.
// Gear teeth, links and hands all follow the same periodic local clock.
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
  function metal(r) {
    return grad(
      -r * 0.52,
      -r,
      r * 0.73,
      r,
      umber,
      gold,
      '#fff5b8',
      '#985725',
      gold,
      '#fff0a5',
      '#874721',
      gold,
      '#ffd884',
      umber,
    )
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
  return { g, p, line, circle, oval, grad, metal, star, stipple }
}
function linkChain(b, phase) {
  const { g, oval, line } = b
  // March links at fixed spacing along the silk cord so the return curve
  // doesn't bunch up when the watch rocks.
  const points = []
  const lift = sin(2 * phase),
    shift = cos(2 * phase)
  const anchors = [
    [122, 48],
    [134 + 3 * lift, 29 + 3 * shift],
    [175, 26 + 5 * lift],
    [238 + 9 * lift, 45 + 13 * shift],
    [302 + 13 * shift, 29 + 7 * lift],
    [353 + 3 * lift, 58 - 12 * shift],
    [318 - 5 * lift, 84 - 10 * shift],
    [341, 39 + 5 * lift],
    [392 - 13 * shift, 38 + 8 * lift],
    [415 + 11 * lift, 104 - 9 * shift],
    [411, 119],
  ]
  let d = 0
  for (let j = 0; j < 256; j++) {
    const segment = Math.floor(j / 32),
      t = (j % 32) / 32
    const coordinate = (axis) => {
      const a = anchors[segment][axis],
        b = anchors[segment + 1][axis]
      const c = anchors[segment + 2][axis],
        d = anchors[segment + 3][axis]
      return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
    }
    const x = coordinate(0),
      y = coordinate(1)
    const last = points.at(-1)
    if (last) d += Math.hypot(x - last.x, y - last.y)
    points.push({ x, y, d })
  }
  let next = 0,
    i = 0
  for (let j = 1; j < points.length; j++) {
    const pt = points[j],
      prev = points[j - 1]
    if (pt.d < next) continue
    next += 11
    const a = Math.atan2(pt.y - prev.y, pt.x - prev.x)
    const ry = i++ % 2 ? 2.1 : 4.7
    oval(pt.x, pt.y, 8, ry, a, null, umber, 4.6)
    oval(pt.x, pt.y, 8, ry, a, null, gold, 2.75)
    oval(pt.x - 0.5, pt.y - 0.56, 8, ry, a, null, paper, 0.77)
  }
  const { x, y } = points.at(-1)
  g.save()
  g.translate(x, y)
  g.rotate(-0.16 + 0.3 * sin(2 * phase))
  line([0, -6, 0, 44], umber, 4)
  oval(0, 0, 8, 11, 0, jade, umber)
  oval(0, 16, 10, 11, 0, red, umber)
  line([-9, 11, 9, 11], gold, 3)
  line([-9, 20, 9, 20], gold, 3)
  for (let j = -5; j <= 5; j++) {
    line(
      [0, 22, [j * 2, 31, j * 1.6 + sin(j * 4) * 3, 61 + 4 * cos(j * 3)]],
      j % 2 ? '#8f2a17' : '#e44e23',
      2.7,
    )
  }
  g.restore()
}
function rim(b, r) {
  const { g, circle, metal } = b
  const brass = metal(r)
  circle(0, 0, r, brass, night, 2.65)
  circle(0, 0, r - 3, null, '#fff1af', 1.4)
  circle(0, 0, r - 5, null, umber, 1.2)
  g.save()
  g.beginPath()
  const count = r > 110 ? 146 : 101
  for (let j = 0; j < count; j++) {
    g.rotate(TAU / count)
    g.moveTo(-1, -r + 6)
    g.lineTo(0.3, -r + 10)
  }
  g.lineWidth = 1.24
  g.strokeStyle = '#6e411fdf'
  g.stroke()
  g.restore()
  circle(0, 0, r - 10, night, umber, 1.65)
  circle(0, 0, r - 13, brass, paper, 0.8)
  circle(0, 0, r - 17, ink, night, 2)
}
function wheel(b, x, y, r, teeth, angle) {
  const { g, circle, p, line, metal } = b
  g.save()
  g.translate(x, y)
  const brass = metal(r)
  g.rotate(angle)
  const pts = []
  for (let i = 0; i < teeth; i++) {
    for (const [offset, dr] of [
      [-0.5, -2.5],
      [-0.3, -2.5],
      [-0.2, 1.5],
      [0.2, 1.5],
      [0.3, -2.5],
    ]) {
      const a = ((i + offset) * TAU) / teeth
      pts.push((r + dr) * cos(a), (r + dr) * sin(a))
    }
  }
  p(pts, brass, umber, 0.94)
  circle(0, 0, r - 5, night, umber)
  for (let i = 0; i < 6; i++) {
    g.rotate(PI / 3)
    line([0, 0, 0, 6 - r], gold, 3.1)
    line([1, 0, 1, 6 - r], paper, 0.91)
  }
  circle(0, 0, 6, brass, umber)
  circle(0, 0, 3, red, umber)
  line([-1, -1, 2, 1], paper, 1.61)
  g.restore()
}
function watchFace(b, phase, level) {
  const { g, p, line, circle, grad, metal, stipple, star } = b
  const brass = metal(128)
  circle(0, 0, 126, grad(-83, -95, 41, 115, '#3b806e', '#1b5246', '#164337', night), gold, 1.6)
  stipple(126, 500)
  g.save()
  circle(0, 0, 97, null, null)
  g.clip()
  circle(-26, -56 + 4 * cos(phase), 21, grad(0, -85, 0, -42, '#ed7641', '#dc4e24'))
  for (let layer = 0; layer < 3; layer++) {
    const pts = [-100, 100]
    for (let j = -100; j <= 100; j += 1.85) {
      const x = j + sin(phase) * 5 * layer
      const y =
        -33 +
        layer * 24 +
        11 * cos(x * 0.112 + layer * 6) +
        9 * sin(x * 0.044 + layer * 9) +
        2 * sin(x * 1.72) +
        sin(x * 2.26)
      pts.push(j, y)
    }
    p(
      [...pts, 102, 100],
      grad(
        0,
        -53 + layer * 26,
        0,
        42 + layer * 26,
        [celadon, '#558779', '#214e4b'][layer],
        [jade, ink, night][layer],
      ),
      null,
    )
  }
  for (let j = 0; j < 8; j++) {
    const x = -63 + (j % 3) * 34 + 6 * sin(phase + j)
    line([x, 6 + j * 3, x + 22 + 8 * sin(j * 3), 6 + j * 3], '#e3d19488', 0.82)
  }
  for (let j = 0; j < 3; j++) {
    const x = 10 + 9 * j + 25 * sin(phase),
      y = -65 - j * 6 + 4 * cos(phase * 2 + j)
    const h = 2.8 * sin(phase * 10 + j)
    line([x - 5, y + h, [x - 3, y - 2, x, y + 1], [x + 3, y - 1, x + 5, y + h]], night, 1.6)
  }
  // Open heart, with gears in mesh on a shared pitch circle.
  const cut = [
    -71,
    60,
    [-75, 27, -35, 30, -15, 40],
    [11, 54, 39, 21, 63, 38],
    [79, 50, 50, 103, 0, 100],
    [-27, 99, -65, 93, -71, 60],
  ]
  p(cut, night, gold, 2)
  g.save()
  g.clip()
  wheel(b, -39, 58, 23, 16, 2 * phase)
  wheel(b, 0, 78, 21, 16, -2 * phase + 0.2)
  wheel(b, 38, 59, 22, 16, 2 * phase)
  g.restore()
  g.restore()
  circle(0, 0, 98, null, gold, 1.35)
  circle(0, 0, 101, null, '#fff4bd74', 0.79)
  g.save()
  for (let j = 0; j < 60; j++) {
    g.rotate(TAU / 60)
    if (j % 5 === 4) {
      const cardinal = j % 15 === 14
      const w = cardinal ? 5.5 : 3.5
      p([-w, -114, 0, -123, w, -114, 0, cardinal ? -102 : -106], brass, umber, 0.8)
      line([0, -120, 0, -110], paper, 1.67)
    } else line([0, -120, 0, -114], ivoryColor(j), 1.51)
  }
  g.restore()
  // Shadows, hands and counterweights pivot about the same jewel.
  for (const [a, l, w, c] of [
    [-1.04 + phase, 68, 8, gold],
    [0.72 + 3 * phase, 92, 6, ivoryColor(1)],
  ]) {
    g.save()
    g.rotate(a)
    const hand = [-3, 18, -3, -0.48 * l, -w, -0.66 * l, 0, -l, w, -0.66 * l, 3, -0.48 * l, 3, 18]
    g.save()
    g.translate(1, 4)
    p(hand, '#00000062', null)
    g.restore()
    p(hand, c, night, 1.6)
    line([0, -15, 0, -l * 0.81], umber, 1.3)
    circle(0, -0.66 * l, 2, red)
    g.restore()
  }
  g.save()
  g.rotate(phase * 7 + PI * 0.85)
  line([0, 33, 0, -106], night, 3.6)
  line([0, 33, 0, -106], '#ff5c2a', 2.3)
  circle(0, 30, 5, night, '#f46d44', 2.2)
  g.restore()
  circle(0, 0, 10 + level, brass, night, 2.5)
  circle(0, 0, 5, red, umber)
  circle(-1, -2, 1.75, paper)
  // A thin reflected edge slides across the curved glass.
  const a = phase * 2
  p(
    [-114, -33, [-109, -76, -70, -120, -16 + 17 * sin(a), -119], [-66, -101, -91, -74, -114, -33]],
    '#fff8d448',
    null,
  )
  star(-94 + 9 * cos(a), -99 - 8 * cos(a), 9 + 4 * sin(a * 3), paper)
}
const ivoryColor = (n) => (n % 2 ? paper : '#ffda85')
function compass(b, phase) {
  const { g, p, line, circle, grad, metal, stipple, star } = b
  const brass = metal(90)
  circle(-17, 4, 95, '#0c201f2a')
  circle(0, 5, 92, brass, night, 2)
  rim(b, 92)
  circle(0, 0, 74, grad(-36, -75, 39, 69, '#dcb373', '#fff6dc', paper, '#d3af6f'), umber, 1.8)
  stipple(73, 240)
  g.save()
  for (let j = 0; j < 64; j++) {
    g.rotate(PI / 32)
    if (j % 8 === 7) {
      p([0, -71, -4, -65, 0, -58, 4, -65], j === 63 ? red : jade, ink, 1)
    } else line([0, -71, 0, j % 4 === 3 ? -63 : -67], umber, 1.15)
  }
  g.restore()
  circle(0, 0, 57, null, umber, 1.1)
  circle(0, 0, 41, null, '#936931ae', 0.94)
  g.save()
  for (let j = 0; j < 8; j++) {
    g.rotate(PI / 4)
    const h = j % 2 ? 54 : 37
    p([0, 0, -8, -8, 0, -h, 8, -8], j % 2 ? ink : gold, umber, 1)
    p([0, 0, 8, -8, 0, -h], j % 2 ? celadon : paper, ink, 0.66)
  }
  g.restore()
  const a = 0.44 + 0.36 * sin(3 * phase) + 0.17 * cos(7 * phase)
  g.save()
  g.rotate(a)
  p([0, -66, 11, 0, 0, 66, -11, 0], red, ink, 2.1)
  p([0, -66, 11, 0, 0, 0], '#ed7e46', umber, 0.9)
  p([0, 66, 11, 0, -11, 0], jade, ink, 1.4)
  p([0, 66, -11, 0, 0, 0], ink, null)
  g.restore()
  circle(0, 0, 10, brass, night, 1.9)
  circle(0, 0, 5, ink, umber)
  line([-2, -2, 2, 2], gold, 1.6)
  star(61, -62, 6 + 4 * cos(phase * 5), paper)
}
export function drawClockPicture(g, { time = 0, still = false, level = 0 } = {}) {
  g.save()
  const phase = still ? 0 : ((((time % 12) + 12) % 12) * TAU) / 12
  const b = atelier(g),
    { circle, oval, line, p, metal, grad, star } = b
  for (let j = 0; j < 7; j++) oval(237, 352, 188 - j * 16, 23 - j * 2, 0, '#1228200d')
  for (let i = 1; i < 65; i++) {
    const a = 2.4 * i
    const x = 238 + (188 + 31 * sin(i * 32)) * cos(a),
      y = 191 + (157 + 19 * sin(i * 11)) * sin(a) + 7 * sin(phase + i)
    if (i % 7 === 0) star(x, y, 6 + 3 * sin(phase * 6 + i), gold)
    else circle(x, y, 1.3, i % 3 ? jade : gold)
  }
  linkChain(b, phase)
  g.save()
  g.translate(194, 208 + 3 * cos(phase * 2))
  g.rotate(-0.31 + 0.02 * sin(phase * 2))
  const brass = metal(148)
  circle(0, -171, 23, null, umber, 10)
  circle(0, -171, 23, null, gold, 7)
  circle(0, -171, 23, null, paper, 1.6)
  p([-15, -141, -11, -163, 11, -163, 15, -141], brass, ink, 2)
  oval(0, -164, 18, 8, 0, grad(-16, 0, 16, 0, umber, gold, paper, gold, umber), ink, 2.1)
  for (let i = -14; i <= 14; i += 4) line([i, -169, i, -160], umber, 1.3)
  circle(-3, 6, 147, brass, ink, 2.4)
  rim(b, 146)
  watchFace(b, phase, still ? 0 : level)
  g.restore()
  g.save()
  g.translate(348, 277 + 2 * sin(phase * 2))
  g.rotate(0.15 + 0.025 * cos(phase * 3))
  compass(b, phase)
  g.restore()
  g.restore()
}
