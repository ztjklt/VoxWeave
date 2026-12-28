// Two clock-driven illustrations. Curves, grain and shading live in the
// same coordinates as each moving part, including during map zooms.
const ink = '#163c36',
  dark = '#112e2c',
  green = '#447d67',
  ochre = '#c28e47',
  red = '#b84629',
  paper = '#fff5d8'
const { PI, sin, cos } = Math,
  tau = 2 * PI
const noise = Array.from({ length: 520 }, (_, i) => [
  (1 + sin(i * 19.122 + 3)) * 0.5,
  (1 + cos(i * i * 819.83)) * 0.5,
  0.5 + 0.6 * (1 + cos(i * 5.713)),
])
export function pictureBrushes(g) {
  function paint(f, c, w) {
    if (f) {
      g.fillStyle = f
      g.fill()
    }
    if (c) {
      g.strokeStyle = c
      g.lineWidth = w
      g.stroke()
    }
  }
  function path(points, f, c = ink, w = 1.65) {
    g.beginPath()
    g.moveTo(points[0], points[1])
    for (let i = 2; i < points.length; i++) {
      const v = points[i]
      if (typeof v === 'number') g.lineTo(v, points[++i])
      else if (v.length === 4) g.quadraticCurveTo(...v)
      else g.bezierCurveTo(...v)
    }
    if (f) g.closePath()
    paint(f, c, w)
  }
  function line(points, c = ink, w = 1) {
    path(points, null, c, w)
  }
  function oval(x, y, a, b, f, c, w = 1.6, r = 0) {
    g.beginPath()
    g.ellipse(x, y, a, b, r, 0, tau)
    paint(f, c, w)
  }
  function disk(x, y, r, f, c, w) {
    oval(x, y, r, r, f, c, w)
  }
  function box(x, y, a, b, r, f, c = ink, w = 1.6) {
    g.beginPath()
    g.roundRect(x, y, a, b, r)
    paint(f, c, w)
  }
  function wash(x, y, u, v, ...colors) {
    const p = g.createLinearGradient(x, y, u, v)
    colors.forEach((c, i) => p.addColorStop(i / (colors.length - 1), c))
    return p
  }
  function dust(x, y, w, h, n = 200, color = '#3c201931') {
    g.save()
    g.clip()
    g.beginPath()
    for (let i = 0; i < n; i++) {
      const [a, b, s] = noise[i]
      g.rect(x + w * a, y + h * b, s, 0.56 * s)
    }
    g.fillStyle = color
    g.fill()
    g.restore()
  }
  function turn(x, y, r, draw, s = 1) {
    g.save()
    g.translate(x, y)
    g.rotate(r)
    g.scale(s, s)
    draw()
    g.restore()
  }
  return { g, path, line, oval, disk, box, wash, dust, turn }
}
function sparkle({ turn, path }, x, y, s, color = ochre) {
  turn(
    x,
    y,
    0,
    () =>
      path(
        [0, -1, [0.09, -0.1, 0.76, 0], [0.09, 0.12, 0, 1], [-0.1, 0.1, -0.76, 0], [-0.09, -0.08, 0, -1]],
        color,
        null,
      ),
    s,
  )
}
function setting(b, t, night) {
  const { oval, line, disk, dust, wash } = b
  oval(
    238,
    201,
    186,
    157,
    wash(
      180,
      44,
      260,
      365,
      ...(night ? ['#193e40', '#415e55', '#d1ba8c'] : ['#bad0b7b0', '#e9e0bd8f', '#e5b3693b']),
    ),
    null,
    1,
    -0.33,
  )
  dust(50, 40, 380, 326, 460)
  oval(236, 201, 193, 162, null, '#ad7b399e', 1, -0.29)
  oval(242, 201, 192, 160, null, '#7685678c', 0.65, -0.43)
  if (night) {
    b.turn(
      164,
      114,
      -0.13,
      () => {
        b.g.translate(-129, -113)
        disk(129, 113, 46, '#ffdd8b21')
        disk(129, 113, 39, '#ffdd8b27')
        b.path(
          [
            137,
            80,
            [96, 76, 80, 129, 123, 145],
            [144, 152, 164, 135, 163, 114],
            [137, 138, 109, 103, 137, 80],
          ],
          '#ffefb1',
          null,
        )
      },
      1.39,
    )
  }
  for (let i = 0; i < 9; i++) {
    const y = 347 + i * 2.6
    line([57 + i * 13, y, [182, y - 4, 291, y + 3, 427 - i * 13, y - 1]], '#8b6b3e4a', 0.62)
  }
  for (const [i, [x, y]] of [
    [51, 178],
    [70, 199],
    [402, 93],
    [426, 116],
    [215, 33],
    [387, 305],
    [107, 61],
  ].entries())
    sparkle(b, x, y + 4 * sin(t + i), 5 + 4 * sin(2 * t + 2 * i), night ? '#ffe4a0' : i % 3 ? ochre : red)
}
function leaf({ turn, wash, path, line, dust }, x, y, r, s) {
  turn(
    x,
    y,
    r,
    () => {
      path(
        [0, 0, [-22, -24, -12, -50, 6, -69], [9, -53, 31, -26, 0, 0]],
        wash(-10, -20, 14, -33, '#184338', '#426f54', '#94a666'),
        ink,
        1,
      )
      dust(-14, -70, 28, 70, 90)
      line([0, 7, [-1, -17, 3, -49, 5, -61]], '#f1d591', 1.1)
      for (let j = 0; j < 5; j++) {
        const a = -8 - 8 * j
        line([1, a, [-3, a - 8, -8 + j * 0.9, a - 11]], '#d6cd8a9e', 0.8)
        line([2, a - 4, [8, a - 10, 10, a - 16]], '#d6cd8a94', 0.7)
      }
    },
    s,
  )
}
function fruit(b, t) {
  const { turn, wash, path, line, dust, oval } = b
  oval(110, 343, 60, 9, '#59341742')
  turn(112, 291, -0.05 + 0.034 * sin(2 * t), () => {
    path(
      [
        0,
        -38,
        [-51, -62, -77, -16, -43, 33],
        [-26, 60, -15, 47, 0, 50],
        [32, 60, 48, 27, 53, 3],
        [61, -39, 33, -53, 0, -38],
      ],
      wash(-24, -48, 20, 43, '#f8ab57', '#cd4a2b', '#902d22'),
      ink,
      2.2,
    )
    dust(-55, -46, 110, 102, 335)
    path([-22, -34, [-44, -35, -50, -14, -44, -6], [-37, -19, -32, -28, -22, -34]], '#ffe7b188', null)
    for (let j = 0; j < 11; j++)
      line([-31 + 6 * j, 34 + cos(j * 2), -22 + 6 * j, 25 - 9 * sin(j * 0.19)], '#78231c56', 0.82)
    line([-35, 31, [-26, 43, -18, 43, -14, 42]], '#50281e', 1)
    line([-16, -33, [-4, -25, 10, -39, 17, -34]], '#78342a', 2)
    line([-1, -31, [-6, -44, 6, -61, 13, -65]], ink, 5)
    line([-1, -33, [-2, -49, 8, -61, 13, -65]], ochre, 1.4)
    leaf(b, 1, -49, -0.86 + 0.072 * sin(3 * t), 0.82)
    leaf(b, 4, -51, 1.08 + 0.08 * cos(3 * t), 0.65)
  })
}
// The scan point follows the same polyline as the last inked sample.
function report(b, t, level) {
  const { turn, wash, box, oval, disk, path, line, dust } = b
  turn(217, 194, -0.11 + 0.018 * sin(t * 2), () => {
    const wood = wash(-5, -146, -5, -116, dark, green, ink, dark)
    box(-109, -143, 232, 30, 15, wood)
    path(
      [
        -102,
        -126,
        [-103, -137, -96, -143, -88, -143],
        116,
        -143,
        [99, -142, 98, -124, 98, -109],
        98,
        111,
        [99, 145, 74, 146, 60, 146],
        -115,
        146,
        [-98, 141, -102, 119, -102, 103],
      ],
      wash(0, -143, 0, 146, '#ffdc99', '#fffcde', '#fffae6', '#f6e4b8', '#b1854c'),
      ink,
      2,
    )
    dust(-105, -142, 205, 290, 520)
    for (let j = 0; j < 17; j++) line([-96 + j * 9, -137, -94 + j * 9, -141 - 0.8 * sin(j)], '#8c5f3558', 0.7)
    for (let j = 0; j < 32; j++) line([-96 + j * 4, 109, -92 + j * 4, 104 + 2 * sin(j)], '#8c5f3558', 0.75)
    line([-93, -116, -93, 122, 88, 122, 88, -116, -93, -116], '#c98f51', 1)
    line([-89, -113, -89, 111], ochre, 0.65)
    for (let i = -80; i <= 76; i += 13) line([i, -45, i, 29], '#b469443d', 0.85)
    for (let j = -45; j <= 29; j += 12) line([-80, j, 79, j], '#b469444d', 0.85)
    const scan = ((4 * t) / tau + 0.53) % 1
    const beat = Math.pow(Math.max(0, cos((scan - 0.49) * tau)), 14)
    turn(
      -3,
      -78,
      0.08 * sin(4 * t),
      () => {
        path(
          [
            0,
            18,
            [-11, 9, -28, -2, -17, -15],
            [-11, -22, -3, -19, 0, -13],
            [9, -26, 25, -18, 20, -5],
            [17, 4, 6, 14, 0, 18],
          ],
          wash(-6, -16, 8, 12, '#f57840', '#ac3125'),
          '#84261c',
          1.3,
        )
        line([-15, -8, [-15, -15, -10, -16, -8, -16]], '#ffcf86', 2)
      },
      1 + beat * 0.18 + level * 0.06,
    )
    for (const sign of [-1, 1]) {
      line([32 * sign, -77, 70 * sign, -77], ochre, 1.2)
      disk(73 * sign, -77, 2.8, ochre)
    }
    const ecg = [
      -80, -4, -60, -4, -52, -12, -46, -4, -26, -4, -19, 5, -8, -46, 3, 25, 11, -4, 22, -4, 30, -16, 39, -4,
      78, -4,
    ]
    line(ecg, '#b64c37ad', 2.7)
    const x = -80 + scan * 158
    let i = 2
    while (ecg[i] < x) i += 2
    const y = ecg[i - 1] + ((ecg[i + 1] - ecg[i - 1]) * (x - ecg[i - 2])) / (ecg[i] - ecg[i - 2])
    b.g.save()
    b.g.globalAlpha *= Math.min(1, scan * 15, (1 - scan) * 9)
    line([...ecg.slice(0, i), x, y], wash(x - 91, y, x, y, '#b8462900', red), 3.7)
    disk(x, y, 9, '#eb633e43')
    disk(x, y, 4, paper, red, 2)
    b.g.restore()
    for (let i = 0; i < 4; i++) {
      const y = 45 + i * 13
      disk(-71, y, 2.7, i === 0 ? red : green)
      line([-60, y, -30 + i * 2, y + 0.1], ink, 2.4)
      line([-20, y, 50 + 11 * cos(i * 2), y], green, 1.6)
    }
    box(-130, 112, 214, 34, 16, wash(0, 112, 0, 146, '#cc9456', '#fff3be', '#fff3dd', '#bb8855'), ink, 2)
    line([-110, 118, 63, 118], paper, 2)
    oval(-116, 129, 15, 17, ochre, ink)
    oval(-115, 129, 10, 12, '#765535', ink)
    oval(-115, 129, 6, 7, ink, paper, 1)
  })
}
function scope({ line, disk, oval, wash, turn }, t) {
  const x = 296 + 18 * sin(t),
    y = 280 + 22 * cos(2 * t + 0.5)
  const tube = [378, 193, [393, 214, 443, 324, 380, 342], [343, 353, x - 9, 347, x, y]]
  line(tube, ink, 15)
  line(tube, '#37766a', 9)
  line(tube, '#98ba90', 1.25)
  turn(378, 193, -0.16 + 0.035 * sin(t * 2), () => {
    for (const sign of [-1, 1]) {
      const a = [
        sign * 19,
        -102,
        [sign * 59, -118, sign * 50, -36, sign * 23, -16],
        [sign * 12, -6, 0, 0, 0, 0],
      ]
      line(a, ink, 9)
      line(a, '#d09e56', 5.5)
      line(a, paper, 1.45)
      line([sign * 42, -55, [sign * 37, -18, 0, 1, 0, 1]], ink, 13)
      line([sign * 42, -55, [sign * 37, -18, 0, 1, 0, 1]], green, 6)
      oval(sign * 18, -102, 8, 12, ink, ink, 1, sign * 0.4)
    }
    disk(0, 0, 9, ochre, ink, 2)
    disk(0, 0, 4, green, ink)
  })
  disk(x + 4, y + 5, 36, '#2e301e39')
  disk(x, y, 36, ink, dark, 2)
  disk(x, y, 32, wash(x - 18, y - 24, x + 12, y + 29, paper, ochre, '#95562d'))
  disk(x, y, 27, green, ink, 2)
  disk(x, y, 23, wash(x - 11, y - 24, x + 7, y + 27, ink, '#699f8b', ink), paper, 1.3)
  disk(x, y, 11, ochre, ink, 2)
  disk(x, y, 6, paper, ink)
}
function scene(g, { time = 0, still = false, level = 0, variant }, motion) {
  const t = still || !Number.isFinite(time) ? 0 : ((((time % 6) + 6) % 6) * tau) / 6
  g.save()
  try {
    g.beginPath()
    g.rect(0, 0, 480, 400)
    g.clip()
    g.lineJoin = g.lineCap = 'round'
    g.setLineDash([])
    const b = pictureBrushes(g)
    setting(b, t, variant === 'sleep')
    motion(b, t, still || !Number.isFinite(level) ? 0 : Math.min(1, Math.max(0, level)), variant === 'sleep')
  } finally {
    g.restore()
  }
}
export function drawVitalPicture(g, options = {}) {
  scene(g, options, (b, t, level, night) => {
    if (night) return nap(b, t)
    leaf(b, 116, 249, -0.12 + 0.08 * sin(t * 2), 1.78)
    leaf(b, 116, 249, -0.79 + 0.07 * sin(t * 2), 1.39)
    report(b, t, level)
    scope(b, t)
    fruit(b, t)
  })
}
function stopwatch(b, t, level) {
  const { turn, disk, box, line, path, wash, dust, oval } = b
  turn(306, 154, 0.23 + 0.055 * sin(t * 2), () => {
    oval(0, -101, 31, 24, null, ink, 10)
    oval(0, -101, 31, 24, null, ochre, 5)
    box(-10, -115, 20, 34, 5, ochre)
    box(-20, -119, 40, 19, 5, wash(-20, 0, 20, 0, ink, green, dark))
    for (let j = -16; j <= 16; j += 4) line([j, -115, j, -104], paper, 0.8)
    turn(-68, -73, -0.7, () => {
      box(-9, -13, 18, 27, 4, ochre)
      box(-15, -20 + level * 3, 30, 14, 4, red)
      line([-10, -16 + level * 3, 10, -16 + level * 3], paper, 1.4)
    })
    disk(0, 4, 100, dark, ink, 2)
    disk(0, 0, 100, wash(-69, -69, 74, 76, green, dark, green, ink), dark, 2)
    disk(0, 0, 92, wash(-76, -70, 81, 54, paper, ochre, '#fcd98b', ochre), ink)
    disk(0, 0, 86, wash(-20, -82, 31, 84, '#e7c78a', '#fff9e3', '#ede0be'), ink, 2)
    dust(-86, -86, 172, 172, 440)
    disk(0, 0, 65, null, '#9d613a', 0.9)
    disk(0, 0, 58, null, '#bb9056', 0.65)
    for (let j = 0; j < 60; j++) {
      const angle = (j * tau) / 60
      const x = sin(angle),
        y = -cos(angle),
        major = j % 5 === 0,
        large = j % 15 === 0
      line(
        [x * 81, y * 81, x * (major ? 68 : 75), y * (major ? 68 : 75)],
        large ? red : ink,
        large ? 4 : major ? 2.9 : 0.96,
      )
      if (major) disk(x * 60, y * 60, 2.4, large ? red : ink)
    }
    turn(0, 0, -0.72 + t, () => {
      path([-2, 17, -4, -4, 0, -49, 4, -3, 2, 17], ink, ink)
      line([0, -10, 0, -34], paper, 1)
    })
    turn(0, 0, 0.52 + 4 * t, () => {
      line([0, -73, 0, 25], red, 2.7)
      disk(0, 22, 5, paper, red, 2.4)
      path([-3, -59, 0, -75, 3, -59], red, red)
    })
    disk(0, 0, 8, ochre, ink, 2)
    disk(0, 0, 4, red, ink)
    path([-84, 5, [-90, -52, -45, -84, -7, -83], [-41, -56, -63, -17, -65, 42]], '#ffffff42', null)
  })
}
function weight({ turn, wash, line, box, dust }, t) {
  const p = sin(t * 3)
  turn(138, 130 + 19 * p, -0.47 + 0.1 * cos(t * 3), () => {
    box(-91, -11, 182, 22, 6, wash(0, -11, 0, 11, ink, '#f6e8b4', '#828d73', ink), ink, 2)
    for (let j = -28; j < 30; j += 6) line([j, -8, j - 5, 6], ink, 0.84)
    for (let side of [-1, 1]) {
      for (let [x, w, h] of [
        [33, 11, 22],
        [44, 25, 49],
        [69, 17, 38],
        [86, 9, 16],
      ]) {
        const a = side === 1 ? x : -x - w,
          metal = h < 30
        box(
          a,
          -h,
          w,
          h * 2,
          Math.min(7, w / 2),
          metal
            ? wash(0, -h, 0, h, ochre, paper, ochre, '#734c2e')
            : wash(0, -h, 0, h, ink, '#6d9c7d', green, dark, ink),
          ink,
          2,
        )
        dust(a, -h, w, h * 2, 95)
        if (!metal) {
          line([a + 4, -h + 10, a + w - 5, -h + 10], paper, 1.8)
          line([a + 5, -h + 15, a + w - 6, -h + 15], paper, 0.85)
          line([a + 4, -h + 5, a + 3, h - 6], '#bdcd9c', 0.8)
          for (let j = 0; j < 6; j++)
            line([a + 5, h - 13 - j * 3, a + w - 4, h - 18 - j * 3], '#adc49c82', 0.82)
        }
      }
    }
  })
}
function runner(b, t, level) {
  const { turn, line, wash, disk, path, dust, oval } = b
  // One contact, rise, flight and landing phase per stride. Keep the
  // tread close to the baseline during toe-off, let the loose laces trail.
  const a = t * 5,
    flight = (0.5 - 0.5 * cos(a)) ** 1.2,
    tilt = 0.17 * sin(a) + 0.052 * sin(2 * a)
  const dx = -23 * sin(a),
    height = flight * 42 + Math.abs(tilt) * 106
  oval(240 + dx * 0.48, 346, 137 - flight * 28, 11 - flight * 4, '#733d2530')
  oval(253 + dx * 0.7, 346, 113 - flight * 38, 6 - flight * 3, '#62301731')
  for (let j = 0; j < 5; j++) {
    const x = 31 + 17 * sin(a + j * 0.8),
      y = 252 + 16 * j - 27 * flight
    line([x, y, [x + 31, y + 4, x + 96, y - 8]], j % 2 ? ochre : green, j === 0 ? 3 : 1.52)
  }
  turn(
    244 + dx,
    280 - height,
    tilt,
    () => {
      // Flexible segmented outsole, hand sewn upper and heel counter.
      path(
        [
          -143,
          19,
          [-137, 36, -86, 38, -37, 44],
          [68, 66, 159, 36, 172, 8],
          [177, 44, 119, 59, 67, 62],
          [-35, 65, -87, 49, -131, 43],
          [-141, 43, -145, 33, -143, 19],
        ],
        ink,
        dark,
        2,
      )
      for (let i = 0; i < 17; i++) {
        const x = -130 + i * 16
        const y = 41 + Math.min(1, (x + 130) / 181) * 20
        if (x < 90) line([x, y - 6, x - 3, y], ochre, 3.8)
      }
      path(
        [
          -132,
          15,
          [-136, -15, -113, -54, -115, -83],
          [-109, -96, -86, -94, -80, -84],
          [-61, -61, -34, -65, -14, -69],
          2,
          -94,
          [10, -103, 27, -98, 32, -88],
          [58, -46, 80, -22, 128, -14],
          [150, -11, 168, -5, 171, 14],
          [127, 56, -35, 41, -132, 15],
        ],
        wash(-17, -89, -18, 36, '#fff6d7', '#f6dba7', '#d9b57d'),
        ink,
        2.35,
      )
      dust(-138, -90, 305, 141, 500)
      path(
        [
          -107,
          -83,
          [-92, -96, -85, -64, -41, -68],
          [-7, -73, -5, -98, 15, -95],
          [-19, -48, -63, -24, -107, -83],
        ],
        dark,
        ink,
      )
      path(
        [
          -121,
          -63,
          [-116, -79, -122, -102, -130, -113],
          [-135, -115, -142, -110, -141, -104],
          [-132, -89, -131, -65, -121, -57],
        ],
        red,
        ink,
      )
      line([-137, -105, -129, -88], paper, 1.3)
      path(
        [
          -132,
          15,
          [-130, -22, -120, -33, -119, -72],
          [-87, -70, -58, -35, -46, -13],
          [-21, 22, -23, 14, -10, 33],
        ],
        wash(-78, -65, -92, 22, green, ink),
        ink,
        2,
      )
      line([-121, -27, [-115, -42, -116, -56, -114, -61], [-96, -58, -67, -38, -62, -29]], paper, 1.3)
      path(
        [-70, 2, [-28, 11, 20, 12, 69, -1], [27, -2, 14, -18, 11, -37], [-12, -20, -42, -11, -70, 2]],
        green,
        ink,
      )
      // A brushy, split vermilion ribbon, with its fibres drawn as separate arcs.
      path(
        [
          -111,
          -10,
          [-31, -12, -17, -51, 1, -56],
          [-24, -24, -26, -17, -40, -8],
          [-18, -13, 8, -19, 33, -18],
          [-16, -9, -31, 27, -111, -10],
        ],
        red,
        '#893a26',
        1.4,
      )
      line([-93, -5, [-45, 2, -31, -23, -7, -45]], '#fda84f', 1.65)
      line([-103, -8, [-52, 3, -40, -26, -20, -34]], '#f6dc9f', 1)
      path(
        [
          -19,
          -63,
          [2, -82, 2, -92, 15, -94],
          [30, -94, 54, -46, 98, -21],
          79,
          -2,
          [43, -11, 6, -58, -19, -63],
        ],
        wash(14, -78, 47, -11, green, ink),
      )
      path(
        [88, 35, [104, 14, 123, -15, 145, -9], [160, -7, 172, 4, 172, 14], [153, 26, 132, 33, 88, 35]],
        green,
        ink,
        2,
      )
      for (let j = 0; j < 14; j++)
        line([46 + j * 4, 13 + 2 * sin(j), 49 + j * 4, 10 - 4 * cos(j * 0.6)], '#895a2f68', 0.7)
      for (let i = 0; i < 9; i++) line([113 + i * 4, 17 - i * 1.3, 118 + i * 4, 9 - i * 1.15], paper, 0.89)
      for (let i = 0; i < 5; i++) {
        const x = 3 + i * 15,
          y = -66 + i * 13
        disk(x, y, 6, ochre, dark, 1.3)
        line([x, y, [x + 4, y - 16, x + 25, y - 15]], dark, 8)
        line([x, y, [x + 4, y - 16, x + 25, y - 15]], paper, 5)
      }
      const pull = 11 * sin(a - 0.7) + 6 * level
      const bow = [
        13,
        -85,
        [-39, -141 + pull, -73, -78 + pull, 13, -85],
        [42, -151 - pull, 79, -107 - pull, 13, -85],
        [-14, -103, -34, -57 + pull, -71, -71 + pull],
      ]
      line(bow, ink, 8)
      line(bow, paper, 4.6)
      disk(13, -85, 6, paper, ink)
      path(
        [
          -137,
          4,
          [-80, 22, -9, 14, 37, 22],
          [99, 30, 138, 16, 169, 6],
          [181, 6, 177, 23, 160, 28],
          [123, 54, 14, 56, -34, 46],
          [-71, 41, -116, 38, -139, 32],
          [-148, 29, -148, 2, -137, 4],
        ],
        wash(0, 15, 0, 58, '#fff5db', '#ead29f', '#eab161'),
        ink,
        2.4,
      )
      dust(-145, 4, 320, 50, 320)
      line([-140, 13, [-79, 33, -1, 21, 49, 31], [78, 35, 138, 27, 161, 15]], ochre, 1.5)
      line([-121, 20, -64, 27], ink, 5)
      line([-120, 20, -64, 27], red, 2.5)
      for (let i = 0; i < 6; i++) line([-51 + i * 7, 36 + i, -46 + i * 7, 30 + i], green, 1.3)
    },
    1 + 0.009 * level,
  )
}
export function drawSportPicture(g, options = {}) {
  scene(g, options, (b, t, level) => {
    stopwatch(b, t, level)
    weight(b, t)
    runner(b, t, level)
  })
}
// Sleeping kitten. The ribcage rises, the ears flick and a tail tip curls
// in front of the paws while the cloud banks cross the open window.
function nap(b, t) {
  const { g, line, turn, path, wash, oval, disk, dust } = b
  for (let i = 0; i < 38; i++) {
    const [u, v] = noise[i]
    const y = 62 + v * 129,
      x = 233 + u * 156
    if (Math.hypot((x - 238) / 180, (y - 201) / 156) < 0.92)
      disk(x, y, 1.1 + 0.64 * sin(2 * t + i), '#ffeab2')
  }
  for (const [x, y, k] of [
    [249, 91, 13],
    [301, 120, 7],
    [98, 158, 8],
    [331, 100, 11],
    [236, 149, 7],
  ]) {
    sparkle(b, x, y, k + 4 * sin(3 * t + x), '#ffeab2')
  }
  for (const [x, y, k] of [
    [75, 159, 1],
    [239, 135, 1.27],
    [103, 114, 0.65],
  ]) {
    turn(
      x + k * 11 * sin(t + x),
      y,
      0,
      () => {
        path(
          [
            0,
            0,
            [23, -4, 26, -5, 35, -10],
            [46, -18, 55, -6, 61, -9],
            [84, -39, 92, -12, 116, -8],
            [127, -6, 127, -2, 155, 0],
          ],
          '#e1d5a958',
          '#d5cea777',
          0.75,
        )
        line([26, 4, 122, 4], '#f4ce886c')
      },
      k,
    )
  }
  oval(241, 337, 177, 29, '#58381722')
  path(
    [
      47,
      273,
      [81, 296, 338, 302, 429, 261],
      [438, 262, 434, 280, 419, 290],
      [446, 321, 412, 365, 287, 356],
      [130, 355, 46, 349, 51, 315],
      [57, 300, 62, 302, 47, 273],
    ],
    wash(0, 290, 0, 355, '#628f6e', '#2e695c', ink),
    dark,
    2.4,
  )
  dust(51, 282, 380, 66, 345, '#f7dc8d56')
  line([56, 298, [102, 327, 373, 342, 422, 300]], ochre, 1.7)
  line([56, 302, [113, 336, 357, 346, 422, 305]], '#eed793ba', 0.94)
  for (let j = 0; j < 15; j++) {
    const x = 88 + j * 21
    const y = 334 + 9 * sin(j * 0.22)
    path([x, y, x + 3, y - 4, x + 8, y, x + 3, y + 3], '#f3ce837c', null)
  }
  const breath = 0.5 + 0.5 * cos(2 * t)
  const fur = wash(210, 150, 340, 309, '#ffdfa0', '#df974a', '#a54829')
  path(
    [135, 273, [151, 134 - 16 * breath, 337, 126 - 23 * breath, 381, 221], [427, 312, 315, 322, 216, 306]],
    fur,
    ink,
    2.3,
  )
  dust(153, 135, 274, 181, 495)
  turn(287, 172 - 13 * breath, 0.08, () => {
    for (let j = 0; j < 4; j++) {
      const x = -39 + 24 * j
      const y = 4 + j * j * 1.6
      path(
        [
          x,
          y,
          [x - 6, y + 10, x - 3, y + 34 - j * 5, x + 11, y + 46 - j * 6],
          [x + 7, y + 21, x + 6, y + 9, x + 12, y + 2],
        ],
        '#9d4426',
        null,
      )
    }
  })
  turn(166, 240 + 2 * breath, 0.08 - 0.04 * breath, () => {
    for (const side of [-1, 1]) {
      g.save()
      g.scale(side, 1)
      turn(48, -25, 0.12 * Math.pow(0.5 + 0.5 * cos(t * 4 + side), 20), () => {
        path([-27, -19, [3, -43, 27, -53, 31, -51], [44, -38, 34, 5, 30, 29]], '#e09a47', ink, 2.2)
        path([-11, -12, [3, -26, 12, -32, 27, -39], [32, -21, 27, -2, 24, 3]], '#b85232', '#803a24')
      })
      g.restore()
    }
    path(
      [-76, 7, [-77, -46, -27, -51, 0, -51], [56, -52, 107, -12, 66, 30], [29, 69, -64, 63, -76, 7]],
      wash(-36, -39, 18, 49, '#efb458', '#ffe4af', '#ffecd1'),
      ink,
      2.3,
    )
    dust(-72, -49, 145, 102, 196)
    path(
      [0, -27, [-8, -7, -50, 12, -61, 25], [-45, 65, 44, 62, 61, 24], [39, 11, 14, 13, 0, -27]],
      paper,
      null,
    )
    for (const side of [-1, 1]) {
      g.save()
      g.scale(side, 1)
      path([9, -47, [10, -39, 9, -33, 13, -22], [14, -36, 22, -45, 24, -47]], '#ac4e26', null)
      line([14, 2, [25, 14, 39, 11, 45, -1]], ink, 3.4)
      line([0, 23, [5, 30, 12, 28, 16, 23]], ink, 1.6)
      oval(41, 17, 11, 4, '#cf5d3559')
      line([51, 15, [76, 7, 94, 10]], ink, 1.4)
      line([52, 21, [75, 19, 96, 26]], ink, 1.2)
      g.restore()
    }
    line([0, 12, 0, 24], ink, 2)
    path([-8, 13, [0, 11, 8, 13], [5, 19, 0, 20], [-5, 19, -8, 13]], red, ink)
  })
  for (const x of [138, 198]) {
    oval(x, 293, 29, 14, paper, ink, 1.9)
    line([x - 9, 304, x - 8, 297], ink, 1.2)
    line([x, 305, x, 297], ink, 1.2)
  }
  const tip = 11 * sin(t)
  path(
    [
      383,
      229,
      [417, 311, 346, 323, 262, 313],
      [220, 310, 189, 303, 193, 279 + tip],
      [197, 257 + tip, 228, 270 + tip, 255, 274 + tip],
      [300, 279, 368, 277, 364, 238],
    ],
    wash(216, 297, 375, 266, paper, '#f2b55e', '#c45e2c'),
    ink,
    2.3,
  )
  dust(194, 242, 206, 75)
  for (let i = 0; i < 4; i++) {
    const x = 251 + i * 29
    const y = 275 - i * i * 1.3 + tip * (1 - i / 3)
    path([x, y, [x + 9, y + 12, x + 9, y + 29], [x + 17, y + 14, x + 12, y]], '#a34524', null)
  }
}
