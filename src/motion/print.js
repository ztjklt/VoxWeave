// Two registered plates, in the same 240 × 300 paper coordinates. Draw in
// camera space directly so zoom, snapshots and print export all keep detail.
const ink = '#112f34',
  jade = '#007e73',
  vermilion = '#e85c36',
  paper = '#fff7de'
const clamp = (n) => Math.min(1, Math.max(0, n || 0))
const smooth = (n) => clamp(n) ** 2 * (3 - 2 * clamp(n))

// Rotate a physical stack around its centre. +z points out of the print.
// Orthogonal unit vectors are also the normals of the six cut faces.
function camera(yaw, pitch, roll, depth, scale) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const b = Math.cos(pitch),
    a = Math.sin(pitch)
  const v = Math.cos(roll),
    u = Math.sin(roll)
  const x = [v * c - u * a * s, u * c + v * a * s, -b * s]
  const y = [-u * b, v * b, a]
  const z = [v * s + u * a * c, u * s - v * a * c, b * c]
  const focal = 1130
  function project(i, j, k) {
    const d = focal / (focal - x[2] * i - y[2] * j - z[2] * k)
    return [d * (x[0] * i + y[0] * j + z[0] * k), d * (x[1] * i + y[1] * j + z[1] * k)]
  }
  let w = 0,
    h = 0
  for (const i of [-120, 120])
    for (const j of [-150, 150])
      for (const k of [-depth, depth]) {
        const [l, t] = project(i, j, k)
        w = Math.max(w, Math.abs(l))
        h = Math.max(h, Math.abs(t))
      }
  const fit = Math.min(1.045, 141 / w, 169 / h) * scale
  function point(i, j, k) {
    const [l, t] = project(i - 120, j - 150, k)
    return [l * fit, t * fit]
  }
  return { point, x, y, z, focal }
}

function drawing(g, project) {
  function trace(points) {
    g.beginPath()
    for (let i = 0; i < points.length; i++) {
      const p = points[i]
      if (!i || p.length === 3) g.moveTo(...project(p[0], p[1]))
      else if (p.length === 2) g.lineTo(...project(p[0], p[1]))
      else if (p.length === 4) g.quadraticCurveTo(...project(p[0], p[1]), ...project(p[2], p[3]))
      else g.bezierCurveTo(...project(p[0], p[1]), ...project(p[2], p[3]), ...project(p[4], p[5]))
    }
  }
  function fill(color, ...points) {
    trace(points)
    g.fillStyle = color
    g.fill()
  }
  function stroke(color, width, ...points) {
    trace(points)
    g.strokeStyle = color
    g.lineWidth = width
    g.stroke()
  }
  function gradient(x, y, i, j, ...colors) {
    const f = g.createLinearGradient(...project(x, y), ...project(i, j))
    colors.forEach((color, k) => f.addColorStop(k / (colors.length - 1), color))
    return f
  }
  const circle = (x, y, r) => {
    const a = 0.55228475 * r
    return [
      [x - r, y],
      [x - r, y - a, x - a, y - r, x, y - r],
      [x + a, y - r, x + r, y - a, x + r, y],
      [x + r, y + a, x + a, y + r, x, y + r],
      [x - a, y + r, x - r, y + a, x - r, y],
    ]
  }
  const rect = (x, y, i, j) => [
    [x, y],
    [i, y],
    [i, j],
    [x, j],
    [x, y],
  ]
  return { g, trace, stroke, fill, gradient, circle, rect }
}

// Stable registration marks, spray and paper fibre. Never reseed per frame.
function noise(n, seed) {
  const sample = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  return Array.from({ length: n }, () => [sample(), sample(), sample()])
}
const drops = noise(65, 88)
const fibres = noise(220, 314)
const fibreLines = fibres.flatMap(([x, y, v]) => [
  [240 * x, 300 * y, true],
  [240 * x + v * 2.5, 300 * y + v - 0.46],
])

function emboss({ stroke }, x, y, w, color) {
  // An original three-part rising tide seal cut into the stock.
  stroke(
    color,
    w * 0.034,
    [x - w * 0.48, y - w * 0.49],
    [x + w * 0.46, y - w * 0.49],
    [x + w * 0.46, y + w * 0.49],
    [x - w * 0.48, y + w * 0.49],
    [x - w * 0.48, y - w * 0.49],
  )
  for (let i = 0; i < 3; i++) {
    const h = y + w * (0.015 + i * 0.128)
    stroke(
      color,
      w * 0.065,
      [x - w * 0.33, h],
      [x - w * 0.11, h - w * 0.22, x + w * 0.06, h + w * 0.16, x + w * 0.32, h - w * 0.055],
    )
  }
  stroke(color, w * 0.063, [x - w * 0.13, y - w * 0.215], [x, y - w * 0.44, x + w * 0.135, y - w * 0.215])
}

function baseInk(d) {
  const { g, fill, stroke, circle, rect, gradient, trace } = d
  fill(gradient(0, 12, 0, 166, '#65b3aa', '#c9deba', '#ffdda0'), ...rect(11, 11, 229, 172))
  const sun = circle(149, 91, 53)
  fill(gradient(149, 37, 149, 145, '#e74128', vermilion, '#ff9e50'), ...sun)
  g.save()
  trace(sun)
  g.clip()
  for (let n = 0; n < 11; n++) {
    const y = 103 + n * 3.5
    stroke('#ffcc80', 0.26 + 0.12 * n, [95, y], [205, y])
  }
  g.restore()

  // Bands of warm negative space, with a minute misregistration of ink.
  fill(
    '#ffefc4',
    [8, 70],
    [40, 70],
    [41, 64, 56, 67, 60, 64],
    [65, 60, 75, 61, 76, 68],
    [96, 68],
    [98, 64, 104, 65, 104, 69],
    [127, 69],
    [131, 70, 127, 72],
    [65, 72],
    [55, 76, 93, 73, 90, 77],
    [9, 77],
  )
  fill(
    '#fff1cc',
    [232, 90],
    [219, 90],
    [216, 83, 209, 83, 206, 88],
    [196, 88],
    [194, 82, 187, 82, 183, 87],
    [160, 87],
    [157, 89, 160, 90],
    [197, 90],
    [206, 95, 169, 92, 175, 96],
    [232, 96],
  )
  stroke('#f9eed2', 1.1, [121, 78], [145, 78], [150, 78, true], [160, 78], [97, 82, true], [118, 82])
  stroke('#f9eed2', 0.9, [192, 53], [222, 53], [181, 56, true], [200, 56])

  // A chain of headlands, from distant jade to near blue-black.
  fill(
    '#77ae94',
    [10, 103],
    [43, 112],
    [92, 119],
    [102, 116],
    [108, 117],
    [119, 112],
    [135, 121],
    [147, 117],
    [162, 128],
    [191, 119],
    [207, 120],
    [233, 108],
    [233, 170],
    [10, 170],
  )
  fill(
    '#3c9181',
    [10, 105],
    [27, 95],
    [31, 96],
    [45, 89],
    [54, 90],
    [71, 80],
    [79, 86],
    [83, 86],
    [97, 99],
    [105, 101],
    [114, 112],
    [139, 125],
    [147, 131],
    [162, 139],
    [182, 155],
    [10, 165],
  )
  fill(
    '#f5eac8',
    [42, 96],
    [71, 80],
    [79, 86],
    [83, 86],
    [97, 99],
    [105, 101],
    [115, 113],
    [93, 102],
    [89, 102],
    [75, 91],
    [82, 102],
    [71, 95],
    [61, 105],
    [65, 95],
    [51, 100],
    [48, 98],
  )
  fill(
    jade,
    [8, 104],
    [21, 100],
    [38, 113],
    [50, 117],
    [62, 124],
    [80, 130],
    [100, 134],
    [117, 143],
    [138, 151],
    [148, 161],
    [8, 180],
  )
  fill(
    '#1d6562',
    [231, 102],
    [219, 109],
    [205, 110],
    [196, 118],
    [180, 124],
    [175, 133],
    [162, 136],
    [155, 143],
    [142, 149],
    [128, 160],
    [231, 161],
  )
  fill('#16454a', [8, 118], [32, 125], [60, 137], [87, 145], [92, 149], [113, 155], [120, 164], [8, 169])
  fill(
    ink,
    [233, 125],
    [220, 134],
    [213, 134],
    [209, 138],
    [186, 142],
    [177, 148],
    [161, 153],
    [156, 158],
    [232, 160],
  )
  fill(gradient(0, 158, 0, 249, '#fcd693', '#61ba9d', '#006d70', '#14434b'), ...rect(9, 158, 231, 289))

  for (let i = 0; i < 16; i++) {
    const y = 159 + i * 2.25,
      len = 10 + 16 * (0.5 + 0.5 * Math.sin(i * 17.28))
    stroke(
      i % 4 === 0 ? '#ed7c3e' : '#ffe5a6',
      1.35,
      [145 - len, y],
      [157 + len * (0.48 + 0.3 * Math.cos(i)), y],
    )
  }
  // Shape of the near swell. The line plate follows the same crest.
  fill(
    '#006767',
    [9, 175],
    [34, 147, 84, 144, 111, 184],
    [99, 171, 83, 181, 97, 203],
    [129, 247, 197, 229, 235, 196],
    [235, 290],
    [9, 290],
  )
  fill(
    '#2c9991',
    [9, 182],
    [41, 154, 79, 150, 108, 180],
    [85, 158, 63, 175, 66, 198],
    [63, 244, 139, 266, 232, 209],
    [232, 289],
    [9, 289],
  )
  fill(
    '#123f48',
    [8, 221],
    [64, 137, 69, 163, 109, 182],
    [87, 174, 85, 193, 111, 217],
    [138, 241, 210, 235, 235, 202],
    [234, 290],
    [9, 290],
  )
  fill('#08716d', [7, 243], [27, 231, 54, 209, 83, 229], [135, 264, 176, 270, 232, 224], [232, 292], [8, 292])
  fill(ink, [7, 259], [58, 205, 93, 297, 153, 267], [194, 247, 213, 246, 232, 233], [232, 293], [7, 293])
  fill(
    paper,
    [8, 175],
    [37, 144, 89, 143, 112, 184],
    [105, 181, 106, 188, 110, 191],
    [96, 190, 102, 174, 91, 179],
    [83, 180, 84, 191, 93, 196],
    [80, 195, 83, 185, 79, 184],
    [73, 181, 72, 188, 76, 193],
    [64, 187, 75, 179, 66, 180],
    [58, 179, 58, 186, 55, 192],
    [49, 184, 56, 180, 54, 176],
    [47, 177, 41, 181, 41, 187],
    [35, 179, 42, 176, 47, 170],
    [36, 168, 22, 174, 7, 187],
  )
}

function lineInk({ fill, stroke, circle }) {
  // Drypoint hatching on the lit side of the mountain.
  for (let n = 0; n < 11; n++) {
    const x = 72 + n * 1.75,
      y = 94 + n * 0.86
    const reach = n % 4 === 1 ? 16 : 28
    stroke('#133b3c99', 0.68, [x, y], [x + 5, y + 10 - n * 0.34, x + reach + n, y + reach - n * 0.54])
  }
  for (let n = 0; n < 7; n++)
    stroke('#132f36a3', 0.8, [56 + n * 1.5, 99 - Math.min(2, n * 0.8)], [42 + n * 2, 114 + n * 0.75])
  stroke(
    ink,
    1.05,
    [12, 103],
    [43, 91],
    [54, 90],
    [71, 80],
    [79, 86],
    [83, 86],
    [97, 99],
    [105, 101],
    [114, 112],
    [139, 125],
    [162, 139],
  )
  stroke('#14343bad', 0.65, [116, 48], [139, 30, 177, 35, 193, 60], [204, 75, 206, 98, 198, 114])
  stroke(
    ink,
    0.75,
    [87, 158],
    [230, 158],
    [95, 162, true],
    [110, 162],
    [125, 163, true],
    [145, 163],
    [203, 161, true],
    [229, 161],
  )
  for (const [x, y, h] of [
    [16, 123, 8],
    [21, 125, 13],
    [27, 127, 9],
    [31, 129, 7],
    [35, 129, 12],
    [41, 132, 7],
    [52, 137, 6],
    [200, 143, 6],
    [216, 138, 8],
    [220, 137, 11],
    [224, 135, 9],
  ]) {
    fill(
      ink,
      [x, y - h],
      [x - h * 0.22, y - h * 0.45],
      [x - h * 0.11, y - h * 0.48],
      [x - h * 0.32, y],
      [x + h * 0.32, y],
      [x + h * 0.11, y - h * 0.48],
      [x + h * 0.22, y - h * 0.45],
    )
  }
  for (const [x, y, w, tilt] of [
    [55, 46, 12, -0.27],
    [83, 37, 9, 0.22],
    [103, 52, 6, 0.34],
    [33, 58, 5, -0.44],
  ]) {
    fill(
      ink,
      [x - w, y - 3 - w * tilt],
      [x - w * 0.48, y - 3 - w * 0.42 * tilt, x - 1, y - 1, x, y + 1],
      [x + 2, y - 4, x + w * 0.6, y - 6 + w * 0.5 * tilt, x + w * 1.2, y - 4 + w * tilt],
      [x + w * 0.5, y - 5 + w * 0.45 * tilt, x + 1, y + 4],
      [x - 2, y + 1, x - w, y - 3 - w * tilt],
    )
  }
  // The lateen sail and its wake.
  fill(ink, [133, 194], [158, 195, 185, 191], [178, 198], [144, 199])
  stroke(ink, 1.4, [157, 150], [161, 195])
  fill('#fff3cb', [155, 154], [137, 188], [158, 190])
  fill('#fff9dd', [159, 155], [170, 177, 181, 186], [162, 190])
  stroke(
    ink,
    1,
    [155, 154],
    [137, 188],
    [158, 190],
    [155, 154],
    [159, 155, true],
    [170, 177, 181, 186],
    [162, 190],
    [159, 155],
  )
  stroke(
    '#cc915a',
    1,
    [147, 173],
    [156, 172],
    [163, 172, true],
    [166, 172],
    [141, 183, true],
    [157, 182],
    [162, 183, true],
    [177, 181],
  )
  fill(vermilion, [157, 150], [144, 152], [157, 155])
  for (let i = 0; i < 4; i++)
    stroke('#112f34ad', 1.15, [146 + i * 5, 201 + i * 2.4], [180 - i * 6, 201 + i * 2.4])

  for (let n = 0; n < 11; n++) {
    const x = 95 - n * 1.35,
      y = 183 + n * 2.1
    stroke(
      n % 4 === 1 ? '#95d8bd' : paper,
      n === 0 ? 1.65 : 0.86,
      [x, y],
      [x - 16 + n * 0.8, 216 + n * 4, 163 + n * 2, 261 + n * 2.3, 232, 198 + n * 2.9],
    )
    stroke(
      ink,
      0.68,
      [x - 1, y],
      [x - 17 + n * 0.8, 217 + n * 4, 163 + n * 2, 262 + n * 2.3, 232, 199 + n * 2.9],
    )
  }
  stroke(ink, 0.75, [8, 175], [36, 143, 90, 142, 112, 184])
  for (let i = 0; i < 10; i++) {
    stroke(
      i % 3 === 0 ? paper : ink,
      0.86,
      [9, 189 + i * 5],
      [25, 170 + i * 4, 46, 178 + i * 3, 54 + i * 2.2, 173 + i * 1.4],
    )
    stroke(
      i % 2 === 0 ? '#7eb7a4' : ink,
      1,
      [8, 228 + 5 * i],
      [101, 180 + 7 * i, 108, 325 + 3 * i, 229, 226 + 5 * i],
    )
  }
  for (const [a, b, c] of drops) {
    const x = 24 + 104 * a,
      y = 150 + 51 * b - 22 * Math.sin(Math.PI * a)
    fill(c > 0.35 ? paper : ink, ...circle(x, y, 0.4 + 1.35 * c))
  }
}

function verso(d) {
  const { g, fill, stroke, trace, circle, gradient, rect } = d
  fill(gradient(0, 0, 240, 300, '#144446', ink, '#143638'), ...rect(0, 0, 240, 300))
  stroke('#e5c88c', 0.85, ...rect(11, 11, 229, 289))
  g.save()
  trace(rect(15, 15, 225, 285))
  g.clip()
  for (let n = 0; n < 36; n++) {
    const y = 10 + n * 9
    stroke('#55a1915c', 0.82, [0, y], [64, y - 76, 161, y + 97, 240, y - 12])
  }
  g.restore()
  fill(ink, ...circle(120, 150, 49))
  stroke('#dec590', 1.1, ...circle(120, 150, 47))
  fill(gradient(120, 123, 120, 179, '#f59a5d', vermilion), ...circle(120, 141, 22))
  for (let i = 0; i < 6; i++) {
    const y = 147 + 5 * i
    stroke(ink, 4.7, [88 + i * 1.6, y], [116, y - 18, 124, y + 16, 154 - i * 1.8, y - 1])
    stroke(paper, 1.5, [88 + i * 1.6, y], [116, y - 18, 124, y + 16, 154 - i * 1.8, y - 1])
  }
}

// Registered ink layers use the same stock coordinates. The source picture
// is a local relief-print study, never a supposed layer extracted from a JPG.
export function plateType(name) {
  if (/底色|背景|底纹|底版|底图|底板|色块/u.test(name)) return 'base'
  if (/线稿|线条|轮廓/u.test(name)) return 'line'
  if (/烫金|印章|压纹/u.test(name)) return 'foil'
  if (/插画|图案|剪影|前景/u.test(name)) return 'motif'
  return 'guide'
}

function inkPass(d, name) {
  if (name === 'line') return lineInk(d)
  if (name === 'base') return baseInk(d)
  const { fill, stroke, circle, rect, gradient } = d
  if (name === 'foil') {
    stroke('#bf8735', 3, ...rect(16, 16, 224, 284))
    stroke('#f5c76c', 1.3, ...rect(19, 19, 221, 281))
    emboss(d, 118, 145, 88, '#b17a29')
  } else if (name === 'motif') {
    // A separate woodcut block. The carved fan and ribs can replace the
    // contour pass without repainting or changing the underlying block.
    fill(gradient(35, 86, 199, 223, '#184a45', '#007e73', '#133837'),
      [25, 118], [57, 61, 178, 47, 215, 115], [121, 220], [25, 118])
    for (let n = 0; n <= 14; n++) {
      const t = n / 14
      stroke('#fff6df', 1.5, [121, 220], [27 + t * 186, 119 - 44 * Math.sin(Math.PI * t)])
    }
    fill(vermilion, ...circle(121, 220, 6))
  } else {
    // Unknown material has registration marks only. Its public label stays
    // available outside the plate, with no invented text or inferred image.
    stroke('#39796e', 1.6, ...rect(29, 35, 211, 265))
    for (const x of [34, 206]) for (const y of [44, 256]) {
      stroke(ink, 1.8, [x - 8, y], [x + 8, y])
      stroke(ink, 1.8, [x, y - 8], [x, y + 8])
    }
  }
}

function surface(g, cam, plane, layer, alpha, shade, time, passes) {
  const front = cam.z[2] * cam.focal > plane
  const d = drawing(g, (x, y) => cam.point(front ? x : 240 - x, y, plane))
  const { trace, fill, stroke, gradient, rect } = d
  const face = rect(0, 0, 240, 300)
  g.save()
  trace(face)
  g.clip()
  if (!front) {
    if (layer === 'line') g.globalAlpha *= alpha
    verso(d)
  } else {
    if (layer === 'line') g.globalAlpha *= alpha
    fill(gradient(0, 0, 240, 300, '#fffef2', paper, '#f4e1bc'), ...face)
    stroke('#9e855c', 0.65, ...rect(10.7, 10.7, 229.3, 289.3))
    g.globalAlpha = shade
    g.save()
    trace(rect(12, 12, 228, 288))
    g.clip()
    for (const type of passes) inkPass(d, type)
    g.restore()
    if (passes.includes('line')) {
      emboss(d, 201, 262, 20, '#f6c17b')
      if (layer === 'line') {
        g.globalAlpha *= alpha
        emboss(d, 201, 262, 20, vermilion)
      }
    }
  }
  // Grazing light slides across the physical normal as the stock turns.
  const nx = front ? cam.z[0] : -cam.z[0],
    ny = front ? cam.z[1] : -cam.z[1]
  const light = Math.max(0, -0.46 * nx - 0.61 * ny + 0.64 * Math.abs(cam.z[2]))
  const offset = 145 + 165 * nx + 7 * Math.sin(time * 0.95)
  fill('rgba(16,36,38,' + 0.19 * (1 - light) + ')', ...face)
  fill(
    gradient(offset - 148, 35, offset + 83, 197, '#fffbdc00', '#fffbdc08', '#fffbdc28', '#fffbdc00'),
    ...face,
  )
  stroke('#fffce6ad', 1, ...rect(1, 1, 239, 299))
  if (layer !== 'line') stroke('#fffadb51', 0.72, ...fibreLines)
  g.restore()
}

function shadow(g, cam, z, lift, opacity) {
  const p = drawing(g, (x, y) => cam.point(x, y, z))
  for (let i = 11; i >= 0; i--) {
    g.save()
    const radius = i * 0.89 * (1 + lift * 0.2)
    g.translate(1.6 + lift * 1.8 + i * 0.38, 2.4 + lift * 2.15 + i * 0.53)
    g.globalAlpha *= opacity * (0.006 + 0.044 * (1 - i / 11) ** 1.6)
    p.fill(ink, ...p.rect(-radius, -radius, 240 + radius, 300 + radius))
    g.restore()
  }
}

function plate(g, cam, mid, thickness, layer, alpha, time, passes) {
  const near = mid + thickness / 2,
    far = mid - thickness / 2
  const side = (x, y, u, v, color) => {
    const p = cam.point
    const corners = [p(x, y, near), p(u, v, near), p(u, v, far), p(x, y, far)]
    g.beginPath()
    for (const q of corners) g.lineTo(...q)
    g.closePath()
    g.fillStyle = color
    g.fill()
    g.lineWidth = 0.6
    g.strokeStyle = '#7a7868'
    g.stroke()
  }
  g.save()
  if (layer === 'line') g.globalAlpha *= alpha
  if (cam.x[2] * cam.focal > 120) side(240, 0, 240, 300, '#b39d7c')
  if (cam.x[2] * cam.focal < -120) side(0, 0, 0, 300, '#d8cdb4')
  if (cam.y[2] * cam.focal > 150) side(0, 300, 240, 300, '#b19a78')
  if (cam.y[2] * cam.focal < -150) side(0, 0, 240, 0, '#e5d6b5')
  g.restore()
  const sight = cam.z[2] * cam.focal
  if (sight > near || sight < far)
    surface(g, cam, sight > near ? near : far, layer, alpha, g.globalAlpha, time, passes)
}

// Reuse the actual camera and stock geometry for attachments and for the
// painter. Back faces and edges are culled against the perspective eye.
export function printScene(state = {}) {
  const open = clamp(state.open ?? 1)
  const layer = ['base', 'line', 'motif', 'foil', 'guide'].includes(state.layer) ? state.layer : 'all'
  const passes = layer !== 'all' ? [layer] : state.layers?.length
    ? state.layers.slice(0, 3).map(plateType)
    : ['base', 'line']
  const split = passes.length > 1 ? clamp(state.split) : 0
  const flip = clamp(state.flip)
  const voice = clamp(state.level)
  const gap = 92 * split
  const stock = Math.min(13, Math.max(2, Number(state.thickness) || 5.8))
  const cam = camera(
    0.21 + Math.PI * flip + 0.68 * split - (1 - open) * 0.87 + 0.024 * voice,
    0.145 + 0.23 * split - 0.23 * (1 - open) + voice * 0.022,
    -0.089 + 0.11 * split + 0.11 * (1 - open) + 0.017 * voice,
    gap + stock / 2,
    0.76 + 0.24 * open,
  )
  const pieces = split ? passes.map((pass, index) => ({
    id: index,
    mid: gap * (2 * index / (passes.length - 1) - 1),
    thickness: index ? 1.6 : stock,
    layer: index ? 'line' : 'base',
    opacity: index ? smooth(split * 3) : 1,
    passes: [pass],
  })) : [{ id: 0, mid: 0, thickness: stock, layer, opacity: 1, passes }]
  for (const piece of pieces) {
    const eye = cam.z[2] * cam.focal - piece.mid
    const sign = Math.sign(eye)
    piece.face = Math.abs(eye) <= piece.thickness / 2 ? 'edge' : eye < 0 ? 'back' : 'front'
    const corners = [[0, 0], [240, 0], [240, 300], [0, 300]]
    piece.edges = [-1, 1].map(side =>
      corners.map(([x, y]) => cam.point(x, y, piece.mid + side * piece.thickness / 2)))
    const z = piece.mid + sign * piece.thickness / 2
    piece.dock = cam.point(cam.x[0] > 0 ? 240 : 0, 150, z)
  }
  if (cam.z[2] < 0) pieces.reverse()
  return { open, cam, pieces, passes }
}

/** Centred print. The caller owns canvas position, camera scale and clock. */
export function drawPrint(ctx, state = {}) {
  const { open, cam, pieces } = state.scene || printScene(state)
  if (!open) return
  const time = Number.isFinite(state.time) ? state.time : 0
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.globalAlpha *= smooth(open * 2)
  for (const { mid, thickness, layer, opacity, passes } of pieces) {
    if (!state.lightweight)
      shadow(ctx, cam, mid - thickness / 2, Math.max(0, mid / 92), opacity * 0.88)
    plate(ctx, cam, mid, thickness, layer, opacity, time, passes)
  }
  ctx.restore()
}
