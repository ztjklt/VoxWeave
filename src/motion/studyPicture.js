// Two pocket-sized workspaces. All movement is parameterised by local time,
// so a jump to a saved point needs no previous frames or shared state.
const { sin, cos, PI } = Math
const ink = '#173c36',
  coal = '#102f2e',
  copper = '#ca9345',
  teal = '#347966',
  red = '#c24227',
  jade = '#86bba0',
  silk = '#fff2cf',
  cream = '#fff9e7',
  blue = '#326b63'
const step = (t, a, b) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return u * u * (3 - 2 * u)
}
const specs = Array.from({ length: 900 }, (_, i) => [
  0.5 + 0.5 * sin(i * i * 77 + 3.8),
  0.5 + 0.5 * sin(i * 53.87),
  0.54 + 0.24 * cos(i * 32.44),
])
function begin(g) {
  g.save()
  g.lineCap = g.lineJoin = 'round'
  g.setLineDash([])
  const grad = (x, y, u, v, ...stops) => {
    const c = g.createLinearGradient(x, y, u, v)
    stops.forEach((s, i) => c.addColorStop(i / (stops.length - 1), s))
    return c
  }
  const paint = (f, s, w) => {
    if (f) {
      g.fillStyle = f
      g.fill()
    }
    if (s) {
      g.strokeStyle = s
      g.lineWidth = w
      g.stroke()
    }
  }
  const p = (arr, f, s = ink, w = 1.6) => {
    g.beginPath()
    g.moveTo(arr[0], arr[1])
    for (let i = 2; i < arr.length; i++) {
      const a = arr[i]
      if (typeof a === 'number') g.lineTo(a, arr[++i])
      else if (a.length === 4) g.quadraticCurveTo(...a)
      else g.bezierCurveTo(...a)
    }
    if (f) g.closePath()
    paint(f, s, w)
  }
  const line = (a, c = ink, w = 1.2) => p(a, null, c, w)
  const e = (x, y, rx, ry, c, s = null, w = 1.5, r = 0) => {
    g.beginPath()
    g.ellipse(x, y, rx, ry, r, 0, 2 * PI)
    paint(c, s, w)
  }
  const box = (x, y, b, h, r, c, s = ink, w = 1.6) => {
    g.beginPath()
    g.roundRect(x, y, b, h, r)
    paint(c, s, w)
  }
  function grain(x, y, b, h, n = 300, c = '#4f270f2f') {
    g.save()
    g.clip()
    g.beginPath()
    for (let i = 0; i < n; i++) {
      const [a, d, r] = specs[i]
      g.rect(x + b * a, y + h * d, r, 2 * r)
    }
    g.fillStyle = c
    g.fill()
    g.restore()
  }
  function shine(x, y, r, c = copper) {
    g.save()
    g.translate(x, y)
    g.scale(r, r)
    p([0, -1, [0.12, -0.1, 0.8, 0], [0.1, 0.08, 0, 1], [-0.12, 0.06, -0.8, 0], [-0.1, -0.08, 0, -1]], c, null)
    g.restore()
  }
  return { g, grad, p, line, e, box, grain, shine }
}
function ground({ e, line }, y) {
  e(243, y, 205, 13, '#5c48211a')
  e(236, y, 170, 8, '#23301c1f')
  for (let i = 0; i < 20; i++) {
    const x = 17 + ((i * 73) % 374),
      v = y + 12 * sin(i * 10)
    line([x, v, [x + 35, v + 0.7, x + 46 + 25 * cos(i * 7), v - 0.2]], '#51341465', 0.37 + (i % 3) * 0.24)
  }
}
// Deliberately non-periodic brush outlines; a pair of layered mountains
// echoes the landscape in the stage's lower margin.
function peaks({ p, line, grad }, x, y, w, h, seed, top, base) {
  const a = [x, y]
  for (let n = 0; n <= 62; n++) {
    const t = n / 62,
      s = seed + t * 8.5,
      d = Math.max(0, sin(PI * t)) ** 0.4
    const f = (0.49 + 0.19 * sin(s) + 0.14 * cos(2.44 * s) + 0.08 * sin(3.7 * s) + 0.037 * sin(22.35 * s)) * d
    a.push(x + t * w, y - h * f)
  }
  p(a, grad(x, y - h, x, y, top, base), ink + '80', 0.65)
  for (let i = 3; i < 60; i++) {
    const X = a[i * 2],
      Y = a[i * 2 + 1]
    line(
      [X, Y, [X + 5, Y + 2, X + (2 + 4 * cos(i * 51)), Y + (y - Y) * (0.5 + 0.38 * sin(i * 29))]],
      i % 3 ? '#132b202c' : '#fff0be71',
      0.68,
    )
  }
}
function birds({ p, g }, phase) {
  for (let i = 0; i < 4; i++) {
    const a = (phase + (0.91 * i) / 4) % 1
    g.save()
    g.translate(111 + a * 202, 108 - 48 * sin(PI * a) - 12 * (i % 3))
    g.scale(0.45 + 0.36 * sin(PI * a), 0.45 + 0.36 * sin(PI * a))
    const lift = 14 * sin(phase * PI * 12 + 0.7 * i)
    g.globalAlpha *= step(a, 0, 0.15) - step(a, 0.76, 1)
    p(
      [
        -16,
        lift,
        [-6, lift - 2, 0, -1, 1, 1],
        [6, -5, 12, -lift * 0.3 - 7, 21, -lift * 0.3 - 2],
        [11, -lift * 0.3 - 4, 7, 0, 1, 5],
        [-4, 1, -7, lift, -16, lift],
      ],
      ink,
      null,
    )
    g.restore()
  }
}
function maple({ g, p, line }, t, x, y, angle, k) {
  g.save()
  g.translate(x + 8 * sin(t * 2), y + 4 * cos(t * 1.6))
  g.rotate(angle + sin(t) * 0.27)
  g.scale(k, k * (0.8 + 0.2 * sin(2 * t)))
  p(
    [
      0,
      5,
      [-5, 10, -13, 8],
      -9,
      5,
      -17,
      -2,
      -5,
      0,
      -11,
      -13,
      -2,
      -6,
      0,
      -19,
      4,
      -6,
      12,
      -13,
      7,
      0,
      17,
      -3,
      12,
      4,
      15,
      6,
      [9, 9, 0, 5],
    ],
    red,
    '#8a3d1a',
    0.8,
  )
  for (let i = -1; i <= 1; i++) line([0, 5, i * 10, -12 + 9 * Math.abs(i)], '#ffce77', 0.6)
  line([0, 4, [1, 8, -4, 14]], '#884627', 1.35)
  g.restore()
}
function brush({ g, p, line, grad, box, e }, x, y, r, t) {
  g.save()
  g.translate(x, y)
  g.rotate(r)
  g.scale(1, 0.566)
  const shift = sin(t * 12) * 1.5
  p(
    [0, 0, [-1, -12, -15 + shift, -22, -7, -43], 7, -43, [11, -25, 3 + shift, -13, 0, 0]],
    grad(-4, -38, 0, -4, '#fdf0c9', '#948771', coal, coal),
    ink,
    1.4,
  )
  for (let i = -5; i <= 6; i += 2)
    line([i, -42, [i - 6 + shift, -31, i, -22]], i > 0 ? '#1736329a' : '#fff6d480', 0.65)
  line([0, -225, [10, -256, 21, -247, 16, -229], [8, -217, 0, -225]], red, 2.4)
  box(-6.3, -235, 12.6, 186, 5, grad(-6, 0, 6, 0, '#73401c', '#f4c566', '#bf732f', '#8c4418'), coal, 1.6)
  for (const y of [-232, -174, -105, -56]) {
    box(-7, y, 14, 5, 1, coal, ink, 0.6)
    line([-6, y + 2, 6, y + 2], copper, 0.8)
  }
  box(-8, -67, 16, 27, 3, grad(-8, 0, 8, 0, coal, '#487665', ink, coal), coal)
  for (const y of [-65, -62, -45, -42]) line([-7, y, 7, y], copper, 1.4)
  e(-2, -54, 2, 3, copper)
  line([-3, -223, -3, -183], silk, 0.9)
  g.restore()
}
// The folio is drawn around the gutter, first at rest then on a turning leaf.
function pages({ g, p, line, grad, grain }, side) {
  g.save()
  g.translate(239, 0)
  g.scale(side, 1)
  p(
    [0, 165, [43, 142, 126, 146, 188, 165], 209, 320, 208, 335, [85, 313, 20, 351], 0, 351],
    grad(10, 160, 150, 329, teal, blue, coal),
    ink,
    3,
  )
  line([5, 346, [58, 316, 154, 321, 205, 331]], copper, 1.5)
  p(
    [0, 164, [48, 123, 111, 130, 179, 151], 201, 325, [128, 317, 66, 302, 0, 340]],
    grad(0, 322, 173, 315, '#a98859', '#e2bc7e', silk, '#bc985d'),
    ink,
    1.9,
  )
  for (let i = 0; i < 6; i++) {
    line(
      [0, 337 - i * 3, [66, 299 - i * 4, 146, 316 - i * 3, 200 - i, 322 - i * 3]],
      i % 2 ? '#66482ba1' : '#fff2c1',
      0.9,
    )
    line([197 - i * 3, 315 - i * 4, 178 - i * 2, 151], i % 2 ? '#69482b96' : cream, 0.8)
  }
  p(
    [0, 161, [42, 124, 116, 120, 164, 135], 189, 303, [111, 287, 40, 294, 0, 326]],
    grad(0, 161, 189, 134, '#c2a16c', '#fff0cc', cream, silk),
    ink,
    1.8,
  )
  grain(0, 115, 196, 210, 450)
  line([5, 164, [67, 121, 145, 139, 157, 141], 178, 293, [76, 282, 8, 312], 5, 164], '#b97837', 0.91)
  line([10, 166, [67, 129, 145, 142, 153, 144], 173, 288, [80, 280, 12, 307], 10, 166], '#b97837a3', 0.66)
  g.restore()
}
function turn({ g, p, line, grad, grain }, turn) {
  if (turn === 0 || turn === 1) return
  g.save()
  g.globalAlpha *= step(turn, 0, 0.13) - step(turn, 0.87, 1)
  const a = PI * turn,
    s = sin(a),
    c = cos(a),
    u = 239 + 164 * c,
    v = 135 - 110 * s,
    x = 239 + 189 * c,
    y = 303 - 134 * s
  g.save()
  p(
    [
      239,
      161,
      [239 + 58 * c + 43 * s, 116 - 72 * s, u, v],
      [x + 11 * s, y - 93, x, y],
      [239 + 49 * c + 66 * s, 275 - 73 * s, 239, 326],
    ],
    grad(u, v, 245, 155, silk, cream, '#f1d295', '#ae8456'),
    ink,
    1.6,
  )
  g.clip()
  for (let j = 1; j <= 9; j++) {
    const f = j / 10
    const q = 239 + 164 * c * f + 42 * s * (1 - f),
      b = 151 - 93 * s * f - 18 * sin(f * PI)
    line([q, b, [q + 10 * s, b + 73, q + 26 * c * f, b + 133]], j === 1 || j === 9 ? red : '#35584e73', 0.86)
    for (let i = 0; i < 14 && j < 9; i++) {
      const z = q + 8 * c + ((26 * c * f + 6 * s) * i) / 14,
        w = b + 8 + i * 8
      if (sin(j * 6 + i * 5) < 0.77)
        line([z - 3, w, z + 2 * c, w + 1, z - 2 * c, w + 4, z + 3 * c, w + 5], '#365347a8', 1.1)
    }
  }
  g.restore()
  g.restore()
}
export function drawBookPicture(g, { time = 0, level = 0, still = false } = {}) {
  const b = begin(g),
    { p, line, e, grad, grain, box, shine } = b
  const t = still ? 0 : time,
    phase = (((t / 6 + 0.22) % 1) + 1) % 1
  if (still) level = 0
  const turning = step(phase, 0.69, 0.94)
  e(218, 186, 154, 154, grad(216, 35, 216, 206, '#f5d89770', '#fff4cc22'), '#c591453f', 1)
  e(165, 98, 36, 36, grad(165, 60, 165, 135, red, '#ec965b'))
  grain(129, 62, 72, 72, 265, '#ffd89a88')
  for (let i = 0; i < 5; i++) {
    let x = 64 + i * 6 + 8 * sin(t * 0.55 + i),
      y = 109 + i * 4
    line([x, y, x + 95 - i * 7, y], cream, 2 - i * 0.24)
  }
  peaks(b, 37, 192, 311, 133, 1.7, '#578778', '#ecdfb9')
  peaks(b, 107, 189, 274, 117, 1.1, '#224e47', '#8ca485')
  birds(b, (t / 8) % 1)
  ground(b, 339)
  maple(b, t, 68, 66, -0.5, 0.76)
  maple(b, t + 2, 415, 114, 0.54, 0.58)
  pages(b, -1)
  pages(b, 1)
  g.save()
  g.translate(236, 0)
  g.transform(1, -0.108, 0.112, 1, -18, 0)
  // Five rhythmic columns of broken ink on the right.
  for (let i = 0; i < 6; i++) {
    const x = 27 + 21 * i,
      n = 15 - ((i * 7) % 5)
    line([x - 10, 169, x - 10, 296], red + '66', 0.56)
    for (let j = 0; j < n; j++) {
      const a = 170 + j * 8
      if (i === 1 && a > 170 + 115 * step(phase, 0.09, 0.61)) break
      const d = 2 * sin(i * j + 5 * j)
      if (i !== 1 && sin(14 * j * i + i * 24 + 11 * j) > 0.85) continue
      line([x - 4, a, x + 2 + d, a + 1, x - 1, a + 3, x + 4 + d, a + 4], i === 4 ? red : '#365347d4', 1.38)
      line([x + d, a - 1, x - 3, a + 6], ink, 0.8)
    }
  }
  box(121, 264, 16, 18, 1, red, red, 0.8)
  box(123, 266, 12, 14, 1, null, silk, 0.7)
  line([126, 276, 126, 270, 132, 270, 132, 277, 129, 277, 129, 274], silk, 1)
  g.restore()
  g.save()
  g.translate(77, 146)
  g.transform(0.98, 0.135, -0.08, 0.97, 0, 0)
  peaks(b, 8, 112, 148, 125, 2.1, '#568579', '#e6d7ad')
  peaks(b, 8, 118, 151, 96, 4.3, ink, '#67977d')
  for (let i = 0; i < 13; i++)
    line([28 + i * 7, 120 + ((i * 7) % 21), 42 + i * 7 + 7 * sin(i * 2), 120 + ((i * 7) % 21)], teal, 0.72)
  p([63, 130, 71, 133, 88, 131, 83, 135, 69, 135], ink)
  p([78, 108, 76, 130, 67, 129], cream, ink, 0.92)
  p([79, 110, 87, 128, 79, 129], red, ink, 0.8)
  g.restore()
  turn(b, turning)
  // The page marker hangs below the fore edge.
  p([185, 302, 204, 306, 187, 372, 178, 358, 164, 365], red, '#812915', 1.3)
  line([188, 304, 169, 357, 178, 353, 183, 363, 200, 306], copper, 1.1)
  line([224, 324, 242, 345, [267, 356, 289, 345]], red, 2.6)
  e(292, 345, 6, 6, copper, ink, 1.3)
  for (let i = -6; i <= 6; i++)
    line([294, 345, [302, 340, 321, 349 + i, 335, 347 + i + 4 * sin(t * 2)]], i % 3 ? red : '#e88c45', 1.55)
  const lift = step(phase, 0.53, 0.68) - step(phase, 0.95, 1)
  const y = 170 + 108 * step(phase, 0.09, 0.61) - 106 * step(phase, 0.61, 0.95)
  brush(
    b,
    281 + 5 * sin(24 * PI * phase) + 61 * lift + 0.112 * y - 18,
    y - 4 + 2 * sin(36 * PI * phase) - 22 * lift,
    0.48 + 0.085 * sin(phase * PI * 4) - lift * 0.28 + level * 0.04,
    t,
  )
  maple(b, t * 0.7, 104, 344, 1.18, 1.18)
  maple(b, t * 0.64, 77, 360, -0.45, 0.51)
  shine(84, 93, 9 + 3 * sin(t * 2))
  shine(301, 50, 6 + 2 * sin(t * 3))
  g.restore()
}

function sprig({ g, line, p }, x, y, r, size, t) {
  g.save()
  g.translate(x, y)
  g.rotate(r + 0.038 * sin(t * 2))
  g.scale(size, size)
  line([0, 0, [-13, -37, -8, -84, 11, -135]], ink, 2.2)
  for (let i = 0; i < 8; i++) {
    const s = i % 2 === 0 ? 1 : -1
    g.save()
    g.translate(-8 + 0.45 * (i - 2) ** 2, -26 - i * 13)
    g.rotate(s * (1.28 - 0.093 * i + 0.04 * sin(2 * t + i)))
    const h = 49 - i * 2
    p(
      [0, 0, [-12, -h * 0.3, -7, -h * 0.85, 1, -h], [9, -h * 0.72, 10, -h * 0.2, 0, 0]],
      [teal, ink, jade, blue][i % 4],
      ink,
      1,
    )
    line([0, 0, [3, -h / 2, 0, -h * 0.84]], '#e6c980', 0.8)
    g.restore()
  }
  g.restore()
}
function circuit({ e, line, g }, x, y, r, n, t) {
  g.save()
  g.translate(x, y)
  g.rotate(r)
  for (let i = 0; i < n; i++) {
    const v = i * 9
    line([0, v, 19 + 3 * i, v, 35 + 3 * i, v - 16, 49 + i * 8, v - 16], i === 1 ? copper : teal, 1.4)
    e(50 + 8 * i, v - 16, 3.3, 3.3, silk, i === 1 ? copper : teal, 1.4)
    const s = (t * 0.65 + i / n) % 1
    const u = s * (49 + i * 8)
    e(u, v - Math.min(16, Math.max(0, u - 19 - 3 * i)), 2, 2, i === 1 ? red : jade)
  }
  g.restore()
}
function keyboard({ line, p, grad, box, g, grain }, t) {
  g.save()
  g.translate(95, 303)
  p(
    [0, 0, 219, 0, 233, 39, 233, 49, [232, 53, 228, 53], -25, 53, [-30, 54, -30, 49], -30, 40],
    grad(0, 36, 0, 53, blue, ink, coal),
    ink,
    2.1,
  )
  p(
    [
      1,
      0,
      217,
      0,
      [221, 0, 222, 5],
      233,
      39,
      [234, 43, 230, 43],
      -25,
      43,
      [-32, 43, -29, 39],
      -5,
      3,
      [-3, 0, 1, 0],
    ],
    grad(2, 2, 2, 40, '#619782', jade, blue),
    ink,
    2,
  )
  grain(-24, 1, 240, 38, 220)
  line([-25, 46, 223, 46], copper, 1.1)
  for (let j = 0; j < 4; j++) {
    const keys = 14
    for (let i = 0; i < keys; i++) {
      const long = j === 3 && i === 4
      const w = 13.4 + j * 0.97,
        h = 7.2
      const pressed = Math.max(0, 1 - 7 * Math.abs(((t * 2.2 + i * 0.41 + j * 0.15) % 8) - 1))
      const x = 4 - j * 6.25 + i * (w + 1.28),
        y = 5 + j * 9.22 + 2 * pressed
      const tone =
        (i === 0 && j === 0) || (i === 13 && j === 2)
          ? '#e67848'
          : i === 13 || (j === 3 && !long)
            ? '#cda874'
            : cream
      const keyWidth = long ? 6 * (w + 1.28) - 1.28 : w
      box(x, y, keyWidth, h + 1, 1.4, '#9b7751', ink, 0.85)
      box(x + 0.45, y - 1, keyWidth - 0.9, h - 1.3, 1.3, tone, ink, 0.81)
      line([x + 2, y, keyWidth + x - 2, y], '#ffffff9a', 0.88)
      if (long) i += 5
    }
  }
  g.restore()
}
function plug({ g, p, line, box, grad, e, grain }, y, dist, t) {
  // A small brass-edged expansion board slides into the side slot.
  g.save()
  g.translate(11 + dist * 52, y + 5 * sin(t * PI * 2) * (1 - dist))
  g.rotate((1 - dist) * 0.021 * sin(t * PI * 4))
  for (let i = 0; i < 6; i++) box(65, -23 + i * 8, 25, 5, 1, copper, ink, 1.1)
  box(1, -31, 70, 65, 6, coal, ink, 1.8)
  box(1, -34, 70, 64, 6, grad(2, -32, 63, 23, '#de7243', red, '#922c20'), ink, 1.9)
  grain(0, -32, 72, 58, 140)
  box(8, -29, 55, 53, 3, blue, ink, 1.3)
  for (let i = 0; i < 5; i++) {
    const v = -18 + i * 8
    line([15, v, 24, v, 29, v * 0.78, 47, v * 0.78, 52, v, 60, v], '#e8cb83', 1.29)
    e(14, v, 1.7, 1.7, copper, coal, 0.74)
    e(59, v, 1.7, 1.7, i === Math.floor(t * 10) % 5 ? cream : copper, coal, 0.74)
  }
  for (let i = 0; i < 6; i++) {
    line([25 + i * 4, -18, 25 + i * 4, 13], copper, 1.75)
  }
  box(22, -15, 28, 26, 2, coal, ink, 1.4)
  box(26, -11, 20, 18, 2, null, '#89ad91', 1)
  e(30, -7, 1.4, 1.4, silk)
  line([10, -31, 61, -31], '#f4bd7b')
  g.restore()
}
function consoleBody({ g, box, e, grad, line, p, grain }, t, dock) {
  // Chamfered base, vents, and brass pins of a jade-coloured CRT.
  box(142, 276, 199, 30, 10, coal, ink, 1.9)
  box(131, 271, 223, 30, 8, grad(137, 272, 137, 303, teal, ink), ink, 2)
  line([139, 295, 344, 295], copper, 1.1)
  p(
    [291, 44, 375, 65, [397, 70, 398, 91], 398, 242, [397, 256, 386, 262], 326, 289],
    grad(342, 129, 401, 129, coal, teal, '#649a86', ink),
    ink,
    2.25,
  )
  grain(329, 45, 74, 226, 280)
  for (let i = 0; i < 12; i++) {
    const v = i * 5
    line([365, 104 + v, 387, 108 + v * 0.94], coal, 2.5)
    line([365, 106 + v, 387, 110 + v * 0.94], jade, 0.63)
  }
  for (let i = 0; i < 8; i++) {
    line([365 + 3 * i, 231 - i * 0.8, 365 + 3 * i, 247 - i * 1.1], coal, 1.75)
  }
  box(99, 43, 257, 249, 30, grad(99, 43, 332, 291, '#89b799', '#3e7266', '#24554c', coal), coal, 2.8)
  grain(98, 42, 256, 253, 760)
  box(104, 47, 246, 238, 26, null, '#efce83', 1.45)
  box(110, 53, 234, 226, 21, grad(126, 52, 295, 274, cream, '#ecd3a2', '#c99b60'), ink, 2.2)
  grain(110, 52, 234, 225, 470)
  box(114, 57, 226, 216, 19, null, silk, 0.95)
  box(123, 67, 208, 163, 20, grad(122, 67, 128, 232, '#573e26', '#aa8650', silk), ink, 1.9)
  box(129, 73, 197, 151, 18, coal, ink, 1.6)
  box(139, 246, 100, 13, 4, '#9b7649', ink, 1.2)
  box(142, 249, 94, 6, 2, coal, null)
  if (dock > 0.65) line([166, 250, 218, 250], copper, 1.7)
  for (let i = 0; i < 3; i++) {
    const x = 258 + i * 11
    e(x, 252, 3.65, 3.65, (i + Math.floor(t * 3)) % 3 === 0 ? '#ffe67b' : i ? teal : red, ink, 1.1)
  }
  e(311, 252, 15, 15, blue, ink, 1.8)
  e(311, 251, 11.2, 11.2, copper, ink, 1.3)
  e(310, 249, 9, 9, grad(303, 242, 318, 258, cream, copper), ink, 1.25)
  const a = 1.8 * dock - 2
  line([310, 249, 310 + 8 * cos(a), 249 + 8 * sin(a)], ink, 1.8)
  for (let i = 0; i < 31; i++) {
    const x = 125 + i * 3.3
    line([x, 273, x + 4, 266 + sin(i * 4) * 2], '#48331175', 0.54)
  }
  line([135, 61, 318, 61], '#b596623d', 0.72)
  g.save()
  // Additional etched hatching on the underside of the frame.
  for (let i = 0; i < 24; i++)
    line([358 + i * 1.4, 266 - i * 0.55, 363 + i * 1.4, 255 - i * 0.49], '#bfc9a667', 0.71)
  g.restore()
}
function plasma({ g, grad, e, line, box }, t, level) {
  g.save()
  box(132, 76, 191, 145, 17, grad(133, 80, 295, 223, '#2b6359', '#183e39', '#0b2729'), coal, 1.5)
  g.clip()
  for (let i = 0; i < 14; i++) {
    const d = (((i * 13.35 - 11 * t) % 184) + 184) % 184
    const y = 66 + d
    const x = 144 + [0, 9, 19, 9, 9, 20, 0][i % 7]
    const w = 21 + 13 * sin(i * 3.1 + 1)
    line([x, y, x + w, y], i % 3 ? jade : '#ee9953', 3.6)
    line([x + w + 8, y, x + w + 33 + 7 * sin(i), y], silk, 3.6)
    if (i % 4 !== 0) line([x + w + 44, y, x + w + 64 + 21 * cos(i), y], i % 2 ? jade : copper, 3.6)
  }
  for (let i = 0; i < 12; i++) {
    let h = 4 + 12 * (1 + sin(i * 1.3 + t * 5)) + level * 11
    line([247 + i * 5.1, 202, 247 + i * 5.1, 202 - h], i % 3 ? jade : copper, 2.7)
  }
  for (let j = 0; j < 35; j++) line([132, 78 + j * 4.2, 324, 78 + j * 4.2], '#9cd6b51c', 0.94)
  const y = 71 + ((t * 0.5) % 1) * 160
  line([130, y, 325, y], '#b9ffb148', 1.3)
  line([201, 70, 141, 221], '#ffffff0f', 15)
  line([218, 73, 158, 224], '#ffffff0f', 5)
  line([139, 103, [136, 82, 157, 82], 201, 82], '#aed3b961', 1.6)
  g.restore()
}
function widget({ g, box, grad, e, line, p, grain }, phase, level) {
  const k = step(phase, 0.12, 0.24) - step(phase, 0.68, 0.82)
  if (!k) return
  const u = step(phase, 0.16, 0.41)
  g.save()
  g.globalAlpha *= k
  g.translate(239 + k * 101, 180 - k * 89 + 3.5 * sin(phase * PI * 4))
  g.scale(0.08 + 0.92 * k, 0.08 + 0.92 * k)
  g.rotate(0.03 - 0.11 * (1 - k))
  box(-68, -45, 149, 117, 10, '#0a231e44', null)
  box(-75, -54, 150, 117, 10, grad(-59, -54, 57, 62, cream, silk, '#e8ce93'), ink, 2.2)
  grain(-75, -52, 149, 116, 250)
  box(-75, -55, 150, 25, 9, grad(-76, -54, 76, -35, red, '#db7542'), ink, 2)
  box(-75, -40, 150, 11, 0, red, null)
  line([-75, -30, 75, -30], ink, 1.4)
  for (let i = 0; i < 3; i++) e(-60 + i * 11, -43, 3.36, 3.36, [cream, copper, jade][i], ink, 0.84)
  line([-14, -43, 60, -43], '#ffd397ab', 1.23)
  const x = -35,
    y = 14,
    r = 24 + level * 2
  e(x, y, r, r, null, '#bc9c636f', 9)
  for (const [start, end, c] of [
    [0, 0.59, blue],
    [0.61, 0.83, red],
    [0.85, 1, copper],
  ]) {
    if (u <= start) continue
    g.beginPath()
    g.arc(x, y, r, 2 * PI * (start - 0.25), 2 * PI * (Math.min(end, u) - 0.25))
    g.strokeStyle = c
    g.lineWidth = 9
    g.lineCap = 'butt'
    g.stroke()
  }
  const points = []
  for (let i = 0; i < 5; i++) {
    const h =
      5 + (26 + 18 * sin(i * 2.76 + 2)) * (step(phase, 0.21 + i * 0.026, 0.34 + i * 0.026) + level * 0.05)
    box(7 + i * 11, 35 - h, 7, h, 1, i === 3 ? red : teal, ink, 0.8)
    points.push(10 + i * 11, 22 - h * 0.8)
  }
  line(points, copper, 2)
  for (let j = 0; j < points.length; j += 2) e(points[j], points[j + 1], 2.35, 2.35, cream, red, 1)
  line([2, 37, 62, 37], ink)
  line([-57, 51, 52, 51], '#745c374d', 0.96)
  g.restore()
}
export function drawEnginePicture(g, { time = 0, level = 0, still = false } = {}) {
  const b = begin(g),
    { p, line, e, grad, grain, shine } = b
  const t = still ? 0 : time
  if (still) level = 0
  const phase = (((t / 5 + 0.41) % 1) + 1) % 1
  const dock = step(phase, 0, 0.16) - step(phase, 0.72, 0.91)
  e(237, 180, 165, 165, grad(198, 17, 245, 329, '#f5daa675', '#efd3922c', '#e69d341c'), '#c78a3449', 0.75)
  ground(b, 332)
  sprig(b, 116, 272, -0.51, 0.94, t)
  sprig(b, 368, 272, 0.61, 0.97, t * 0.7)
  circuit(b, 357, 119, -0.57, 3, t)
  circuit(b, 124, 111, -2.38, 3, t)
  for (const [x, y, r] of [
    [52, 88, 12],
    [405, 177, 7],
    [436, 137, 11],
    [248, 25, 7],
    [45, 262, 8],
  ])
    shine(x, y, r * (0.9 + 0.21 * sin(t * 4 + x)))
  // Wire to a small two-button mouse.
  line([376, 237, [473, 229, 474, 332, 394, 317]], ink, 5)
  line([376, 236, [473, 228, 474, 331, 394, 316]], jade, 1.11)
  plug(b, 180, dock, phase)
  consoleBody(b, t, dock)
  plasma(b, t, level)
  widget(b, phase, level)
  keyboard(b, t)
  g.save()
  g.translate(386 + 6 * sin(t * 2), 329 + 2 * sin(t * 4))
  g.rotate(0.12 + 0.09 * sin(t * 2))
  e(1, 18, 31, 10, '#45241233')
  p([-23, 3, [-20, -31, 20, -31, 24, 3], 28, 14, [29, 32, -29, 32, -28, 14]], blue, ink, 1.9)
  p(
    [-23, 0, [-20, -29, 20, -29, 23, 0], 26, 12, [24, 24, -24, 24, -26, 12]],
    grad(-1, -12, 2, 18, cream, '#dfc798'),
    ink,
    1.7,
  )
  grain(-22, -19, 46, 30, 42)
  line([-22, 1, [0, 6, 22, 1]], ink, 1.2)
  line([0, -20, 0, 2], ink)
  e(0, -8, 3, 5, red, ink, 1.3)
  g.restore()
  g.restore()
}

// The lockbox uses the same line work, paper grain and lacquer palette.
export { begin as studyBrushes }
