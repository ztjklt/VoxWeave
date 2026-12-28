// A moving landscape for a 480 × 400 opening in the paper. Every stroke
// depends only on the local performance clock. Pausing, revisiting and
// printing the picture therefore use exactly the same geometry.
const { PI, sin, cos, pow, abs } = Math
const full = 2 * PI
const ink = '#153b36'
const umber = '#824427'
const ivory = '#fff2ca'
const clamp = (v) => Math.max(0, Math.min(1, v))
function seed(n) {
  return () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296
}
function profile(points) {
  // Break each ridge into successively smaller, non-periodic facets.
  const next = seed(points[1][1])
  const line = []
  function split(x, y, u, v) {
    if (u - x < 3) {
      line.push([x, y])
      return
    }
    const a = 0.38 + next() * 0.24,
      b = x + (u - x) * a
    const c = y + (v - y) * a + (next() - 0.5) * Math.hypot(u - x, v - y) * 0.41
    split(x, y, b, c)
    split(b, c, u, v)
  }
  for (let i = 1; i < points.length; i++) split(...points[i - 1], ...points[i])
  return line
}
const ridges = [
  profile([
    [-30, 161],
    [88, 140],
    [146, 172],
    [198, 109],
    [205, 112],
    [214, 106],
    [253, 149],
    [275, 137],
    [302, 159],
    [340, 115],
    [368, 125],
    [394, 84],
    [414, 96],
    [441, 144],
    [525, 95],
  ]),
  profile([
    [-30, 122],
    [31, 156],
    [60, 105],
    [92, 115],
    [107, 138],
    [136, 88],
    [150, 78],
    [154, 95],
    [159, 91],
    [174, 122],
    [200, 140],
    [214, 176],
    [242, 154],
    [261, 165],
    [285, 208],
    [337, 185],
    [362, 158],
    [375, 175],
    [394, 130],
    [402, 139],
    [430, 82],
    [482, 101],
    [525, 142],
  ]),
  profile([
    [-30, 160],
    [33, 89],
    [42, 111],
    [51, 113],
    [82, 155],
    [100, 129],
    [111, 150],
    [121, 147],
    [139, 172],
    [148, 167],
    [171, 193],
    [226, 217],
    [279, 222],
    [300, 210],
    [323, 170],
    [338, 163],
    [356, 185],
    [388, 172],
    [424, 162],
    [459, 109],
    [480, 89],
    [525, 128],
  ]),
  profile([
    [-30, 145],
    [38, 139],
    [50, 142],
    [66, 161],
    [83, 168],
    [101, 177],
    [116, 192],
    [135, 193],
    [151, 202],
    [174, 199],
    [200, 216],
    [274, 226],
    [331, 195],
    [341, 197],
    [393, 191],
    [436, 157],
    [495, 153],
    [525, 158],
  ]),
]
const next = seed(1287)
const samples = Array.from({ length: 410 }, () => [next(), next(), next(), next()])
function trace(g, points) {
  g.beginPath()
  g.moveTo(...points[0])
  for (let i = 1; i < points.length; i++) {
    const a = points[i]
    if (a.length === 2) g.lineTo(...a)
    else if (a.length === 4) g.quadraticCurveTo(...a)
    else g.bezierCurveTo(...a)
  }
}
function blob(g, c, ...points) {
  trace(g, points)
  g.fillStyle = c
  g.fill()
}
function line(g, c, w, ...points) {
  trace(g, points)
  g.strokeStyle = c
  g.lineWidth = w
  g.stroke()
}
function ellipse(g, c, x, y, w, h = w, angle = 0) {
  g.beginPath()
  g.ellipse(x, y, w, h, angle, 0, full)
  g.fillStyle = c
  g.fill()
}
function grad(g, y0, y1, ...colors) {
  const v = g.createLinearGradient(0, y0, 0, y1)
  colors.forEach((color, i) => v.addColorStop(i / (colors.length - 1), color))
  return v
}
// A dry, imperfect edge where the ink ran out near the edge of the plate.
function rim(a) {
  const rounded = (x) => Math.sign(x) * pow(abs(x), 0.87)
  const rag =
    1 +
    0.014 * sin(3 * a) +
    0.024 * cos(5 * a) +
    0.004 * sin(15 * a) +
    0.002 * cos(122 * a) +
    0.0025 * sin(270 * a)
  return [241 + 212 * rounded(cos(a)) * rag, 198 + 179 * rounded(sin(a)) * rag]
}
const edge = Array.from({ length: 810 }, (_, i) => rim((full * i) / 809))
function border(g) {
  g.save()
  g.translate(240, 199)
  g.rotate(0.065)
  for (let i = 0; i < 5; i++) {
    g.beginPath()
    g.ellipse(0, 0, 215 + i * 2, 181 + i * 1.5, 0, i === 4 ? 3.1 : 0.05 + i * 0.09, full - i * 0.22)
    g.strokeStyle = ['#c3995d88', '#3c796441', '#c59952a8', '#b8844133', '#b8844155'][i]
    g.lineWidth = i === 2 ? 1 : 0.55
    g.stroke()
  }
  g.restore()
  for (let i = 0; i < 95; i++) {
    const [a, b, c, d] = samples[i]
    const [x, y] = rim(full * a)
    const s = 1 + 0.12 * b
    ellipse(
      g,
      d > 0.5 ? '#af704684' : '#3a746260',
      241 + (x - 241) * s,
      198 + (y - 198) * s,
      0.26 + pow(c, 5) * 1.75,
      0.28 + c * c,
      0.8 - a * full,
    )
  }
}
function sky(g, t) {
  g.fillStyle = grad(g, 12, 203, '#7eb4a4', '#d1dabb', '#ffe7b6', '#eed8a3')
  g.fillRect(0, 0, 480, 232)
  const y = 103 + 2.7 * cos(0.48 * t)
  const glow = g.createRadialGradient(274, y, 25, 274, y, 144)
  glow.addColorStop(0, '#ffe0a8ef')
  glow.addColorStop(1, '#ffe4a200')
  g.fillStyle = glow
  g.fillRect(115, 0, 324, 218)
  ellipse(g, grad(g, y - 58, y + 56, '#b82e19', '#e45826', '#f69843'), 274, y, 56.4)
  ellipse(g, '#d857302d', 273, y + 1.5, 56.9)
  for (let k = 0; k < 17; k++) {
    const off = k * 2.4 + 10,
      width = Math.sqrt(56 * 56 - off * off)
    line(g, '#ffd17b8c', 0.2 + k * 0.058, [274 - width, y + off], [274 + width, y + off + 0.35])
  }
  for (const [ox, oy, scale] of [
    [82, 85, 1],
    [198, 125, 0.72],
    [371, 70, 0.91],
    [395, 112, 1.08],
    [96, 61, 0.52],
  ]) {
    const x = ox + sin(t * 0.32 + oy * 0.08) * 34
    g.save()
    g.translate(x, oy)
    g.scale(scale, scale)
    blob(
      g,
      '#fff6d8ac',
      [-108, 2],
      [-93, 1, -75, 0, -42, 0],
      [-45, -5, -25, -4, -20, -4],
      [-14, -13, -5, -3, 0, -5],
      [4, -7, 11, -8, 14, -5],
      [17, -2, 29, -5, 31, -1],
      [44, 0, 91, 2, 102, 3],
    )
    line(g, '#fff8d992', 1.15, [-61, 6], [5, 5, 62, 6])
    g.restore()
  }
}
const palettes = [
  ['#70a091', '#e5cf9d', '#ffe8ba'],
  ['#388378', '#80ab92', '#e6d9ab'],
  ['#155f53', '#79a68c', '#c3caaa'],
  ['#194f44', '#366e61', '#8fb79b'],
]
// Keep only the unchanging ink plates. Composite the sun, mists, water,
// boat and loose leaves afresh. The vector fallback works on contexts
// with no scratch surface, including recorder contexts.
const plates = new WeakMap()
function plate(g, id, x, y, w, h, k, draw) {
  const Surface =
    typeof OffscreenCanvas !== 'undefined'
      ? OffscreenCanvas
      : g.canvas?.constructor?.name === 'CanvasElement'
        ? g.canvas.constructor
        : null
  if (!Surface || !g.drawImage) return draw(g)
  if (!plates.has(Surface)) plates.set(Surface, new Map())
  const cache = plates.get(Surface)
  if (!cache.has(id)) {
    const img = new Surface(w * k, h * k)
    const ctx = img.getContext('2d')
    if (!ctx) return draw(g)
    ctx.scale(k, k)
    ctx.translate(-x, -y)
    ctx.lineCap = ctx.lineJoin = 'round'
    draw(ctx)
    cache.set(id, img)
  }
  g.drawImage(cache.get(id), x, y, w, h)
}
function ridge(g, j, offset) {
  g.save()
  g.translate(offset, 0)
  plate(g, j, -22, 60, 524, 173, 2, (p) => ridgeInk(p, j))
  g.restore()
}
function shore(g) {
  plate(g, 'shore', -8, 119, 496, 121, 2, shoreInk)
}
function ridgeInk(g, j) {
  g.save()
  const r = ridges[j]
  const y = [81, 80, 130, 161][j]
  trace(g, r)
  g.lineTo(510, 230)
  g.lineTo(-30, 230)
  g.closePath()
  g.fillStyle = grad(g, y, 229, ...palettes[j])
  g.fill()
  g.clip()
  // Broken brush marks run downhill in small families. The empty channels
  // between successive passes leave the lit edge of the peak untouched.
  g.beginPath()
  for (let i = 1; i < r.length - 2; i += 2) {
    const [x, y] = r[i]
    if (y > 210 || y >= r[i + 1][1]) continue
    const [a, b, c, d] = samples[i]
    g.moveTo(x, y)
    g.bezierCurveTo(x + 1, y + 10, x - 7 + a * 18, y + 21, x - 18 + b * 24, y + 15 + c * 52)
    g.quadraticCurveTo(x + 15 * d, y + 24, x + 4 + 8 * c, y + 1)
  }
  g.fillStyle = j === 0 ? '#fbeca932' : '#ffdf8f3b'
  g.fill()
  g.beginPath()
  for (let i = 1; i < r.length; i++) {
    const [x, y] = r[i]
    const [a, b, c] = samples[i]
    if (y > 210 || a > 0.56) continue
    g.moveTo(x, y + 2 * b)
    g.bezierCurveTo(x + 4 * b, y + 12, x - 9, y + 8, x - 2 - 15 * c, y + 19 + 26 * a)
  }
  g.strokeStyle = j === 0 ? '#22685226' : '#14574558'
  g.lineWidth = 0.68
  g.stroke()
  g.restore()
}
function haze(g, t, x, y, w) {
  g.save()
  g.translate(x + sin(t * 0.47 + y * 0.16) * 18, y)
  g.scale(w / 115, 1)
  blob(
    g,
    '#fff0ca9c',
    [-136, 1],
    [-66, -1, -17, -11, 12, -9],
    [-25, -2, 48, -7, 37, -8],
    [114, -13, 139, 0],
    [24, -7, 14, 10, -136, 1],
  )
  blob(g, '#fff3cc94', [-72, 8], [-33, 5, 17, 1, 77, 3], [-7, 5, 31, 11, -72, 8])
  g.restore()
}
// The nearest islands are shared with the reflection pass, in reverse
// elevation. Small trees form a screen at the foot of the pagoda.
function temple(g) {
  const gold = '#f2c67e'
  g.save()
  g.translate(365, 214)
  line(g, ink, 1.55, [0, -35], [0, -83])
  for (let i = 0; i < 4; i++) ellipse(g, ink, 0, -68 - i * 3, 2.5 - i * 0.31, 1.1)
  ellipse(g, gold, 0, -84, 1.4)
  for (let j = 0; j < 5; j++) {
    const x = 14 - 1.72 * j,
      y = -j * 11.6
    g.fillStyle = umber
    g.fillRect(-x, y - 15, x * 2, 16)
    g.fillStyle = gold
    g.fillRect(-x + 1, y - 10, x * 2 - 4, 7)
    for (let i = -1; i <= 1; i++) {
      g.fillStyle = ink
      g.fillRect(i * x * 0.55 - 1, y - 9, 2.25, 8)
    }
    const w = x * 1.7 + 2
    const h = j === 4 ? 12 : 7
    blob(
      g,
      ink,
      [-w, y - 16],
      [-w + 4, y - 11, -3, y - 15, 0, y - 14 - h],
      [3, y - 15, w - 4, y - 11, w, y - 16],
      [w - 3, y - 8, -w + 3, y - 8, -w, y - 16],
    )
    line(g, gold, 0.53, [-w + 2, y - 13], [-x, y - 10, x, y - 10, w - 3, y - 13])
    ellipse(g, ink, w - 2, y - 11, 1, 2)
  }
  g.restore()
}
function grove(g, x, y, w, h) {
  g.beginPath()
  for (let i = 0; i < 47; i++) {
    const [a, b, c, d] = samples[i + 80]
    const xx = x + w * a,
      yy = y + h * c
    const size = 6 + 24 * b
    g.moveTo(xx - 2, yy + 2)
    g.lineTo(xx, yy - size)
    g.lineTo(xx + 2, yy + 2)
    for (let k = 1; k < 5; k++) {
      const l = xx + size * 0.07 * (d - 0.5),
        alt = yy - size * (1 - 0.18 * k)
      g.moveTo(l, alt - size * 0.24)
      g.quadraticCurveTo(l + k * 0.86, alt, l + k * 1.44, alt)
      g.quadraticCurveTo(l, alt + 1.34, l - k * 1.7, alt)
      g.lineTo(l, alt - size * 0.22)
    }
  }
  g.fillStyle = '#174639'
  g.fill()
}
function shoreInk(g) {
  temple(g)
  grove(g, 346, 219, 126, 6)
  grove(g, 5, 219, 94, 9)
  blob(
    g,
    grad(g, 201, 234, '#29573f', ink),
    [262, 230],
    [300, 225, 344, 225, 359, 215],
    [380, 198, 400, 213, 422, 202],
    [448, 190, 466, 205, 482, 183],
    [482, 233],
  )
  blob(g, ink, [-6, 184], [60, 202, 69, 206, 102, 219], [124, 226, 141, 226, 161, 232], [-5, 234])
  line(g, '#cb984d', 1.3, [316, 229], [348, 228, 360, 226], [409, 224, 436, 215, 462, 216])
  for (let i = 0; i < 19; i++) {
    const [a, b, c] = samples[i + 41]
    const x = 347 + 100 * a
    ellipse(g, i % 3 ? '#98562b' : '#c05125', x, 218 - 13 * a - 9 * b, c * 5.7 + 0.62, c * 4.8 + 0.7)
  }
}
function lake(g, t, offset) {
  g.fillStyle = grad(g, 224, 375, '#e3d3a0', '#9ab992', '#508b78', '#145f5d', '#114b4a')
  g.fillRect(0, 225, 480, 170)
  const glow = g.createLinearGradient(170, 230, 339, 240)
  ;['#ffeda100', '#ffd78c73', '#ffbd6393', '#ffeed000'].forEach((c, i) => glow.addColorStop(i / 3, c))
  g.fillStyle = glow
  g.fillRect(161, 225, 187, 160)
  g.save()
  g.translate(offset + sin(t * 2) * 1.5, 460)
  g.scale(1, -1)
  g.globalAlpha *= 0.25
  shore(g)
  g.restore()
  g.save()
  g.translate(offset, 0)
  shore(g)
  g.restore()
  // As the distance to the eye decreases the ripples grow farther
  // apart. Their intersections with the column of sunshine brighten.
  g.beginPath()
  for (let i = 0; i < 102; i++) {
    const [a, b, c, d] = samples[i]
    const depth = b * b
    const x = 274 + (a - 0.56) * (52 + 126 * depth) + sin(d * 30 + t * 1.88) * (4 + 11 * depth)
    const y = 230 + depth * 151 + sin(c * 12 + t * 3.2) * (0.5 + 1.5 * b)
    const width = (2 + 12 * c + b * 11) * (1 + 0.62 * cos(t * 2.9 - 45 * b + d))
    const h = (0.37 + 0.72 * b) * (0.9 + 0.6 * sin(t * 4 + a * 80))
    g.moveTo(x - width, y)
    g.quadraticCurveTo(x, y - h, x + width, y + 0.7 * sin(t * 2 + c * 20))
    g.quadraticCurveTo(x - 3, y + h, x - width, y)
  }
  g.fillStyle = grad(g, 225, 370, '#fffadaf2', '#ffeb98eb', '#fbbf7184', '#fbbd511a')
  g.fill()
  for (let k = 0; k < 2; k++) {
    g.beginPath()
    for (let i = 0; i < 88; i++) {
      const [a, b, c, d] = samples[i + 99 + k * 88]
      const depth = a * a
      const x = -3 + b * 484 + (3 + 6 * a) * sin(2 * t + 22 * d)
      const y = 231 + depth * 144 + (1.3 * depth + 0.25) * cos(24 * b + t * 2.6)
      const w = (8 + 27 * c) * (0.8 + a * 0.68)
      g.moveTo(x - w, y)
      g.bezierCurveTo(x - w * 0.23, y + 1.4, x + w * 0.78, y - d * 2, x + w, y)
      g.quadraticCurveTo(x, y + 2 * a, x - w, y)
    }
    g.fillStyle = k ? '#fff7c985' : '#143c352b'
    g.fill()
  }
}
// Wings articulate about the shoulder, then the elbow, then the tip.
// The leading wing is drawn separately from the far one.
function geese(g, t) {
  for (let i = 0; i < 8; i++) {
    const [a, , c] = samples[i + 184]
    const x = 540 - ((t * 40 + 277 + i * 21) % 610)
    const y = 80 + (i % 2 ? 0.58 : -0.65) * i * 7 + sin(0.85 * t + i) * 5 + sin(0.034 * x) * 8
    if (x < 0 || x > 480) continue
    const wing = sin(t * 5.4 + i * 1.72)
    const tip = sin(t * 5.4 + i * 1.72 - 1.02)
    g.save()
    g.translate(x, y)
    const s = 1.3 - 0.1 * i + 0.09 * a
    g.scale(s, s)
    g.rotate(0.12 * cos(0.7 * t + 7 * c))
    const far = wing * 5.5 - 1,
      near = wing * 6 + 1,
      up = tip * 9.5
    blob(
      g,
      ink,
      [-1, 1],
      [-6, far - 3, -10, up - 2],
      [-7, up, -4, far + 1, 0, 1],
      [6, -1],
      [1, 2],
      [-2, 0.8],
      [-6, 1, -7, 0, -10, 1],
      [-6, -2, 0, 0, 0, 0],
      [4, near - 4, 7, near, 13, up + 1],
      [7, up + 1, 5, near, 0, 2],
    )
    g.restore()
  }
}
// A lugsail is a fan of cloth panels, not a single oscillating triangle.
// Each batten twists a little later as the gust travels up the mast.
function sail(g, t, breeze, secondary) {
  const trim = secondary ? '#e59d53' : '#a3673c'
  const colors = secondary ? ['#a13919', '#df6b31', '#c75925'] : ['#f8d892', '#fff9db', '#f4dcaf']
  line(g, ink, 3, [0, 0], [-8, -138])
  line(g, '#ae6d3c', 0.9, [1, 0], [-7, -138])
  const twist = 3.25 * sin(t * 2.12) + breeze * 3.5
  // A narrow silk pennant streams away from the direction of travel.
  const banner = []
  for (let i = 0; i <= 16; i++) {
    const f = i / 16
    const u = -8 - f * 46,
      v = -138 + f * (sin(6.7 * f - 4.2 * t) * 5 + twist)
    banner.push([
      [u, v],
      [u, v + 6 * (1 - f) + f],
    ])
  }
  blob(g, secondary ? umber : '#b94222', ...banner.map((p) => p[0]), ...banner.reverse().map((p) => p[1]))
  ellipse(g, ink, -8, -139, 2.25)
  const spars = [
    [-14, -132, 7, -117],
    [-31, -128, 13, -103],
    [-43, -116, 18, -86],
    [-52, -99, 21, -67],
    [-58, -78, 24, -50],
    [-61, -56, 24, -33],
    [-58, -33, 23, -20],
    [-54, -13, 20, -9],
  ].map(([x, y, u, v], i) => [
    x + twist * 0.5 + sin(t * 2.12 + i * 0.48) * 1.9,
    y + sin(t * 2 + i * 0.43) * 1.2,
    u + twist * 0.28,
    v,
  ])
  line(g, '#61351bdf', 0.8, [29, 2], [-8, -138], [-26, -7])
  for (let i = 1; i < spars.length; i++) {
    const [x, y, a, b] = spars[i - 1],
      [u, v, m, n] = spars[i]
    const bulge = 2.5 + sin(2 * t + i * 0.53) * 1.2
    blob(g, grad(g, y, n, ...colors), [x, y], [a, b], [m + bulge, n - 4, m, n], [u, v], [u - 2, v - 6, x, y])
    line(g, trim, 0.54, [x, y], [a, b])
    line(g, umber, 0.96, [x, y], [u - 2, v - 6, u, v])
    line(g, umber, 0.86, [a, b], [m + bulge, n - 4, m, n])
    for (let j = 0; j < 3; j++) {
      const amount = 0.11 + j * 0.08
      line(
        g,
        secondary ? '#b5461d70' : '#a2694126',
        0.61,
        [x * (1 - amount) + u * amount, y * (1 - amount) + v * amount],
        [a * (1 - amount) + m * amount, b * (1 - amount) + n * amount],
      )
    }
    if (!secondary) {
      line(g, '#bb461d', 2.4, [x + 4, y + 1], [u + 3, v + 1])
      line(g, '#c58a42', 0.65, [x + 7, y + 4], [u + 6, v + 2])
    }
    ellipse(g, ink, x, y, 1.2)
  }
  const [x, y, u, v] = spars.at(-1)
  line(g, ink, 1.95, [x - 2, y], [u + 1, v])
  line(g, '#512d16a8', 0.9, [x, y], [-28, 3])
  line(g, '#512d16a8', 0.93, [u, v], [36, 3])
}
function ripple(g, t, x, y, s) {
  // Reflection rows are wind-displaced independently across the water.
  for (let i = 0; i < 27; i++) {
    const f = i / 27,
      phase = t * 3.55 - i * 0.86
    const dx = sin(phase) * (5 + f * 9) + cos(phase * 0.4) * 2
    const dy = y + f * (64 + 10 * s)
    const size = (1 - f) * 46 * s
    const width = size * (1 + 0.2 * sin(phase * 1.3))
    const c = i < 4 ? '#082f39cc' : i % 3 === 0 ? '#ffcf8576' : '#fff0cc9e'
    const left = x - 8 * s + dx - width * 0.78,
      right = x + dx + width * 0.93
    blob(g, c, [left, dy], [x, dy - 1.1 - f, right, dy + 0.8], [x + dx, dy + 3.4 - 2 * f, left - 6, dy + 1])
    if (i > 3) line(g, '#e78b589b', 1.7, [left, dy + 1.9], [left + width * 0.36, dy + 1])
  }
  // Curved pressure waves at the bow and an expanding wake at the stern.
  for (let j = 0; j < 17; j++) {
    const [a, b, c] = samples[280 + j]
    const p = (a + t * 0.54) % 1,
      k = 1 - p
    const xx = x + s * (j < 10 ? -38 - 98 * p : 55 - 127 * p)
    const yy = y + 2 + p * (j % 2 ? 16 : -6) * s + sin(t * 3 + 14 * c) * 0.8
    const w = 14 + 28 * b
    line(g, '#fbf7d6d0', 0.16 + 2.15 * k, [xx - w, yy + 2 * p], [xx, yy - 1.2, xx + w * 0.38, yy])
  }
  for (let j = 0; j < 15; j++) {
    const [a, b, c] = samples[150 + j]
    const p = (a + t * 1.37) % 1
    ellipse(
      g,
      '#fff1c8dd',
      x + s * (52 - 16 * p + 11 * b),
      y - 7 * c * sin(PI * p),
      1.4 * (1 - p),
      0.32 + 1 - p,
    )
  }
}
function junk(g, t, level) {
  const bob = sin(t * 2.25) + sin(t * 2.75) * 0.67
  // The camera gradually catches up with the boat. Once tracking, leave
  // only a narrow drift so the persistent wake never overtakes the bow.
  const x = 155 + 97 * (1 - Math.exp(-t / 4.35)) + 4 * sin(0.55 * t),
    y = 299 + 8 * sin(0.76 * t) + 1.6 * bob
  const s = 0.86 + 0.055 * sin(0.76 * t)
  ripple(g, t, x, y, s)
  g.save()
  g.translate(x, y)
  g.rotate(0.011 + sin(t * 2.27) * 0.032 + level * 0.015)
  g.scale(s, s)
  const wood = '#291f1c'
  g.save()
  g.translate(-25, -11)
  g.scale(0.57, 0.56)
  sail(g, t + 0.6, level, true)
  g.restore()
  g.save()
  g.translate(18, -11)
  sail(g, t, level, false)
  g.restore()
  line(g, umber, 1.1, [-69, -20], [16, -122], [69, -20])
  // A covered cabin with a round lantern and a steersman under a reed hat.
  blob(g, wood, [-49, -12], [-48, -35, -28, -32, -11, -32], [-5, -36, 3, -29, 3, -11])
  blob(
    g,
    grad(g, -35, -15, '#b06c34', '#71522f', '#e4a24b'),
    [-51, -11],
    [-48, -39, -42, -33, -5, -33],
    [-10, -32, -14, -27, -16, -11],
  )
  for (let i = 0; i < 6; i++)
    line(g, '#422a1fce', 1.4, [-49 + i * 6, -15], [-45 + i * 6, -33, -40 + i * 6, -32])
  g.fillStyle = ivory
  g.fillRect(-11, -25, 9, 12)
  line(g, wood, 1, [-7, -27], [-7, -12])
  ellipse(g, '#da3f18', 4, -26, 3.5, 4.5)
  ellipse(g, '#ffc880', 5, -26, 1.5, 2.8)
  ellipse(g, wood, 37, -34, 3.65)
  blob(g, ink, [30, -16], [32, -35, 37, -33, 42, -15])
  line(g, wood, 2.55, [38, -28], [43, -23], [48, -27])
  blob(g, '#c97228', [28, -36], [36, -42], [46, -36])
  line(g, wood, 0.9, [28, -36], [46, -36])
  line(g, wood, 1.3, [51, -35], [34, 5])
  blob(
    g,
    ink,
    [-75, -23],
    [-28, -11, 53, -14, 76, -22],
    [59, -2, 48, 1, 33, 1],
    [-37, 1],
    [-53, 0, -66, -11, -75, -23],
  )
  line(g, '#c08244', 2.35, [-75, -23], [-28, -11, 53, -14, 76, -22])
  line(g, '#f3d390', 0.82, [-68, -19], [-27, -9, 44, -12, 69, -18])
  line(g, '#c46935', 2, [-58, -10], [-21, -5, 24, -4, 62, -12])
  line(g, ivory, 1.28, [41, 0], [62, -2, 65, -6, 73, -4])
  g.restore()
}
// A brush line that tapers across the grain, branching into bundles of needles.
function needles(g, t, x, y, w, h) {
  g.save()
  g.translate(x, y)
  g.rotate(0.058 * sin(1.93 * t + 0.034 * x))
  g.scale(w / 25, h / 20)
  plate(g, 'needles', -35, -29, 70, 42, 3, needleInk)
  g.restore()
}
function needleInk(g) {
  g.save()
  for (let k = 0; k < 3; k++) {
    const paint = ['#153a32', '#245342', '#4c7750'][k]
    g.beginPath()
    for (let i = 0; i < 9; i++) {
      const [a, b] = samples[i + k * 10]
      const u = 4.8 * (i - 4),
        v = 4 * a - 5 * k - 0.3 * (4 - abs(i - 4)) ** 2
      g.moveTo(u + 9, v)
      g.ellipse(u, v, 7 + 2 * b, 5.3, 0, 0, full)
    }
    g.fillStyle = paint
    g.fill()
    g.beginPath()
    for (let i = 0; i < 53; i++) {
      const [a, b, d] = samples[25 + 53 * k + i]
      const phi = (a - 0.5) * PI
      const u = 48 * (b - 0.5),
        v = -5 * k + 3 * d - 0.33 * (4 - abs(u / 6)) ** 2
      g.moveTo(u, v)
      g.lineTo(u + 10 * sin(phi), v - (7 + 3 * b) * cos(phi))
    }
    g.strokeStyle = paint
    g.lineWidth = 0.84
    g.stroke()
  }
  g.beginPath()
  for (let i = 0; i < 24; i++) {
    const [a, b, d] = samples[58 + i]
    const u = 51 * (b - 0.5),
      v = -12 + 4 * d - 0.27 * (4 - abs(u / 6)) ** 2
    g.moveTo(u, v)
    g.lineTo(u + (a - 0.5) * 20, v - 7 * d)
  }
  g.strokeStyle = '#b2ac68ad'
  g.lineWidth = 0.92
  g.stroke()
  g.restore()
}
function pine(g, t, level) {
  g.save()
  g.translate(2 * sin(0.47 * t), 0)
  blob(
    g,
    ink,
    [12, 155],
    [22, 105, 36, 93, 72, 79],
    [88, 61, 99, 63, 124, 66],
    [146, 66, 146, 62, 163, 57],
    [148, 70, 139, 72, 115, 70],
    [92, 69, 93, 74, 78, 85],
    [38, 104, 63, 112, 28, 133],
  )
  blob(
    g,
    ink,
    [28, 140],
    [48, 119, 74, 135, 80, 108],
    [84, 112, 84, 116, 80, 119],
    [98, 118, 116, 119, 124, 108],
    [120, 124, 111, 119, 103, 120],
    [74, 123, 77, 131, 51, 133],
    [29, 139, 27, 162, 13, 163],
  )
  blob(g, ink, [68, 82], [58, 74, 61, 57, 87, 44], [81, 55, 60, 65, 72, 79])
  line(g, '#d7a045', 1, [16, 145], [28, 105, 39, 94, 70, 83], [95, 64, 108, 69, 124, 69])
  line(g, '#6b7c48', 1.1, [45, 112], [46, 96, 65, 92, 78, 83])
  line(g, '#6b7c48', 1.1, [49, 129], [66, 128, 75, 122, 96, 120])
  line(g, ink, 1.64, [129, 68], [131, 49, 116, 56, 105, 49])
  line(g, ink, 1.4, [143, 67], [156, 75, 155, 76, 171, 73])
  for (const [x, y, w, h] of [
    [39, 98, 32, 16],
    [37, 79, 24, 17],
    [65, 64, 24, 15],
    [78, 53, 26, 14],
    [104, 50, 28, 17],
    [125, 56, 21, 12],
    [149, 60, 20, 11],
    [164, 75, 17, 9],
    [75, 115, 25, 14],
    [95, 104, 19, 13],
    [115, 114, 16, 9],
    [34, 149, 19, 10],
  ]) {
    const gust = sin(t * 2 + x * 0.045)
    needles(g, t, x + gust * (1 + level), y + cos(t * 1.82 + x * 0.05) * 1.52, w, h)
  }
  g.restore()
}
function maple(g, x, y, s, a, r, lit) {
  g.save()
  g.translate(x, y)
  g.rotate(a)
  g.scale(s, s * r)
  plate(g, lit ? 'maple1' : 'maple2', -15, -20, 32, 36, 3, (p) => mapleInk(p, lit))
  g.restore()
}
function mapleInk(g, lit) {
  g.save()
  blob(
    g,
    lit ? '#e1792e' : '#ae341e',
    [1, 9],
    [-10, 8],
    [-5, 5],
    [-13, -2],
    [-6, -2],
    [-8, -10],
    [-3, -5],
    [0, -18],
    [4, -5],
    [10, -11],
    [8, -3],
    [15, -4],
    [7, 4],
    [10, 7],
  )
  blob(
    g,
    lit ? '#de4f21' : '#cf5322',
    [0, 8],
    [0, -18],
    [4, -5],
    [10, -11],
    [8, -3],
    [15, -4],
    [7, 4],
    [10, 7],
  )
  line(g, '#f9bc5f', 0.72, [0, 14], [0, -13])
  line(g, '#ffb353', 0.63, [-6, -6], [0, 8], [8, -8])
  g.restore()
}
function autumn(g, t, level) {
  g.save()
  g.translate(0, 2.5 * sin(t * 1.2))
  blob(
    g,
    ink,
    [475, 261],
    [435, 272, 447, 300, 406, 301],
    [413, 293, 422, 284, 423, 261],
    [420, 287, 403, 306, 377, 308],
    [383, 308, 401, 308, 411, 304],
    [396, 324, 362, 321, 331, 344],
    [380, 322, 390, 338, 428, 305],
    [424, 321, 420, 339, 402, 348],
    [433, 344, 430, 310, 443, 301],
    [459, 286, 468, 285, 475, 290],
  )
  line(g, umber, 1.2, [474, 266], [448, 279, 448, 296, 431, 305], [406, 318, 397, 320, 375, 327])
  line(g, ink, 1.8, [406, 319], [398, 273, 382, 295, 370, 279])
  line(g, ink, 1.28, [389, 325], [369, 325, 362, 356, 338, 356])
  line(g, ink, 1.71, [425, 291], [448, 272, 443, 249, 440, 238])
  for (const [x, y, n] of [
    [459, 285, 9],
    [435, 246, 6],
    [400, 348, 7],
    [376, 284, 6],
    [417, 310, 8],
    [395, 296, 5],
    [337, 354, 6],
    [366, 324, 6],
    [424, 271, 4],
  ]) {
    for (let j = 0; j < n; j++) {
      const [a, b, c, d] = samples[(x + j) % 240]
      const wind = sin(t * 2.4 + x + 0.4 * j)
      maple(
        g,
        x + (a - 0.5) * 26 + 2.8 * wind,
        y + (b - 0.5) * 26 + 1.55 * cos(2 * t + y),
        0.34 + 0.53 * c,
        full * d + (0.16 + 0.19 * level) * wind,
        0.86 + wind * 0.14,
        d > 0.45,
      )
    }
  }
  g.restore()
  for (let i = 0; i < 6; i++) {
    const [a, b, c] = samples[i + 39]
    const f = (a + t * (0.127 + 0.09 * c)) % 1
    const x = 470 - f * (116 + 119 * c) + sin(t * 2.52 + a * 16) * 12
    const y = 136 + 92 * b + f * 208 + 11 * cos(t * 2.8 + a * 12)
    g.save()
    g.globalAlpha *= clamp(Math.min(f, 1 - f) * 5)
    maple(g, x, y, 0.24 + 0.35 * b, t * 2.28 + a * 13, 0.74 + 0.27 * sin(t * 3.56 + a * 8), i % 2)
    g.restore()
  }
}
// The print version uses the same landscape in an oblong postcard plate.
// At the beginning the warm and cool impressions converge at the marks.
function proof(g, offset) {
  g.save()
  g.shadowColor = '#63442226'
  g.shadowBlur = 10
  g.shadowOffsetX = 2
  g.shadowOffsetY = 5
  g.fillStyle = '#fff4d8'
  g.fillRect(14, 19, 452, 362)
  g.restore()
  g.strokeStyle = '#b4905c'
  g.lineWidth = 0.8
  g.strokeRect(15, 19, 450, 362)
  for (const x of [25, 455])
    for (const y of [30, 370]) {
      for (let side = -1; side <= 1; side += 2) {
        g.save()
        g.translate(x + side * offset * 0.35, y)
        line(g, side === 1 ? '#104d4dbe' : '#d95429bb', 1, [-6, 0], [6, 0])
        line(g, side === 1 ? '#104d4dbe' : '#d95429bb', 1, [0, -6], [0, 6])
        g.restore()
      }
    }
  g.fillStyle = '#d87039'
  g.fillRect(33 + offset, 39, 416, 324)
  g.fillStyle = ink
  g.fillRect(32 - offset, 37, 416, 324)
  g.beginPath()
  g.rect(34, 39, 412, 320)
  g.clip()
}
// The coarse paper absorbs ink irregularly. A single fixed grain map keeps
// these pinholes still when the lake moves behind them.
function grain(g) {
  const sample = seed(1128)
  for (const tint of ['#fff5ce69', '#18392937']) {
    g.fillStyle = tint
    for (let i = 0; i < 1290; i++) {
      const x = sample() * 466 + 5,
        y = sample() * 380 + 6,
        r = 0.25 + sample() ** 6
      g.fillRect(x - r, y, 2.55 * r, r)
    }
  }
}
function glints(g, t) {
  for (let i = 0; i < 17; i++) {
    const [a, b, c] = samples[175 + i]
    const f = sin(t * 3 + i * 32 + sin(t + i * 0.8))
    if (f <= 0.48) continue
    const x = 277 + (b - 0.53) * 112 + 3 * sin(3 * t + i)
    const y = 237 + a * 104
    const size = (f - 0.48) * (2 + 6 * c)
    blob(
      g,
      '#fffad9',
      [x - size * 1.88, y],
      [x - 0.65, y - 0.6],
      [x, y - size],
      [x + 0.62, y - 0.6],
      [x + size * 1.88, y],
      [x + 0.6, y + 0.53],
      [x, y + size],
      [x - 0.64, y + 0.53],
    )
  }
}
export function drawRiverPicture(g, { time = 0, level = 0, still = false, variant = 'river' } = {}) {
  const t = still || !Number.isFinite(time) ? 0 : Math.max(0, time)
  const volume = still || !Number.isFinite(level) ? 0 : clamp(level)
  const print = variant === 'print'
  const off = print && !still ? 17 * (1 - clamp(t / 1.6)) ** 2 * cos(3.6 * t) : 0
  g.save()
  g.lineCap = g.lineJoin = 'round'
  g.beginPath()
  g.rect(0, 0, 480, 400)
  g.clip()
  g.translate(240, 200)
  g.rotate(print ? -0.031 : 0)
  g.scale(0.947, 0.947)
  g.translate(-240, -200)
  g.save()
  if (print) proof(g, off)
  else {
    border(g)
    trace(g, edge)
    g.clip()
  }
  g.save()
  g.translate(off, 0)
  sky(g, t)
  g.restore()
  ridge(g, 0, sin(0.4 * t) * 2 - off)
  haze(g, t, 151, 137, 127)
  ridge(g, 1, sin(0.4 * t) * 4 - off)
  haze(g, t, 254, 170, 145)
  ridge(g, 2, sin(0.4 * t) * 7 - off)
  haze(g, t, 174, 197, 115)
  ridge(g, 3, sin(0.4 * t) * 11 - off)
  geese(g, t)
  lake(g, t, sin(0.4 * t) * 14)
  glints(g, t)
  junk(g, t, volume)
  plate(g, 'grain', 0, 0, 480, 400, 1, grain)
  if (!print) g.restore()
  pine(g, t, volume)
  autumn(g, t, volume)
  if (print) g.restore()
  g.restore()
}
