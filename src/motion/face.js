// A small ink portrait, drawn in a local 160-square. No text, images or
// random state: the same expression can be sampled at any point in a talk.
const ink = '#212924',
  hair = '#172421',
  pine = '#326859',
  moss = '#789984',
  paper = '#fff6dc'
const clay = '#c74b30',
  peach = '#e58b6c',
  gold = '#d99433',
  blue = '#477e82'
const clamp = (x) => Math.max(0, Math.min(1, x))
const taper = (x) => Math.exp(-x * x)
const moods = {
  joy: [-0.055, -2, 1],
  surprise: [0.04, -4, 1.3],
  worry: [-0.066, 2, 0.56],
  relief: [-0.084, 2, 0.44],
  frustration: [0.018, 3, 0.79],
  confused: [-0.15, 1, 0.58],
  pride: [0.083, -3, 0.75],
  awkward: [0.096, 1, 0.56],
}

function pen(g) {
  function path(fill, stroke, width, ...parts) {
    g.beginPath()
    g.moveTo(...parts[0])
    for (let i = 1; i < parts.length; i++) {
      const p = parts[i]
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
      g.strokeStyle = stroke
      g.lineWidth = width
      g.stroke()
    }
  }
  const mark = (color, size, ...pts) => path(null, color, size, ...pts)
  const paint = (color, ...pts) => path(color, null, 0, ...pts)
  function spot(x, y, rx, ry, c, angle = 0) {
    g.beginPath()
    g.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2)
    g.fillStyle = c
    g.fill()
  }
  // A quadratic brush pull. The second edge comes back with a little less
  // pressure. The strays run along the stroke in paper space, not screen space.
  function pull(c, w, x, y, u, v, a, b) {
    const l = Math.hypot(a - x, b - y) || 1,
      nx = ((y - b) * w) / l,
      ny = ((a - x) * w) / l
    paint(c, [x, y], [u - nx, v - ny, a, b], [u + nx * 0.8, v + ny * 0.8, x, y])
    mark(c, 0.74, [x + nx * 0.16, y + ny * 0.16], [u + nx, v + ny, a * 0.9 + u * 0.1, b * 0.9 + v * 0.1])
  }
  return { path, mark, paint, spot, pull }
}

function robe(g, p, time, level) {
  const { path, mark, paint, pull } = p
  g.save()
  g.translate(0, Math.sin(time * 2) * 0.85 - level)
  path(
    pine,
    ink,
    2.6,
    [36, 139],
    [42, 127, 58, 121, 72, 119],
    [95, 117, 115, 125, 123, 138],
    [112, 154, 55, 158, 36, 139],
  )
  paint('#5d9179', [37, 139], [52, 124, 63, 127], [72, 149, 52, 148])
  pull('#27483e', 5, 43, 144, 54, 122, 86, 122)
  pull('#9eb59a', 3, 101, 149, 112, 134, 117, 136)
  path(paper, ink, 2.1, [52, 125], [67, 120], [92, 141], [81, 149], [52, 125])
  path('#fff6dc', ink, 2.1, [69, 151], [91, 123], [109, 125], [82, 152])
  pull(moss, 2.7, 78, 148, 88, 133, 104, 126)
  mark('#25483c', 1.5, [109, 137], [106, 143, 107, 146])
  g.restore()
}

function head(g, p, mood, t, energy) {
  const { paint, path, spot, pull, mark } = p
  // Two ink knots, a cinnabar tie and the loose tip of a bamboo pin.
  g.save()
  g.translate(69, 43)
  g.scale(1, 1 - 0.1 * energy)
  g.rotate(-0.06 + 0.07 * Math.sin(2.4 * t) + energy * 0.09)
  paint(hair, [-18, 0], [-38, -24, -6, -35, 7, -27], [22, -22, 14, -8, 10, 0])
  paint(hair, [-13, -26], [2, -43, 30, -23, 13, -11], [3, -4, -9, -11])
  pull(hair, 2.9, -23, -6, -39, -32, -5, -28)
  pull(hair, 3.1, 7, -26, 33, -25, 18, -7)
  pull('#758174', 3.6, -19, -12, -19, -26, -6, -25)
  pull('#677369', 1.5, -14, -12, -14, -21, -3, -25)
  pull('#56675c', 2, 6, -25, 18, -21, 13, -14)
  g.translate(0, -4.5)
  mark('#633721', 3.6, [-27, -4], [30, -18])
  mark('#d49141', 1.7, [-27, -5], [30, -19])
  spot(31, -18, 4.3, 4.3, clay)
  spot(30, -19, 1.3, 1.3, paper)
  path(clay, '#662f25', 1.5, [-15, 0], [-18, -7], [-2, -14, 11, -10], [14, -3], [-4, -1])
  pull('#ffe1a2', 2.2, -13, -5, 1, -10, 10, -7)
  g.restore()
  // Ears are tucked under the silhouette, with just the inner tick visible.
  for (const right of [false, true]) {
    g.save()
    if (right) {
      g.translate(160, 1)
      g.scale(-1, 1)
    }
    path('#ffe8c9', ink, 3.2, [33, 86], [16, 77, 14, 103, 34, 105], [39, 101])
    mark('#ba7054', 2, [24, 92], [29, 90, 29, 99])
    g.restore()
  }
  path(
    paper,
    ink,
    3.65,
    [30, 83],
    [27, 50, 53, 34, 82, 35],
    [113, 34, 134, 54, 130, 85],
    [142, 117, 112, 133, 80, 133],
    [51, 134, 21, 118, 30, 83],
  )
  paint(
    '#db995832',
    [32, 102],
    [41, 130, 102, 134, 126, 107],
    [116, 131, 85, 132],
    [54, 134, 32, 117, 32, 102],
  )
  pull('#573d27', 1.4, 35, 114, 52, 136, 77, 132)
  pull('#68492f', 1.2, 105, 129, 132, 120, 132, 96)
  // A light wash across the forehead changes with the temperature of the face.
  if (['worry', 'awkward', 'frustration'].includes(mood)) {
    const wash = g.createLinearGradient(80, 48, 80, 91)
    wash.addColorStop(0, mood === 'frustration' ? '#df664b92' : '#538e9187')
    wash.addColorStop(1, '#b1b48600')
    paint(wash, [33, 90], [23, 13, 135, 17, 127, 90])
  }
  // The hairline splits into dry pointed wisps, with the same cowlick in all moods.
  paint(
    hair,
    [28, 91],
    [19, 61, 40, 34, 66, 34],
    [92, 25, 139, 43, 131, 89],
    [124, 83, 123, 75, 119, 70],
    [111, 65, 106, 60, 101, 52],
    [101, 57, 104, 62, 107, 64],
    [92, 61, 85, 54, 82, 49],
    [71, 62, 58, 62, 47, 65],
    [56, 61, 62, 56, 64, 52],
    [58, 59, 45, 62, 39, 73],
    [35, 80, 36, 92, 33, 95],
  )
  pull(hair, 3.6, 24, 82, 18, 53, 52, 38)
  pull(hair, 2, 84, 31, 138, 35, 134, 81)
  pull(hair, 3, 36, 93, 36, 74, 49, 65)
  pull(hair, 2.6, 94, 55, 101, 66, 111, 66)
  pull('#617267', 3, 35, 68, 39, 48, 66, 42)
  pull('#a3ab90', 1.2, 42, 60, 46, 53, 56, 49)
  pull('#697c6b', 2.7, 88, 37, 114, 39, 122, 58)
  pull('#657364', 1.6, 92, 42, 108, 49, 112, 55)
  // A layered blush and tiny brush hatches, large enough to survive a thumbnail.
  for (const x of [47, 113]) {
    const hot = mood === 'awkward' || mood === 'frustration'
    spot(x, 103, 13, 7, hot ? '#de634273' : '#ed896457', -0.09)
    spot(x + 1, 102, 9, 5, '#e9765035', 0.08)
    for (let i = -1; i <= 1; i++) pull('#bd563d', 2.1, x + i * 5 - 1, 106, x + i * 5, 103, x + i * 5 + 2, 99)
  }
}

function expression(g, p, m, t, level, k, blink) {
  const { paint, path, mark, spot, pull } = p
  const rise = k * 3 + level * 1.6
  const look = Math.sin(t * 1.65)
  function eye(x, y, w, h, pupil, dx = 0) {
    g.save()
    g.translate(x, y)
    g.scale(1, blink)
    spot(0, 0, w, h, ink, 0.04)
    if (pupil) {
      spot(0.2, 0, w - 2.5, h - 2.6, '#fffdf1')
      spot(dx + 0.82 * look, -0.4, pupil, pupil * 1.12, hair)
    }
    spot(dx - 1.4, -2, 1.6, 1.7, '#fffdf1')
    g.restore()
  }
  function laugh() {
    const bottom = 122 + level * 4 + k * 2
    paint('#351f1b', [63, 104], [76, 108, 97, 103], [94, bottom + 7, 69, bottom + 8, 63, 104])
    paint('#d76149', [69, 115], [78, 110, 88, 113, 91, 115], [84, bottom + 2, 74, bottom + 1, 69, 115])
    pull('#f4a781', 2, 71, 116, 77, 112, 87, 115)
  }
  // Mirror only the drawing coordinates. The heights intentionally differ.
  for (const sign of [-1, 1]) {
    const a = sign === 1
    g.save()
    g.translate(80, a ? 0 : 1.1)
    g.scale(sign, 1)
    if (m === 'joy') {
      pull(ink, 5, 12, 72 - rise, 21, 61 - rise, 33, 69 - rise)
      mark(ink, 5.3, [10, 91], [19, 75 - rise, 31, 90])
      pull(ink, 3.8, 27, 86, 33, 86, 36, 83)
    } else if (m === 'surprise') {
      pull(ink, 5.7, 10, 69 - rise, 19, 56 - rise, 33, 67 - rise)
      eye(21, 86, 12, 13 + rise * 0.55, 4.3)
    } else if (m === 'worry') {
      pull(ink, 6.2, 8, 66 - rise, 16, 78, 35, 74)
      eye(21, 88, 6.5, 9, 0)
      spot(20, 93, 4, 1.8, '#8cbdbc')
    } else if (m === 'relief') {
      pull(ink, 4.4, 10, 75, 21, 65, 34, 72)
      mark(ink, 4.8, [10, 85], [19, 95 + rise, 32, 85])
      pull(ink, 3, 27, 87, 32, 89, 36, 86)
    } else if (m === 'frustration') {
      pull(ink, 8, 5, 82 + rise, 23, 74, 35, 65)
      mark(ink, 4.6, [31, 82], [13, 90], [30, 95])
    } else if (m === 'confused') {
      if (a) {
        pull(ink, 6, 8, 78, 24, 66, 33, 75)
        mark(ink, 4.8, [12, 87], [24, 84, 30, 86])
      } else {
        pull(ink, 6, 10, 66 - rise, 23, 56 - rise, 33, 70)
        eye(21, 86, 10, 12, 4.2, 2)
      }
    } else if (m === 'pride') {
      if (a) {
        pull(ink, 6, 9, 75, 24, 73, 33, 63 - rise)
        mark(ink, 4.5, [11, 85], [23, 89 + rise, 32, 80])
      } else {
        pull(ink, 6, 10, 72, 21, 60 - rise, 33, 71)
        g.save()
        g.translate(0, 81)
        g.scale(1, blink)
        path('#fffdf2', ink, 2.6, [10, 1], [26, 3, 32, -1], [28, 13, 11, 14, 10, 1])
        spot(17, 5, 4.1, 4.3, ink)
        mark(ink, 3.7, [10, 1], [22, 3, 32, -1])
        g.restore()
      }
    } else {
      pull(ink, 4.8, 11, a ? 72 : 67, 19, 73, 34, a ? 69 : 75)
      eye(20, a ? 86 : 88, 4.5, 5.2, 0)
    }
    g.restore()
  }
  pull('#854d33', 2.4, 77, 97, 78, 100, 82, 98)
  g.save()
  g.translate(0, -level * 0.7)
  if (m === 'joy') laugh()
  else if (m === 'surprise') {
    spot(80, 113, 9, 10.5 + level * 3 + k * 2, '#382019', -0.09)
    spot(80, 119, 5, 2.6 + level, '#e47659')
  } else if (m === 'worry') {
    mark(ink, 4.2, [65, 117], [72, 103 - level * 4, 86, 104, 95, 117])
    pull('#ad7351', 2.1, 76, 118, 80, 115, 85, 118)
  } else if (m === 'relief') {
    mark(ink, 4.3, [68, 110], [73, 117, 83, 117, 91, 107 - level * 4])
    pull(ink, 2.8, 87, 106, 92, 106, 93, 111)
  } else if (m === 'frustration') {
    path(
      '#fffdf1',
      ink,
      3.5,
      [62, 114],
      [69, 101 - level * 6, 91, 101 - level * 6, 98, 113],
      [101, 122, 92, 117, 80, 117],
      [69, 116, 58, 124, 62, 114],
    )
    mark('#5d3a2c', 1.9, [65, 113], [81, 108, 96, 113])
    for (const x of [75, 85]) mark('#5d3a2c', 1.5, [x, 106], [x, 115])
  } else if (m === 'confused') {
    spot(80, 111, 8 + level, 6 + level * 3, '#33211c', 0.2)
    pull(peach, 2, 76, 114, 78, 112, 83, 115)
  } else if (m === 'pride') {
    mark(ink, 4.4, [63, 107], [73, 115 + level * 6, 90, 112, 96, 101])
    pull(ink, 3, 91, 101, 97, 98, 100, 106)
  } else {
    mark(ink, 4.3, [65, 109], [76, 116 + level * 5, 89, 106, 94, 114])
    pull('#bf684a', 2, 72, 116, 80, 120, 89, 116)
  }
  g.restore()
}

function symbols(g, p, m, t, k) {
  const { paint, mark, spot, pull, path } = p
  const wobble = Math.sin(t * 3.3),
    pop = 1 + k * 0.13
  function star(x, y, r) {
    g.save()
    g.translate(x, y)
    g.rotate(wobble * 0.09)
    const w = r * (1 + wobble * 0.09) * pop
    paint(
      gold,
      [0, -w],
      [w * 0.14, -w * 0.18, w * 0.8, 0],
      [w * 0.11, w * 0.2, 0, w],
      [-w * 0.14, w * 0.2, -w * 0.8, 0],
      [-w * 0.17, -w * 0.18, 0, -w],
    )
    g.restore()
  }
  function drop(x, y, r) {
    g.save()
    g.translate(x, y + 1.6 * wobble)
    g.scale(r, r)
    path(
      '#a6d9d3',
      blue,
      2.1,
      [0, -13],
      [3, -6, 10, 0, 6, 6],
      [2, 13, -7, 10, -7, 3],
      [-7, -1, -3, -9, 0, -13],
    )
    pull('#fff9e4', 2.8, -5, 3, -4, -2, -1, -5)
    g.restore()
  }
  if (m === 'joy') {
    star(23, 39, 14)
    star(10, 54, 6)
    star(134, 33, 12)
    pull(clay, 4.4, 132, 68, 142, 64, 150, 53)
    pull(clay, 3.8, 137, 74, 144, 74, 151, 69)
  } else if (m === 'surprise') {
    g.save()
    g.translate(135, 38 - 2 * k)
    g.rotate(0.31 + wobble * 0.08)
    paint(clay, [-5, -18], [-3, -22, 6, -21, 5, -17], [1, 6], [-2, 6])
    spot(-0.5, 14, 3.7, 3.9, clay)
    g.restore()
    pull(clay, 5, 30, 51, 25, 37, 17, 32)
    pull(gold, 5, 22, 61, 14, 56, 7, 57)
  } else if (m === 'worry') {
    drop(132, 54, 1.15)
    drop(146, 68, 0.62)
    for (let i = 0; i < 3; i++)
      pull(blue, 3.3, 29 - i * 6, 37 + i * 3, 22 - i * 5, 47, 24 - i * 6, 57 + i * 4)
  } else if (m === 'relief') {
    g.save()
    g.translate(2 * wobble, 0)
    path(
      '#d6e8d8',
      pine,
      2,
      [111, 114],
      [135, 118, 133, 102, 141, 108],
      [151, 108, 153, 119, 145, 120],
      [150, 129, 136, 134, 131, 124],
      [128, 120, 119, 116, 111, 114],
    )
    g.restore()
    pull(moss, 3.6, 36, 34, 9, 35, 21, 56)
    pull(moss, 3.1, 30, 26, 8, 30, 12, 44)
  } else if (m === 'frustration') {
    g.save()
    g.translate(127, 42 - 1.8 * k)
    g.rotate(0.23 + 0.12 * wobble)
    g.scale(pop, pop)
    for (let i = 0; i < 4; i++) {
      mark(clay, 4.8, [4, -13], [4, -4, 13, -4])
      g.rotate(Math.PI / 2)
    }
    g.restore()
    mark('#b0553b', 3, [22, 67], [3, 67, 11, 56, 17, 56], [10, 47, 20, 38, 27, 44], [32, 36, 37, 41, 35, 46])
  } else if (m === 'confused') {
    g.save()
    g.translate(133, 31 - 2 * k)
    g.rotate(0.19 + wobble * 0.08)
    mark(pine, 6, [-11, -4], [-9, -18, 14, -17, 10, -3], [8, 4, -2, 4, -2, 12])
    spot(-2, 21, 4, 4, clay)
    g.restore()
    mark(moss, 3.5, [12, 46], [11, 38, 22, 37, 22, 45], [22, 49, 17, 50, 18, 55])
    spot(19, 62, 2.4, 2.4, clay)
  } else if (m === 'pride') {
    star(23, 48, 17)
    star(37, 30, 7)
    star(126, 108, 9)
    for (let i = 0; i < 3; i++)
      pull(gold, 4.1, 127 + i * 4, 55 + i * 6, 134 + i * 4, 47 + i * 8, 136 + i * 6, 37 + i * 11)
  } else {
    drop(122, 72, 1.14)
    for (let i = 0; i < 3; i++) pull(blue, 4, 26 + i * 7, 33 + i * 2, 27 + i * 7, 46, 28 + i * 7, 55 - i)
    for (let i = 0; i < 3; i++) spot(119 + i * 11, 33 + 2 * Math.sin(t * 4 - i), 3.5, 3, ink)
  }
}

export function drawFace(g, { mood = 'joy', age = 8, time = 0, level = 0, still = false } = {}) {
  if (!Object.hasOwn(moods, mood)) mood = 'joy'
  const [tilt, nod, power] = moods[mood]
  const t = still ? 0 : time,
    a = still ? 8 : Math.max(0, age),
    v = still ? 0 : clamp(level)
  const kick = still ? 0 : power * (taper((a - 0.16) / 0.105) - 0.33 * taper((a - 0.39) / 0.14))
  const blink = still ? 1 : 1 - 0.9 * taper((((a + 0.45) % 3.07) - 2.4) / 0.082)
  const p = pen(g)
  g.save()
  g.lineCap = g.lineJoin = 'round'
  robe(g, p, t, v)
  g.save()
  g.translate(80, 87.5 + nod + 1.5 * Math.sin(2 * t) - 1.7 * v - 1.6 * kick)
  g.rotate(tilt + 0.019 * Math.sin(t * 1.64) + kick * tilt * 0.36)
  g.scale(1 - 0.025 * kick, 1 + 0.019 * kick)
  g.translate(-80, -86)
  head(g, p, mood, t, kick)
  expression(g, p, mood, t, v, kick, blink)
  g.restore()
  symbols(g, p, mood, t, kick)
  g.restore()
}
