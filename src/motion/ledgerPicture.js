// Two paper mechanisms, both evaluated at the local picture clock. Rewinding
// the stage or drawing a frozen version never requires a previous frame.
const { PI, sin, cos, abs } = Math
const ink = '#17352f',
  jade = '#337464',
  vermilion = '#be4125',
  gold = '#d59a45',
  ivory = '#fff4cd',
  brown = '#6b3d22'
const smooth = (t, a, b) => {
  const p = Math.max(0, Math.min(1, (t - a) / (b - a)))
  return p * p * (3 - 2 * p)
}
const flecks = Array.from({ length: 240 }, (_, i) => [
  (i * 0.618034) % 1,
  (i * i * 0.711318) % 1,
  1 + sin(i * 7.966),
])
function kit(g) {
  g.lineCap = g.lineJoin = 'round'
  g.setLineDash([])
  function grad(x, y, x1, y1, ...cs) {
    const a = g.createLinearGradient(x, y, x1, y1)
    cs.forEach((c, i) => a.addColorStop(i / (cs.length - 1), c))
    return a
  }
  function paint(c, s, w) {
    if (c) {
      g.fillStyle = c
      g.fill()
    }
    if (s) {
      g.lineWidth = w
      g.strokeStyle = s
      g.stroke()
    }
  }
  function p(pts, c, s = ink, w = 1.5) {
    g.beginPath()
    g.moveTo(pts[0], pts[1])
    for (let i = 2; i < pts.length; i++) {
      const a = pts[i]
      if (typeof a === 'number') g.lineTo(a, pts[++i])
      else if (a.length === 4) g.quadraticCurveTo(...a)
      else g.bezierCurveTo(...a)
    }
    if (c) g.closePath()
    paint(c, s, w)
  }
  const line = (pts, s, w) => p(pts, null, s, w)
  function o(x, y, a, b, c, s = null, w = 1.3, r = 0) {
    g.beginPath()
    g.ellipse(x, y, a, b, r, 0, 2 * PI)
    paint(c, s, w)
  }
  function box(x, y, w, h, r, c, s = ink, z = 1.4) {
    g.beginPath()
    g.roundRect(x, y, w, h, r)
    paint(c, s, z)
  }
  function grain(x, y, w, h, c = '#361d0e36') {
    g.save()
    g.clip()
    g.beginPath()
    for (const [a, b, d] of flecks) {
      g.moveTo(x + w * a, y + h * b)
      g.lineTo(x + w * a + 0.3 + d * d, y + h * b - d / 2)
    }
    g.lineWidth = 0.89
    g.strokeStyle = c
    g.stroke()
    g.restore()
  }
  function star(x, y, r, c) {
    p(
      [
        x,
        y - r * 1.35,
        [x + 1, y - 1, x + r, y],
        [x + 1, y + 1, x, y + r * 1.35],
        [x - 1, y + 1, x - r, y],
        [x - 1, y - 1, x, y - r * 1.35],
      ],
      c,
      null,
    )
  }
  function dust(t) {
    for (let i = 1; i < 64; i++) {
      const a = i * 2.41,
        x = 239 + (179 + 41 * sin(43 * i)) * cos(a),
        y = 197 + (151 + 22 * cos(17 * i)) * sin(a) + 6 * sin(2 * t + i)
      if (i % 7 === 0) star(x, y, 5 + 4 * sin(t * 4 + i), gold)
      else o(x, y, 0.9 + 0.7 * cos(i), 1.4, i % 2 ? '#994314b8' : '#4374649e')
    }
    for (let j = 0; j < 7; j++) o(245, 336, 193 - 17 * j, 19 - 1.9 * j, '#132c2410')
  }
  return { g, grad, p, line, o, box, grain, star, dust }
}
function coin({ g, grad, o, line, box, grain }, x, y, r, aspect, spin) {
  g.save()
  g.translate(x, y)
  g.scale(r / 32, r / 32)
  const side = 2 + 8 * (1 - aspect)
  const brass = grad(-32, 0, 32, 0, brown, gold, ivory, '#9d5926', '#f6cf77', brown)
  box(-32, 0, 64, side, 1, brass, brown)
  o(0, side, 32, 32 * aspect, brass, brown, 1.8)
  for (let i = -31; i < 32; i += 3.3) {
    const v = Math.sqrt(1024 - i * i) * aspect
    line([i, v, i, v + side - 0.8], brown, 0.75)
  }
  g.scale(1, aspect)
  o(0, 0, 32, 32, grad(-14, -27, 10, 25, ivory, '#d39336', '#ffe398'), brown, 1.9)
  grain(-32, -32, 64, 64)
  g.rotate(spin)
  o(0, 0, 27.4, 27.4, null, brown, 1.3)
  o(0, 0, 25.8, 25.8, null, ivory, 1.4)
  box(-10, -10, 20, 20, 1, '#f8d481', brown)
  box(-7.2, -7.2, 14.4, 14.4, 0.5, '#744523', brown, 1.4)
  for (let i = 0; i < 4; i++) {
    g.rotate(PI / 2)
    o(0, 18, 4, 4.2, ivory, '#995525')
    line([-18, 16, -11, 14, -16, 11], '#995525', 1.2)
  }
  g.restore()
}
function sheet({ g, grad, p, grain, line, o }, side, offset, progress = 0) {
  g.save()
  g.scale(side, 1)
  const a = [0, -89, [37, -113, 140, -107, 165, -94], 165, 98, [112, 83, 43, 86, 0, 105]]
  p(a, grad(0, 6, 165, 6, '#c6ac83', '#fff3cf', '#fffbeb', '#fff1cc', '#f4d8ac'), brown, 1.6)
  grain(0, -105, 166, 213)
  for (let i = -1; i <= 6; i++) {
    const y = -59 + i * 20
    line(
      [13, y, [54, y - 15, 110, y - 15, 153, y - 6]],
      i === 0 ? vermilion : '#99461f82',
      i === 0 ? 1.9 : 0.86,
    )
  }
  for (const x of [13, 100, 153]) line([x, -78 - 9 * sin(x / 58), x, 76 - 8 * sin(x / 58)], '#b441299e', 1)
  for (let i = 0; i <= 6; i++) {
    const y = -46 + i * 20
    for (const [x, w] of [
      [22, 25 + 8 * sin(i + offset)],
      [59, 24 + 7 * cos(i + offset)],
      [109, 21 + 12 * sin(i + offset)],
    ]) {
      const h = x < 40 ? y - 6 : y - 10,
        c = i === 0 || (i === 3 && x === 109) ? vermilion : ink
      p([x, h, [x + 1, h - 4, x + w, h - 3], [x + w + 7, h, x + 3, h + 1]], c, null)
      o(x + w + 4, h - 2, 1, 1.4, c)
    }
  }
  if (progress > 0) {
    g.save()
    g.translate(118, 3)
    g.rotate(-0.08)
    g.beginPath()
    for (let j = 0; j <= 60 * progress; j++) {
      const a = (j * PI) / 27
      g.lineTo((29 - j * 0.09) * cos(a), 11 * sin(a) + 1.6 * cos(a * 2))
    }
    g.lineWidth = 2.2
    g.strokeStyle = vermilion
    g.stroke()
    g.restore()
  }
  g.restore()
}
function magnify(b, x, y, angle, t, level, progress) {
  const { g, grad, line, p, o, box, star } = b
  g.save()
  g.translate(x, y)
  o(-4, 12, 68, 64, '#29180633')
  g.save()
  g.rotate(angle)
  const brass = grad(0, -14, 0, 14, brown, gold, ivory, gold, brown)
  box(57, -8, 50, 16, 4, brass, brown, 2)
  box(81, -13, 99, 27, 13, grad(0, -13, 0, 13, ink, '#64a085', '#225749', ink, '#102320'), ink, 2.2)
  for (const [u, w] of [
    [78, 7],
    [88, 10],
    [102, 3],
    [159, 4],
    [166, 9],
  ])
    box(u, -14, w, 28, 3, brass, brown)
  line([109, -7, 155, -7], '#a8cbae', 1.4)
  for (let j = 0; j < 12; j++) line([110 + j * 4, 3, 108 + j * 4, 9], '#8199778c', 1)
  g.restore()
  o(0, 0, 67, 67, grad(-28, -61, 48, 54, ivory, gold, brown, gold, ivory, brown), ink, 2.7)
  o(0, 0, 61, 61, null, brown, 2)
  o(0, 0, 57, 57, '#fff9e2', ink, 3)
  // Repaint the portion below the lens at a larger scale.
  g.save()
  g.clip()
  const zoom = 1.56 + 0.08 * sin(3 * t) + 0.05 * level
  g.scale(zoom, zoom)
  g.translate(-x, -y)
  sheet(b, 1, 2, progress)
  g.restore()
  o(0, 0, 57, 57, grad(-32, -51, 31, 47, '#388378b3', '#c6f6dd47', '#fff7da47', '#5f9975ab'), ink, 2.1)
  const a = 9 * sin(2 * t)
  p(
    [-48, -11 + a * 0.3, [-46, -45, -13, -56, 9 + a, -51], [-21, -45, -31, -39, -48, -11 + a * 0.3]],
    '#fffcecdd',
    null,
  )
  line([25, 45, [38, 41, 45, 27]], ivory, 3.3)
  star(-44, -47, 9 + 6 * sin(4 * t), ivory)
  g.restore()
}
export function drawLedgerPicture(g, { time = 0, still = false, level = 0 } = {}) {
  g.save()
  const b = kit(g),
    { grad, o, p, line, box, dust, star, grain } = b
  const t = still ? 2.79 : ((time % 8) + 8) % 8,
    r = (t * PI) / 4
  dust(r)
  g.save()
  g.translate(220, 199)
  g.rotate(-0.081)
  box(-181, -111, 362, 243, 12, grad(0, -106, 0, 127, jade, '#18473e', ink), ink, 3)
  box(-176, -107, 352, 232, 8, null, gold, 1.4)
  const progress = smooth(t, 2.0, 2.77) - smooth(t, 5.2, 5.37)
  for (const s of [-1, 1]) {
    g.save()
    g.scale(s, 1)
    p([0, -85, 168, -92, 169, 115, [50, 103, 0, 121]], '#dab77f', ink, 1.9)
    for (let j = 0; j < 6; j++)
      line(
        [0, 106 + j * 2.3, [58, 82 + j * 2.1, 132, 93 + j * 2.7, 169, 100 + j * 2.5]],
        j % 2 ? ivory : '#8a552c',
        1,
      )
    g.restore()
    sheet(b, s, s > 0 ? 2 : 4, s > 0 ? progress : 0)
  }
  p([-3, -79, [-14, 31, 7, 124, -9, 158], 6, 150, 14, 162, [24, 131, 2, 23, 4, -79]], vermilion, brown)
  line([1, -53, [1, 80, 8, 143]], gold, 1)
  // The loose leaf crosses the binding after the lens moves out of its way.
  const flip = PI * smooth(t, 5.2, 6.65)
  if (flip > 0 && flip < PI) {
    const k = cos(flip),
      v = sin(flip)
    g.save()
    g.globalAlpha *= Math.min(1, v * 7)
    g.transform(k, -0.39 * v, 0, 1, 0, 0)
    sheet(b, 1, 2 + 2 * smooth(t, 5.55, 6.23), 1 - smooth(t, 5.8, 5.95))
    g.restore()
  }
  const lift = smooth(t, 4.2, 5.23) - smooth(t, 6.6, 8)
  const y = -50 + 51 * smooth(t, 0.4, 1.6) + 30 * smooth(t, 2.8, 3.65) - 81 * smooth(t, 5.55, 7.92)
  magnify(
    b,
    97 + 14 * sin(r * 3) + 58 * lift,
    y - 43 * lift,
    0.98 + 0.125 * sin(r * 2) + 0.46 * lift,
    r * 4,
    still ? 0 : level,
    progress,
  )
  g.restore()
  for (let i = 0; i < 6; i++) coin(b, 101 + 1.7 * sin(i), 339 - i * 10, 44, 0.36, 0.6)
  coin(b, 158, 339, 34, 0.45, -0.2)
  coin(b, 75, 301, 36, 0.96, -0.25)
  const c = sin(r * 2)
  coin(b, 132 + 10 * sin(2 * r), 62 + 17 * c, 36, 0.1 + 0.85 * abs(cos(2 * r)), r)
  star(52, 279, 9 + 7 * sin(4 * r), ivory)
  star(148, 37 + 17 * c, 8 + 6 * cos(6 * r), ivory)
  g.restore()
}

// Slender plum twigs and relief impressions made by the same five-petal cut.
function flower(b, x, y, r, tilt, stamp = false) {
  const { g, line, o } = b
  g.save()
  g.translate(x, y)
  g.rotate(tilt)
  g.scale(r / 18, r / 18)
  for (let i = 0; i < 5; i++) {
    g.rotate((2 * PI) / 5)
    o(0, -9, 6.35, 9, stamp ? '#ffdc83' : i % 2 ? '#cb3c23' : '#e76235', stamp ? brown : '#8f321f', 0.8)
    line([-2, -14, [1, -9, 0, 0]], stamp ? gold : ivory, 0.9)
  }
  o(0, 0, 4.6, 4.6, stamp ? vermilion : gold, brown, 0.8)
  for (let i = 0; i < 8; i++) {
    g.rotate(PI / 4)
    o(0, -5, 1, 1, ivory)
  }
  g.restore()
}
function spray(b, x, y, angle, scale, t) {
  const { g, line, p, o, grad } = b
  g.save()
  g.translate(x, y)
  g.rotate(angle)
  g.scale(scale, scale)
  p([0, 0, [31, -20, 39, -96, 84, -120], [37, -78, 46, -14, 0, 0]], ink, null)
  line([29, -34, [35, -63, 15, -81]], ink, 1.6)
  line([48, -74, [82, -71, 92, -99]], ink, 1.6)
  for (const [u, v, a, r] of [
    [22, -25, -0.41, 48],
    [23, -12, 1.1, 60],
    [33, -47, 0.94, 44],
    [46, -67, -0.27, 43],
    [58, -92, 0.61, 63],
    [62, -97, 0.21, 53],
    [85, -83, 1.3, 35],
    [19, -76, -0.68, 30],
  ]) {
    g.save()
    g.translate(u, v)
    g.rotate(a + 0.079 * sin(2 * t + v))
    g.scale(r / 50, r / 50)
    p(
      [0, 1, [-18, -20, 0, -33, 1, -54], [12, -32, 17, -12, 0, 1]],
      grad(-10, 0, 14, 0, ink, jade, '#9eb38a'),
      ink,
      1.1,
    )
    line([-1, 1, [2, -23, 1, -46]], '#d8c489', 0.8)
    for (let j = 0; j < 4; j++) line([0, -5 - j * 6, 6, -13 - j * 6], '#dddb9d', 0.6)
    g.restore()
  }
  for (const [u, v] of [
    [15, -81],
    [91, -99],
    [54, -33],
  ])
    o(u, v, 5, 7, vermilion, brown, 1.2, 0.5)
  flower(b, 34, -47, 20, 0.4 + 0.15 * sin(2 * t))
  flower(b, 80, -79, 13, -0.4 + 0.14 * cos(2 * t))
  flower(b, 16, -25, 14, -0.22)
  g.restore()
}
function note(b, top, r, lift) {
  const { g, p, line, box, o, grad, grain } = b
  g.save()
  g.translate(0, top)
  const fold = 1 - smooth(lift, 0.1, 0.84)
  if (fold > 0) {
    g.save()
    box(-137, 40 * fold, 274, 245, 0, null, null)
    g.clip()
  }
  box(-135, 0, 270, 245, 4, grad(-102, 0, 42, 198, ivory, '#fffbee', '#faedc8', '#c1ae7a'), brown, 1.85)
  grain(-135, 0, 270, 245)
  box(-126, 9, 252, 220, 1, null, '#b76c39', 0.85)
  g.save()
  box(-120, 16, 240, 102, 0, null, null)
  g.clip()
  o(-62, 56 + 5 * cos(2 * r), 27, 27, grad(0, 27, 0, 79, '#c03e21', '#e97c41'), null)
  for (let j = 0; j < 3; j++) {
    const peaks = []
    const dx = sin(r) * (3 + j * 3)
    for (let i = -134; i <= 134; i += 2) {
      const x = i + dx,
        y =
          78 +
          j * 20 +
          15 * sin(i * 0.044 + j * 37) -
          12 * cos(i * 0.078 + j) +
          1.7 * sin(i * 0.78) +
          sin(i * 5)
      peaks.push(x, y)
    }
    p(
      [-145, 132, ...peaks, 146, 132],
      grad(
        0,
        42 + j * 17,
        0,
        122,
        ...[
          ['#68a492', '#f3e6c4'],
          ['#2d6c62', '#bed1b0'],
          ['#123f39', '#397565'],
        ][j],
      ),
      null,
    )
    grain(-120, 37, 240, 83)
  }
  for (let i = 0; i < 6; i++) {
    const x = -105 + i * 18 + 23 * cos(r),
      y = 49 + i * 4
    line([x - 13, y, x + 18, y + 0.2], '#fffbea9e', 1 + (i % 3))
  }
  for (let j = 0; j < 3; j++) {
    const x = -29 + 15 * j + 24 * sin(r),
      y = 43 - 6 * j + 7 * cos(r * 2 + j)
    const wing = 6 * sin(8 * r + j)
    p(
      [
        x - 9,
        y - wing,
        [x - 6, y - 3, x, y],
        [x + 6, y - 5, x + 7, y - wing],
        [x + 5, y - 1, x, y + 2],
        [x - 5, y - 2, x - 9, y - wing],
      ],
      ink,
      null,
    )
  }
  g.restore()
  for (let j = 0; j < 3; j++) {
    const y = 131 + j * 15
    p([-109, y, [-103, y - 2, -62, y - 4, 67 - j * 24, y - 1], [35 - j * 23, y + 3, -106, y + 2]], ink, null)
    o(78 - j * 24, y, 3.5, 1.3, j ? ink : vermilion)
  }
  box(93, 126, 21, 24, 2, vermilion, brown, 0.85)
  flower(b, 104, 138, 9, 0, true)
  if (fold > 0) {
    g.restore()
    // At the horizontal crease the reverse of the top flap becomes visible.
    // Its projected length changes sign as it opens toward the viewer.
    const h = 40 * Math.max(0, 2 * fold - 1)
    g.save()
    g.globalAlpha *= Math.min(1, fold * 4)
    box(-135, 40, 270, h + 12, 0, grad(0, 40, 0, 52 + h, '#421e1157', '#421e1100'), null)
    line([-135, 40, 135, 40], brown, 1.2)
    if (h > 0) {
      const roll = 5 * sin((PI * h) / 40)
      p(
        [-135, 40, 135, 40, 135 + roll, 40 + h, [0, 39 + h, -135 - roll, 40 + h]],
        grad(0, 40, 0, 40 + h, '#dfc495', '#fff5da', '#fff6dd'),
        brown,
        1.1,
      )
      grain(-135, 40, 270, h)
      line([-126, 40 + h * 0.76, 126, 40 + h * 0.76], '#bd723d', 0.9)
    }
    g.restore()
  }
  g.restore()
}
function plane(b, x, y, angle, scale, fold) {
  const { g, p, grad, grain, line } = b
  g.save()
  g.translate(x, y)
  g.rotate(angle)
  g.scale(scale, scale)
  p([-47, -38 * fold, 60, 0, -21, 3], grad(-38, -36, -11, 1, ivory, '#a9c8b0'), ink, 2)
  grain(-48, -40, 108, 44)
  p([-21, 3, -25, 31, 60, 0], jade, ink, 2)
  p([-25, 31, -9, 11, 60, 0], '#12362e', ink, 1.8)
  p([-13, 6, 60, 0, -42, 21 * fold + 3], grad(-12, -3, 22, 21, ivory, '#fde4ac'), ink, 2)
  line([-33, -28 * fold, 39, -5], gold, 1.6)
  line([-31, 18 * fold + 2, 23, 6], vermilion, 1.35)
  g.restore()
}
export function drawMailPicture(g, { time = 0, still = false, level = 0 } = {}) {
  g.save()
  const b = kit(g),
    { grad, o, p, line, box, dust, grain, star } = b
  const t = still ? 2.1 : ((time % 8) + 8) % 8,
    r = (t * PI) / 4
  dust(r)
  spray(b, 107, 236, -0.76, 1.18, r)
  g.save()
  g.translate(232, 215 + 4 * sin(2 * r))
  g.rotate(-0.067 + 0.018 * sin(r))
  const lift = smooth(t, 0.1, 1.7) - smooth(t, 6.45, 8)
  p(
    [-155, -60, -19, -145, [0, -158, 19, -145], 155, -60, 156, 111, -156, 111],
    grad(0, -151, 0, 39, '#62997a', '#184f41', '#132e28'),
    ink,
    2.6,
  )
  grain(-155, -150, 310, 215, '#fbe6b25e')
  // The sheet slides continuously behind the lower folds, including on rewind.
  g.save()
  box(-145, -202, 290, 314, 1, null, null)
  g.clip()
  note(b, -115 - 67 * lift, r, lift)
  g.restore()
  const sea = grad(-155, -30, 154, 120, '#366e61', '#769c7d', '#205648', '#4a8070')
  p([-158, -61, 0, 33, 158, -61, 158, 121, [-3, 125, -158, 121]], sea, ink, 2.6)
  grain(-158, -61, 316, 180, '#ffe2a960')
  for (const sign of [-1, 1]) {
    g.save()
    g.scale(sign, 1)
    line([151, 97, 151, -46, 27, 28], '#f8d696', 1.5)
    line([147, 90, 147, -39, 20, 36], '#f8d696', 0.6)
    for (let j = 0; j < 12; j++) line([138, 11 + j * 7, 109, 28 + j * 7], '#24423166', 1)
    g.restore()
  }
  p(
    [-157, 116, -18, 20, [0, 9, 18, 20], 157, 116, 157, 123, -157, 123],
    grad(0, 12, 0, 122, jade, '#17483f', '#10332f'),
    ink,
    2.2,
  )
  grain(-150, 19, 305, 119, '#ffdf9d61')
  line([-139, 115, -12, 25, [0, 19, 12, 25], 139, 115, -139, 115], '#eab973', 1.6)
  line([-122, 109, -11, 33, [0, 26, 11, 33], 122, 109, -122, 109], '#d5a966', 0.76)
  for (let s of [-1, 1]) {
    g.save()
    g.scale(s, 1)
    for (let i = 0; i < 4; i++)
      line([35 + i * 6, 87, [60 + i * 7, 60 + i * 7, 66 + i * 7, 95]], '#e4bb77', 1.1)
    g.restore()
  }
  o(-2, 45, 33, 33, '#00000036')
  g.save()
  g.translate(0, 39)
  g.rotate(0.07 * sin(2 * r))
  p([-14, 9, -24, 58, -10, 50, -4, 59, 4, 9], vermilion, brown)
  p([-1, 8, 3, 68, 15, 57, 23, 63, 14, 10], '#9b2818', brown)
  for (let i = 0; i < 10; i++)
    o(21 * cos(0.2 * PI * i), 21 * sin(0.2 * PI * i), 10 + 2 * cos(i), 10 + sin(i), vermilion)
  o(0, 0, 26, 26, grad(0, -23, 0, 24, '#f57f48', '#b22217', '#9d2616'), brown, 2.2)
  o(0, 0, 22, 22, null, '#ffbe72', 1.7)
  flower(b, 0, 0, 17, 0.2, true)
  g.restore()
  g.restore()
  spray(b, 298, 367, 0.4, 1.05, r + 2)
  // A loop of ink leads the eye to the flying fold. At the end of
  // its path the message folds into the next landscape.
  const launch = smooth(t, 0, 2),
    dive = smooth(t, 4.9, 7.8)
  const x = 196 + 163 * launch - 163 * dive + 23 * sin(r * 2)
  const y = 154 - 86 * launch + 86 * dive + 12 * cos(3 * r) + 23 * sin(PI * dive)
  const turn = smooth(dive, 0, 0.34) - smooth(dive, 0.72, 1)
  g.save()
  g.setLineDash([4, 6])
  g.lineDashOffset = -t * 30
  line(
    [
      88,
      97,
      [52, 52, 91, 20, 137, 38],
      [202, 60, 163, 91, 144, 68],
      [126, 43, 189, 21, 236, 48],
      [295, 80, x - 65 * cos(turn * PI), y + 15, x - 25 * cos(turn * PI), y + 13],
    ],
    '#8f5223bd',
    1.55,
  )
  g.restore()
  const scale = 0.44 + 0.76 * (launch - dive) + 0.035 * (still ? 0 : level)

  g.save()
  g.translate(x, y)
  g.transform(cos(turn * PI), sin(turn * PI) * 0.48, -sin(turn * PI) * 0.44, 1, 0, 0)
  plane(b, 0, 0, -0.39 + 0.2 * sin(2 * r) + 0.94 * sin(PI * dive), scale, 0.84 + 0.15 * sin(r * 6))
  g.restore()
  star(x - 48 * scale * cos(turn * PI), y - 19 * scale, 7 + 5 * sin(3 * r), gold)
  g.restore()
}
