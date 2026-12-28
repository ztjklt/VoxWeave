import { pictureBrushes } from './vitalPicture.js'

const ink = '#133934',
  dark = '#0b2728',
  green = '#417969',
  jade = '#90bdaa',
  red = '#ba4429',
  gold = '#d5a052',
  paper = '#fff4d3'
const { sin, cos, PI } = Math,
  tau = 2 * PI
function ease(x) {
  x = Math.max(0, Math.min(1, x))
  return x * x * (3 - 2 * x)
}

function illustration(scene) {
  return (g, { time = 0, still = false, level = 0 } = {}) => {
    const t = still || !Number.isFinite(time) ? 2.25 : ((time % 6) + 6) % 6
    const voice = still || !Number.isFinite(level) ? 0 : ease(level)
    g.save()
    try {
      g.lineJoin = g.lineCap = 'round'
      g.setLineDash([])
      g.beginPath()
      g.rect(0, 0, 480, 400)
      g.clip()
      const b = pictureBrushes(g)
      const { oval, wash, dust, line, path, turn } = b
      oval(240, 200, 187, 165, wash(85, 59, 376, 320, '#e0bf7470', '#8abad176', '#7fa69060'), null, 1, -0.57)
      dust(44, 15, 390, 370, 465)
      oval(243, 199, 194, 169, null, '#bf894590', 1, -0.57)
      oval(232, 201, 185, 165, null, '#42827566', 1, -0.45)
      for (let i = 0; i < 8; i++)
        line([54 + i * 11, 339 + i * 4, [180, 345 + i * 3, 402 - i * 8, 337 + i * 4]], '#7f603843', 0.85)
      for (const [i, [x, y]] of [
        [66, 83],
        [92, 56],
        [398, 93],
        [424, 123],
        [424, 297],
        [51, 286],
      ].entries()) {
        turn(
          x,
          y + 0.8 * sin((t * tau) / 3 + i),
          0.1,
          () =>
            path(
              [0, -12, [1, -1, 8, 0], [1, 1, 0, 12], [-1, 1, -8, 0], [-1, -1, 0, -12]],
              i % 2 ? red : gold,
              null,
            ),
          0.75 + 0.23 * cos((t * tau) / 3 + i) + voice * 0.36,
        )
      }
      scene(b, t, voice)
    } finally {
      g.restore()
    }
  }
}

// Each print is drawn in its own frame, so only the landscape is cropped.
function print(b, x, y, w, h, variant = 0, drift = 0, theme = 'sea') {
  const { g, box, path, line, disk, dust, wash, turn } = b
  g.save()
  box(
    x,
    y,
    w,
    h,
    1,
    wash(
      x,
      y,
      x,
      y + h,
      ...[
        ['#6eaca0', '#f8dfab', '#f7be71'],
        [ink, '#497b72', '#ecd497'],
        ['#b73825', '#e8824a', '#fff0bc'],
      ][variant],
    ),
    null,
  )
  g.clip()
  g.translate(x, y)
  g.scale(w / 100, h / 100)
  const sun = variant === 2 ? 38 : 68
  b.oval(sun, 31, ((variant === 2 ? 27 : 16) * h) / w, variant === 2 ? 27 : 16, variant ? paper : red)
  for (let i = 0; i < 6; i++) line([5 + i * 8, 17 + i * 4, 32 + i * 9, 17 + i * 4], '#fff5c475', 1)
  path(
    [0, 52, 18, 30, 24, 39, 38, 21, 60, 57, 77, 45, 100, 53, 100, 80, 0, 80],
    variant ? '#264f4a99' : '#377c6ab4',
    null,
  )
  path([0, 48, 13, 40, 43, 64, 72, 54, 100, 32, 100, 76, 0, 76], ink, null)
  box(0, 65, 100, 36, 0, wash(0, 60, 0, 101, jade, green, ink), null)
  for (let i = 0; i < 12; i++)
    line([sun - 12 + 6 * sin(i * 7), 66 + i * 2, sun + 12 - 6 * cos(i * 7), 66 + i * 2], '#ffe4a8ac', 1.4)
  if (theme === 'alpine') {
    path([0, 87, 32, 11, 74, 75, 81, 48, 100, 82, 100, 100, 0, 100], green, ink)
    path([15, 51, 32, 11, 55, 46, 37, 34, 40, 45, 27, 35], paper, null)
    path([0, 81, [49, 63, 65, 98, 100, 75], 100, 100, 0, 100], jade, null)
    for (const [x, y, s] of [
      [10, 87, 1],
      [22, 95, 0.7],
      [72, 91, 0.5],
      [89, 99, 0.94],
    ]) {
      turn(
        x,
        y,
        0,
        () => {
          line([0, 0, 0, -47], ink, 2)
          for (let i = 0; i < 4; i++) {
            const a = 5 + i * 2,
              v = i * 10 - 60
            path([0, v, -a, v + 23, 0, v + 19, a, v + 22], ink, null)
          }
        },
        s,
      )
    }
    for (let i = 0; i < 3; i++)
      line(
        [
          54 + i * 8,
          23 - i * 5,
          [57 + i * 8, 23 - i * 5, 58 + i * 8, 27 - i * 5],
          [59 + i * 8, 21 - i * 5, 62 + i * 8, 21 - i * 5],
        ],
        dark,
        1.3,
      )
  } else if (theme === 'rail') {
    for (let i = 0; i < 4; i++) box(i * 27, 76, 4, 24, 0, ink, null)
    box(0, 75, 100, 5, 0, dark, null)
    turn(drift, 0, 0, () => {
      for (let i = 0; i < 3; i++) disk(7 + 20 * i, 70, 5, ink, gold, 1)
      box(-12, 46, 70, 21, 4, red, ink)
      box(-13, 43, 67, 5, 2, gold, ink)
      for (let i = 0; i < 5; i++) box(-3 + i * 12, 50, 8, 8, 1, paper, null)
      box(-12, 61, 70, 2, 1, gold, null)
      line([17, 43, 9, 35, 22, 29], ink, 1.6)
    })
    line([0, 29, 100, 29], dark, 1)
  } else if (variant === 1) {
    turn(50 + drift, 36, -0.17, () => {
      path(
        [
          -43,
          -12,
          [-24, -14, -8, -6, 0, 1],
          [13, -19, 25, -19, 43, -18],
          [22, -14, 15, -5, 3, 8],
          -8,
          7,
          [-16, -2, -24, -4, -43, -12],
        ],
        paper,
        null,
      )
      path([-4, 4, 14, 3, 26, 5, 11, 6, -13, 13], gold, null)
    })
  } else {
    turn(34 + drift, 79, 0.03, () => {
      path([-19, -3, -4, -38, -4, -4], paper, null)
      path([0, -3, 0, -47, [20, -27, 17, -6]], variant ? gold : red, null)
      line([0, 0, 0, -49], ink, 1.7)
      path([-24, -1, [0, 5, 26, -3], 17, 6, -14, 7], dark, ink)
      line([-14, 10, 8, 10], paper, 1)
    })
  }
  g.restore()
  box(x, y, w, h, 1, null, ink, 1)
  dust(x, y, w, h, 140)
}
function brass({ wash }, x, y, w) {
  return wash(x, y, x + w, y, '#9b6437', gold, paper, '#eac577', '#b17d43')
}

export const drawFilmShelf = illustration((b, t) => {
  const { box, path, line, disk, turn, dust, oval, wash } = b
  const lift = ease((t + 0.1) / 1.55) - ease((t - 3.2) / 1.95)
  oval(238, 342, 189, 23, '#6d3d262e')
  box(75, 133, 325, 192, 16, ink, dark, 3)
  box(84, 142, 307, 140, 9, dark, gold, 1)
  for (let i = 0; i < 3; i++) {
    const focus = i === 2
    turn(
      [146, 322, 230 + lift * 12][i],
      [184, 186, 197 - 74 * lift][i],
      [-0.18 + 0.06 * lift, 0.19, -0.09 + 0.15 * lift][i],
      () => {
        box(-77, -94, 154, 189, 4, i === 1 ? gold : paper, ink, 2.6)
        box(-71, -87, 142, 174, 2, null, '#a57541', 1)
        print(b, -66, -82, 132, 155, [1, 2, 0][i], focus ? 4 * sin((t * tau) / 6) : 0)
      },
      focus ? 1 + lift * 0.12 : 1,
    )
  }
  path([76, 173, 45, 214, 48, 332, 79, 309], green, ink, 3)
  path([396, 172, 433, 215, 429, 328, 398, 313], green, ink, 3)
  box(48, 211, 386, 130, 10, wash(45, 208, 77, 345, green, ink, dark), ink, 3)
  dust(45, 210, 392, 132, 420, '#fffcc725')
  box(55, 219, 371, 113, 6, null, gold, 1.5)
  line([59, 224, 420, 224], jade, 1)
  for (const x of [67, 413]) for (const y of [233, 321]) disk(x, y, 4, gold, ink)
  box(171, 244, 134, 57, 6, brass(b, 175, 250, 127), dark, 3)
  box(184, 253, 108, 39, 3, dark, ink)
  path([182, 271, 194, 267, 285, 267, 294, 273, 283, 285, 194, 285], brass(b, 190, 267, 100), ink, 2)
  for (const x of [180, 296]) disk(x, 272, 2, ink)
  turn(359, 299, -0.34 + 0.22 * lift, () => {
    disk(0, 6, 70, dark, ink, 2)
    disk(0, 0, 70, brass(b, -63, 0, 131), ink, 3)
    disk(0, 0, 64, ink, paper, 1.7)
    disk(0, 0, 59, wash(-30, -48, 44, 46, jade, paper, gold, green), dark, 2)
    for (let i = 0; i < 5; i++)
      turn(0, 0, (i * tau) / 5, () => {
        disk(0, -36, 16, dark, gold, 2)
        line([-13, -30, [-4, -44, 14, -39]], green, 1.5)
      })
    disk(0, 0, 15, green, ink)
    disk(0, 0, 9, gold, dark)
    disk(0, 0, 5, dark)
  })
  turn(116, 315, -0.32 - 0.06 * lift, () => {
    box(-66, -33, 136, 69, 3, paper, ink, 2)
    path(
      [-69, -39, 66, -39, 66, -11, [52, -4, 66, 4], 66, 30, -69, 30, -69, 4, [-54, -4, -69, -11]],
      red,
      ink,
      2,
    )
    box(-58, -32, 114, 55, 1, null, paper, 1.5)
    for (let i = 0; i < 8; i++) line([30, -36 + i * 8, 30, -33 + i * 8], paper, 2)
    for (let i = 0; i < 4; i++) line([37 + i * 4, -23, 37 + i * 4, 13], paper, i % 2 ? 1 : 2)
    const star = []
    for (let i = 0; i < 10; i++)
      star.push(-13 + sin((i * PI) / 5) * (i % 2 ? 10 : 23), -4 - cos((i * PI) / 5) * (i % 2 ? 10 : 23))
    path(star, paper, null)
  })
})

export const drawCamera = illustration((b, t, voice) => {
  const { turn, box, path, line, disk, dust, wash, oval, g } = b
  const focus = ease(t / 0.9) - ease((t - 1.6) / 1.4)
  const snap = ease((t - 0.76) / 0.22) - ease((t - 1.02) / 0.25)
  const glow = ease((t - 0.94) / 0.08) - ease((t - 1.02) / 0.39)
  const slide = ease((t - 1.24) / 1.35)
  const fall = ease((t - 4.65) / 1.3)
  oval(247, 331, 167, 17, '#56382626')
  turn(242, 159 + snap * 3, -0.071 + 0.02 * sin((t * tau) / 6), () => {
    const strap = [-147, -44, [-252, -68, -225, 175, -145, 113], [-122, 99, -148, 76, -150, 75]]
    line(strap, dark, 17)
    line(strap, red, 13)
    line(strap, gold, 2)
    box(-143, -103 + 8 * snap, 53, 25, 7, brass(b, -143, -100, 53), ink, 2)
    for (let i = 0; i < 10; i++) line([-139 + i * 5, -99 + 8 * snap, -139 + i * 5, -90 + 8 * snap], ink, 1)
    box(-167, -88, 334, 191, 22, wash(-157, -83, 140, 90, gold, paper, gold, jade), ink, 3)
    box(-167, -46, 334, 122, 7, wash(-157, -33, 116, 95, green, dark, green), ink, 2.5)
    dust(-167, -45, 334, 120, 500, '#f5dc9b42')
    box(-163, -41, 45, 111, 8, ink, dark, 2)
    for (let i = 0; i < 8; i++) line([-158 + i * 5, -33, -158 + i * 5, 60], '#97bb8a87', 1.5)
    path(
      [-88, -65, -56, -117, [-50, -124, -36, -124], 41, -124, [51, -124, 55, -116], 78, -64],
      brass(b, -75, -77, 152),
      ink,
      2.5,
    )
    box(-40, -113, 78, 43, 6, dark, ink, 2.4)
    box(-31, -106, 60, 25, 4, wash(-31, -106, 26, -79, jade, paper, green), gold, 1)
    for (let i = 0; i < 9; i++) line([-26 + i * 6, -103, -26 + i * 6, -84], paper, 1)
    box(85, -77, 60, 25, 5, ink, dark)
    box(92, -73, 44, 17, 3, wash(91, -73, 122, -56, jade, green, dark), gold)
    disk(108, -13, 13, red, gold, 2)
    disk(103, -17, 3, paper)
    for (let i = 0; i < 3; i++) line([112 + i * 7, 21, 112 + i * 7, 57], [red, gold, jade][i], 7)
    box(-114, 86, 228, 13, 6, dark, ink, 2)
    turn(-5, -1, focus * 0.53, () => {
      disk(0, 0, 90, dark, ink, 3)
      disk(0, 0, 85, brass(b, -80, -35, 165), dark, 2)
      disk(0, 0, 79, ink, dark, 1)
      for (let i = 0; i < 60; i++)
        turn(0, 0, (i * tau) / 60, () =>
          line([0, -77, 0, i % 5 ? -72 : -68], i % 5 ? jade : gold, i % 5 ? 1 : 3),
        )
      disk(0, 0, 64, dark, gold, 2)
      disk(0, 0, 57, wash(-42, -30, 55, 62, green, ink, dark), jade)
      const r = 29 + focus * 10 - snap * 31
      for (let i = 0; i < 8; i++)
        turn(0, 0, (i * PI) / 4, () => line([0, -r, [42, -r + 9, 52, -21]], jade, 1))
      disk(0, 0, r, wash(-24, -24, 25, 25, dark, ink, green), dark, 3)
      oval(-22, -25, 21, 9, '#fff9d19c', null, 1, -0.65)
      disk(11, -28, 5, paper)
      line([-9, 50, [20, 57, 39, 32]], '#a8daca9e', 3)
    })
    if (slide && fall < 1) {
      g.save()
      g.globalAlpha *= 1 - fall
      g.beginPath()
      g.rect(-140, 91, 300, 210)
      g.clip()
      turn(1 + fall * 18, 91 + slide * 122 + fall * 12, 0.04 * slide + 0.09 * fall, () => {
        box(-91, -119, 182, 122, 3, paper, ink, 2.5)
        print(b, -82, -111, 164, 91, 2, 0, 'alpine')
        for (let i = 0; i < 4; i++) disk(61 + i * 6, -10, 1.4, green)
      })
      g.restore()
    }
    if (glow) {
      g.save()
      g.globalAlpha *= glow
      const halo = g.createRadialGradient(0, -93, 5, 0, -93, 110)
      halo.addColorStop(0, '#fffef0')
      halo.addColorStop(1, '#ffed9700')
      disk(0, -93, 110, halo)
      for (let i = 0; i < 12; i++)
        turn(0, -93, (i * tau) / 12, () => line([0, -18, 0, -49 - (i % 2) * 31 - voice * 6], paper, 4))
      g.restore()
    }
  })
})

function film(b, offset, y) {
  const { box, g } = b
  g.save()
  box(-226, y, 452, 132, 4, dark, ink, 2)
  g.clip()
  for (let i = -1; i < 4; i++) {
    const x = offset + i * 137 - 278
    if (x > 204 || x + 127 < -204) continue
    print(b, x, y + 16, 127, 100, (i + 3) % 3, 13 + 16 * i, 'rail')
    for (let j = 0; j < 9; j++) for (const dy of [4, 121]) box(x + j * 15.22, y + dy, 9, 7, 1, paper, null)
  }
  g.restore()
}

function blade(b, angle, flip) {
  const { turn, path, oval, line, wash, g } = b
  turn(0, 0, angle, () => {
    g.scale(flip, 1)
    path(
      [-10, 0, -4, -146, [10, -120, 10, -14], 11, 19, [20, 38, 33, 51], 15, 58, [3, 40, -3, 21]],
      wash(-7, 0, 12, 0, green, paper, jade),
      ink,
      2.3,
    )
    line([-7, -4, -4, -128], paper, 1.8)
    oval(30, 82, 21, 31, null, ink, 16, -0.16)
    oval(30, 82, 21, 31, null, red, 11, -0.16)
    line([12, 65, [14, 49, 33, 51]], gold, 2)
  })
}
export const drawCut = illustration((b, t, voice) => {
  const { line, box, disk, turn, g, path } = b
  const advance = ease(t / 1.6) - ease((t - 4.6) / 1.4)
  const shut = ease((t - 1.35) / 0.63) - ease((t - 2.14) / 0.81)
  const split = ease((t - 1.9) / 0.85) - ease((t - 3.8) / 0.76)
  turn(238, 191, -0.08, () => {
    for (const side of [-1, 1]) {
      turn(side * split * 12, side * split * 9, side * split * 0.06, () => {
        g.save()
        g.beginPath()
        g.rect(side < 0 ? -198 : 0, -144, 198, 150)
        g.clip()
        film(b, 22 + 124 * advance, -133)
        g.restore()
      })
    }
    box(-203, 15, 406, 94, 9, paper, ink, 2)
    for (let i = 0; i < 45; i++) line([-194 + i * 8.8, 21, -194 + i * 8.8, i % 5 ? 25 : 31], green, 1)
    for (const [x, width, c] of [
      [-193, 88, green],
      [-101, 102, gold],
      [6, 121, red],
      [131, 60, green],
    ]) {
      box(x, 35, width, 25, 4, c, ink, 1.6)
      for (let j = 0; j < 2; j++)
        line([x + 8, 44 + j * 7, x + width * (j ? 0.54 : 0.86), 44 + j * 7], paper, 2.5)
    }
    for (let i = 0; i < 100; i++) {
      const h = 3 + (1 + sin(i * 0.61 + advance * 2)) * (6 + voice * 2) * (1 + cos(i * 4.6) * 0.36)
      line([-193 + i * 3.9, 84 - h, -193 + i * 3.9, 84 + h], i % 10 ? ink : green, 2.4)
    }
    const head = -124 + advance * 124
    line([head, -142, head, 109], red, 3)
    path([head - 10, -155, head + 10, -155, head + 9, -142, head, -133, head - 9, -142], red, ink, 1.8)
    turn(0, 48 - shut * 54 + 0.8 * sin((t * tau) / 3), 0.07 - 0.07 * shut, () => {
      const spread = 0.5 - shut * 0.49
      blade(b, -spread, 1)
      blade(b, spread, -1)
      disk(0, 0, 10, gold, ink, 2)
      line([-4, 3, 4, -3], dark, 2)
    })
  })
})
