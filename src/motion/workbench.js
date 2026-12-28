// Centre-origin tabletop objects, all in paper units. The clock and the
// transition age are separate so a frozen export never needs a prior frame.
const ink = '#112f34',
  jade = '#007e73',
  mint = '#87e2c7',
  white = '#fff9eb',
  gold = '#ffbd56',
  red = '#e85c36'
const clamp = (x) => Math.max(0, Math.min(1, x))
const ease = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))
const tau = Math.PI * 2

function tools(g) {
  function shape(points, color, line = 0) {
    g.beginPath()
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
    if (line) {
      g.strokeStyle = color
      g.lineWidth = line
      g.stroke()
    } else {
      g.closePath()
      g.fillStyle = color
      g.fill()
    }
  }
  function box(x, y, w, h, r, c) {
    g.beginPath()
    g.roundRect(x, y, w, h, r)
    if (c) {
      g.fillStyle = c
      g.fill()
    }
  }
  function dot(x, y, r, c) {
    g.beginPath()
    g.arc(x, y, r, 0, tau)
    g.fillStyle = c
    g.fill()
  }
  function wash(x, y, u, v, ...stops) {
    const a = g.createLinearGradient(x, y, u, v)
    stops.forEach((c, i) => a.addColorStop(i / (stops.length - 1), c))
    return a
  }
  function line(x, y, u, v, c, w = 1) {
    shape(
      [
        [x, y],
        [u, v],
      ],
      c,
      w,
    )
  }
  // Layered penumbra stays the same physical size at every canvas zoom.
  function block(x, y, w, h, r, face, edge, lift = 7) {
    for (let i = 7; i >= 1; i--) {
      const d = (i * lift) / 8
      box(x + lift * 0.34 - d, y + lift * 1.25 - d, w + 2 * d, h + 2 * d, r + d, '#0018190d')
    }
    box(x + 2, y + 5, w, h, r, edge)
    box(x + 1, y + 2, w, h, r, '#ffffff33')
    box(x, y, w, h, r, face)
    g.lineWidth = 1
    g.strokeStyle = '#fffcef90'
    g.stroke()
  }
  function paper(x, y, w, h, r) {
    block(x, y, w, h, r, wash(x, y, x + w * 0.64, y + h, '#fffdf3', '#faf6e9', '#eee6d4'), '#b3ae95')
    g.save()
    g.clip()
    g.beginPath()
    for (let i = 0; i < 390; i++)
      g.rect(x + ((i * 31.8) % w), y + ((i * i * 0.62 + 11.17 * i) % h), 0.45 + (i % 3), 0.55)
    g.fillStyle = '#6a604b19'
    g.fill()
    g.restore()
  }
  return { shape, box, dot, wash, line, block, paper }
}

function software(g, d, s) {
  const { shape, box, dot, wash, line, block, paper } = d
  const { t, open, level, inspect, expand, focus, revise, change } = s
  g.save()
  g.transform(1, -0.08 + 0.035 * focus, 0.018, 1, -9, -13)
  const lift = (1 - open) * 16 + expand * 9
  // Back pane and the bevel on the front window.
  block(-108 + lift * 0.4, -112 - lift, 234, 209, 15, wash(0, -113, 10, 97, mint, jade), '#095553', 5)
  paper(-128, -99, 250, 215, 15)
  for (let i = 0; i < 3; i++) dot(-108 + i * 15, -81, 4.5, [red, gold, jade][i])
  box(-47, -87, 133, 12, 6, '#dce4d9')
  line(100, -85, 108, -77, ink, 1.8)
  line(108, -85, 100, -77, ink, 1.8)
  line(-127, -65, 121, -65, '#b6c7b8')
  box(-117, -55, 37, 157, 8, ink)
  for (let i = 0; i < 4; i++) {
    const y = -35 + i * 38
    if (i === (change ? 1 : 0)) box(-112, y - 13, 27, 26, 6, jade)
    if (i % 2 === 0) {
      for (const x of [-106, -97]) for (const b of [-7, 2]) box(x, y + b, 6, 6, 1.5, i === 0 ? white : mint)
    } else {
      dot(-99, y - 1, 7, mint)
      dot(-99, y - 1, 4, ink)
      if (i === 1) line(-94, y + 4, -89, y + 9, mint, 2)
      else dot(-99, y - 1, 1.5, gold)
    }
  }
  for (let i = 0; i < 3; i++) box(-67, 51 + i * 16, [105, 128, 81][i], 5, 2.5, '#9ea99d')
  g.save()
  const k = 0.92 + 0.08 * open + 0.1 * focus
  g.translate(20 - 14 * inspect, -8 - 10 * expand - 8 * focus)
  g.scale(k, k)
  block(-87, -47, 174, 94, 9, wash(-65, -45, 0, 45, '#286766', '#143d42', ink), '#09292c', 5 + expand * 5)
  for (let x = -77; x < 80; x += 13) for (let y = -35; y < 38; y += 12) dot(x, y, 0.75, '#c8f6d136')
  const pad = 30 + 5 * level + expand * 7
  for (const sign of [-1, 1]) {
    const pts = [
      [pad * sign, -19],
      [(pad + 22) * sign, 0],
      [pad * sign, 19],
    ]
    shape(
      pts.map(([x, y]) => [x + 1, y + 4]),
      '#031f24',
      9,
    )
    shape(pts, mint, 8)
  }
  const dx = 10 - 18 * revise
  line(-dx + 2, 29, dx + 2, -23, '#031f24', 9)
  line(-dx, 26, dx, -26, gold, 8)
  g.restore()
  g.restore()
  // The detached control floats on its own plane and comes forward to edit.
  const liftIn = ease((open - 0.2) / 0.8)
  g.save()
  g.translate(
    73 + 6 * expand + 6 * Math.sin(t * 1.3),
    75 + 14 * (1 - liftIn) + 4 * Math.sin(t * 1.5) - 23 * inspect,
  )
  g.rotate(0.055 - 0.1 * inspect)
  g.globalAlpha *= liftIn
  const scale = 0.77 + 0.23 * liftIn + 0.08 * inspect
  g.scale(scale, scale)
  block(-59, -42, 118, 84, 12, wash(-53, -43, 54, 40, '#c6ffe6', mint, '#4bc9ac'), '#217365', 10)
  for (let i = 0; i < 3; i++) {
    const y = -21 + 21 * i,
      x = [-14, 21, 0][i] + (i === 1 ? -34 : 16) * revise + 6 * level * Math.sin(t + i)
    line(-41, y, 41, y, i === 1 ? jade : '#469a86', 4)
    line(-41, y, x, y, ink, 4)
    dot(x + 1, y + 2, 8, '#125552')
    dot(x, y, 7.5, i === 1 ? gold : white)
    dot(x - 2, y - 2, 2.4, '#ffffff91')
  }
  g.restore()
  g.save()
  g.translate(5 + 24 * inspect + 16 * revise + 2 * Math.cos(t), 69 + 6 * Math.sin(t) - 20 * inspect)
  g.rotate(-0.22 + 0.25 * revise)
  const pointer = [
    [0, 0],
    [6, 45],
    [16, 34],
    [24, 53],
    [34, 48],
    [25, 30],
    [41, 29],
    [0, 0],
  ]
  shape(
    pointer.map(([x, y]) => [x + 1, y + 4]),
    ink,
    7,
  )
  shape(pointer, white, 5)
  shape(pointer, red)
  g.restore()
}

function media(g, d, s) {
  const { shape, box, dot, wash, line, block, paper } = d
  const { t, open, level, inspect, expand, focus, revise, change } = s
  g.transform(1, -0.035, 0.02, 1, -2, 12)
  paper(-130, -92, 260, 220, 14)
  // Hinged clapper with cut diagonal stripes.
  function slate(y, top) {
    block(-129, y, 258, 26, 5, wash(-60, y, 10, y + 28, '#335958', ink, '#0c2329'), '#081e23', 3)
    g.save()
    g.clip()
    for (let x = -122; x < 166; x += 46) {
      const skew = top ? -19 : 19
      shape(
        [
          [x, y],
          [x + 20, y],
          [x + 20 + skew, y + 26],
          [x + skew, y + 26],
        ],
        x === 16 ? gold : white,
      )
    }
    g.restore()
  }
  slate(-91, false)
  g.save()
  g.translate(-112, -94)
  g.rotate(-0.075 - 0.129 * open - 0.036 * expand + 0.19 * revise + 0.022 * Math.sin(1.7 * t))
  g.translate(112, 94)
  slate(-119, true)
  g.restore()
  shape(
    [
      [-130, -112],
      [-117, -113],
      [-91, -76],
      [-91, -66],
      [-130, -66],
    ],
    ink,
  )
  for (const [x, y] of [
    [-120, -102],
    [-120, -76],
    [-102, -76],
  ]) {
    dot(x, y, 4, '#9fb6a7')
    dot(x - 0.8, y - 0.7, 2.5, white)
  }
  // A travelling contact print. Frames use one landscape at different depths.
  g.save()
  const reel = expand * 4 + 8 * (1 - open)
  g.translate(0, -reel)
  block(-136, -52, 272, 110, 6, ink, '#08262a', 5)
  for (let i = 0; i < 23; i++) for (const y of [-48, 48]) box(-129 + i * 11.4, y, 6, 5, 1, white)
  g.save()
  box(-133, -39, 266, 83, 2)
  g.clip()
  const w = 136 + 46 * focus,
    slide = 21 * Math.sin(t * 0.66) + 27 * inspect - 23 * revise + 15 * change
  for (let j = -2; j <= 2; j++) {
    const x = (j - 0.5) * w - slide
    g.save()
    box(x, -39, w - 5, 83, 2)
    g.clip()
    const sun = x + w * 0.62 + Math.sin(t * 0.66) * 12
    box(x, -39, w, 83, 0, wash(0, -39, 0, 38, '#87dec6', '#fff2cf', '#ffbe6e'))
    dot(sun, -10, 19, red)
    for (let i = 0; i < 3; i++) {
      const pts = [[x, 45]]
      for (let u = 0; u <= w + 3; u += 3)
        pts.push([
          x + u,
          5 + i * 12 + Math.sin(u * 0.06 + j * 0.5 + t * 0.83 + i * 3) * 8 + Math.cos(0.13 * u + 2 * i) * 2,
        ])
      pts.push([x + w, 45])
      shape(pts, ['#48ae9d', '#08776d', '#153f42'][i])
    }
    for (let i = 0; i < 4; i++)
      line(sun - 19 + i * 6, 30 + i * 3, sun + 14 - i * 3, 30 + i * 3, '#fff4d587', 0.9)
    g.restore()
  }
  g.restore()
  dot(0, 2, 21, '#123737a8')
  g.strokeStyle = white
  g.lineWidth = 1.7
  g.stroke()
  shape(
    [
      [-5, -9],
      [-5, 13],
      [11, 2],
    ],
    white,
  )
  g.restore()
  // Audio envelope is decorative. It has no scale or fabricated readout.
  box(-116, 73, 232, 42, 7, '#d8ded1')
  const play = 95 * Math.sin(t * 0.58 + change * 0.8) + 9 * inspect
  for (let i = 0; i < 65; i++) {
    const x = -108 + i * 3.37
    const h = 1.5 + (11 + 4 * level) * Math.abs(Math.cos(i * 0.34 - t) * Math.sin(i * 0.92 + t * 0.3))
    line(x, 94 - h, x, 94 + h, x < play ? jade : '#7a9285', 2.2)
  }
  line(play, 67, play, 119, red, 2.4)
  shape(
    [
      [play - 6, 66],
      [play + 6, 66],
      [play + 6, 73],
      [play, 79],
      [play - 6, 73],
    ],
    red,
  )
}

function documentBook(g, d, s) {
  const { shape, box, dot, wash, line, block, paper } = d
  const { t, open, level, inspect, expand, focus, revise, change } = s
  g.rotate(-0.06 + 0.025 * focus)
  block(-112, -144, 222, 291, 10, wash(-104, -120, 91, 128, jade, '#084247'), '#0c2a2e', 8)
  for (let i = 0; i < 3; i++) box(92, -103 + i * 44, 30 + 4 * expand, 33, 5, [red, gold, mint][i])
  for (let i = 0; i < 5; i++) box(-101 - i, -136 - i, 204, 278, 6, i % 2 ? '#ccc2a9' : '#e0d9c4')
  paper(-107, -143, 207, 277, 6)
  const page = ease(1 - open) + 0.82 * expand + 0.93 * revise
  // Reflect the loose corner about the oblique crease x+y=k.
  const size = 39 + 142 * clamp(page) + 5 * Math.sin(t * 1.3) + 8 * level
  const fold = 234 - size
  box(-76, -112, 103, 10, 2, ink)
  box(-76, -94, 67, 4, 2, jade)
  for (let i = 0; i < 3; i++) line(-74, 75 + i * 14, 76, 75 + i * 14, '#939e91', 3)
  g.save()
  shape(
    [
      [-107, -143],
      [100, -143],
      [100, fold - 100],
      [fold - 134, 134],
      [-107, 134],
    ],
    white,
  )
  g.clip()
  box(-78, -115, 113, 12, 3, ink)
  box(-78, -94, 70, 5, 2, jade)
  box(51, -122, 24, 41, 1, red)
  shape(
    [
      [51, -81],
      [63, -91],
      [75, -81],
    ],
    white,
  )
  g.save()
  box(-78, -69, 154, 96, 5, '#d6eade')
  g.clip()
  g.translate(-11 + 11 * inspect, 24 - 3 * level)
  g.scale(1 + focus * 0.14, 1 + focus * 0.14)
  for (let i = 0; i < 12; i++) {
    const a = -2.79 + i * 0.197 + 0.11 * change + 0.05 * Math.sin(t)
    g.beginPath()
    g.moveTo(0, 0)
    g.arc(0, 0, 78 - i * 2, a, a + 0.183)
    g.closePath()
    g.fillStyle = i < 3 ? ink : i < 7 ? jade : i < 9 ? gold : red
    g.fill()
  }
  dot(0, 0, 23, white)
  dot(0, 0, 9, ink)
  g.restore()
  box(-78, 42, 136 * (inspect + 0.12), 10, 2, '#f8d46385')
  for (let i = 0; i < 5; i++)
    box(-78, 44 + 14 * i, [139, 151, 128, 142, 84][i], 5, 2, i === 0 ? ink : '#8d9e90')
  g.restore()
  const corner = [
    [100, fold - 100],
    [fold - 134, 134],
    [100, 134],
  ]
  g.save()
  shape(corner, wash(100 - size * 0.5, 134 - size * 0.5, 100, 134, '#cfc6ad', '#fff8ea', '#e4dfca'))
  g.clip()
  box(-68, 7, 144, 38, 3, jade)
  for (let i = 0; i < 5; i++) box(-74, 56 + i * 13, i === 4 ? 107 : 148, 4, 2, i === 0 ? ink : '#98a59c')
  g.restore()
  const flap = [corner[0], corner[1], [fold - 134, fold - 100]]
  for (let i = 11; i > 0; i--)
    shape(
      flap.map(([x, y], j) => (j === 2 ? [x - i * 0.44, y - i * 0.81] : [x, y])),
      '#112f3408',
    )
  shape(
    flap,
    wash(
      fold - 134,
      fold - 100,
      100 - size * 0.42,
      134 - size * 0.42,
      '#fffcf4',
      '#f5eedf',
      '#d6cebc',
      '#fffdf3',
    ),
  )
  line(...corner[0], ...corner[1], white, 1.5)
  for (let i = 0; i < 6; i++) {
    const y = -111 + 43 * i
    dot(-92, y, 6, '#a49b84')
    dot(-91, y, 4, ink)
    line(-116, y + 3, -93, y + 3, '#17332f80', 8)
    line(-116, y, -93, y, wash(0, y - 4, 0, y + 4, '#a87935', '#ffe59a', '#b17d29'), 7)
    line(-115, y - 1, -97, y - 1, '#fffacf', 1)
  }
}

export function drawWorkbench(
  g,
  { kind, open = 1, time = 0, level = 0, age = 8, action = '', count = 0, priorCount = 0 } = {},
) {
  const draw =
    kind === 'software' ? software : kind === 'media' ? media : kind === 'document' ? documentBook : null
  if (!draw || open <= 0) return
  const p = clamp(open),
    pulse = ease(age / 0.46) * (1 - ease((age - 1.05) / 0.88))
  const state = {
    t: time,
    open: p,
    level: clamp(level),
    inspect: action === 'inspect' ? pulse : 0,
    expand: action === 'expand' ? pulse : 0,
    focus: action === 'focus' ? pulse : 0,
    revise: action === 'revise' ? pulse : 0,
    change: clamp((priorCount + (count - priorCount) * ease(age / 0.64)) / 3),
  }
  g.save()
  g.globalAlpha *= ease(p / 0.38)
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.translate(0, 20 * (1 - p) + 2 * Math.sin(time * 1.5))
  const scale = 0.72 + 0.28 * p
  g.scale(scale, scale)
  g.rotate(0.08 * (1 - p))
  draw(g, tools(g), state)
  g.restore()
}
