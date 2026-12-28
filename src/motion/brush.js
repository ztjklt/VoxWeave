// A pen for the existing object drawings. All marks live in object space:
// the nib, split hairs and pools of ink follow the stock when it turns.
const clamp = (n) => Math.max(0, Math.min(1, n))
const tau = 2 * Math.PI
const pen = '#23332c'
const colors = new Map()
const mix = (a, b, t) => a.map((n, i) => Math.round(n + (b[i] - n) * clamp(t)))

function pigment(style) {
  if (typeof style !== 'string') return style
  if (colors.has(style)) return colors.get(style)
  let r,
    g,
    b,
    a = 1
  if (/^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(style)) {
    const parts = style
      .slice(1)
      .match(/../g)
      .map((h) => parseInt(h, 16))
    ;[r, g, b] = parts
    a = (parts[3] ?? 255) / 255
  } else if (/^rgba?\(/.test(style)) {
    ;[r, g, b, a = 1] = style.match(/[\d.]+/g).map(Number)
  } else return style
  const light = (0.28 * r + 0.59 * g + 0.13 * b) / 255
  const warm = r - g > 24 && r > b + 46
  const paper = [255, 248, 226]
  let tone
  if (warm) {
    tone = mix([174, 60, 37], [202, 145, 66], (g - b - 18) / 74)
    if (r - g > 94) tone = [182, 75, 47]
    tone = mix(tone, paper, (light - 0.64) * 2.55)
  } else if (g > r + 13 || b > r + 15) {
    tone =
      light < 0.38
        ? mix([29, 39, 33], [75, 112, 100], (light - 0.12) / 0.26)
        : mix([75, 112, 100], [235, 235, 211], (light - 0.38) / 0.55)
  } else {
    tone = mix([42, 46, 36], paper, (light - 0.09) / 0.91)
  }
  // Printed highlights do not emit light. Preserve translucent registration
  // marks, but spare the paper the many stacked layers of a cast shadow.
  if (light > 0.85 && a < 0.98) a *= 0.48
  if (light < 0.25 && a < 0.09) a *= 0.4
  const result = 'rgba(' + tone.join(',') + ',' + a + ')'
  if (colors.size < 384) colors.set(style, result)
  return result
}

// A broad mark is a tapered outline, not a stack of round-ended dashes.
function pressure(g, points, width) {
  const last = points.length - 1
  const offsets = []
  for (let i = 0; i <= last; i++) {
    const [x, y] = points[i]
    const [a, b] = points[Math.max(0, i - 1)],
      [c, d] = points[Math.min(last, i + 1)]
    const t = i / last
    const radius =
      width *
      (0.14 + Math.sin(t * Math.PI) ** 0.7 * (0.51 + 0.32 * Math.sin(8 * t + 0.78) + 0.1 * Math.sin(23 * t)))
    const k = radius / Math.max(0.01, Math.hypot(c - a, d - b))
    const dx = (b - d) * k,
      dy = (c - a) * k
    if (i === 0) g.moveTo(x + dx, y + dy)
    else g.lineTo(x + dx, y + dy)
    offsets.push([x - dx, y - dy])
  }
  for (let i = last; i >= 0; i--) g.lineTo(...offsets[i])
  g.closePath()
}

// Slightly broken parallel strokes along the shaded side of a broad wash.
// The pattern is fixed relative to the four corners, even at fractional zoom.
const fibers = Array.from({ length: 133 }, (_, i) => [
  Math.sin(i * 37.54 + 5) * 0.49 + 0.5,
  0.5 + 0.5 * Math.sin(912.4 * i * i + 0.75 * i),
  (i * 0.71639) % 1,
])
function grain(g, x, y, w, h, weight, box) {
  g.save()
  g.globalAlpha *= weight
  // Rectangular stock can use a simple inset. Complex stencils are needed
  // only for freeform silhouettes and foreshortened cards.
  if (box) {
    x += 6
    y += 5
    w -= 12
    h -= 10
  } else g.clip()
  g.beginPath()
  for (let i = 0; i < 62; i++) {
    const u = (i * 0.61803) % 1,
      v = fibers[i][2],
      t = i / 62
    const a = x + w * t,
      b = y + h * (0.94 + 0.12 * v - 0.13 * t * t)
    if (box && (t > 0.9 || b > y + h)) continue
    g.moveTo(a, b)
    g.lineTo(a + w * (0.03 + 0.073 * u), b - h * (0.03 + 0.092 * u))
  }
  g.strokeStyle = '#47362642'
  g.lineWidth = 0.79
  g.stroke()
  g.beginPath()
  for (const [u, v, k] of fibers) {
    const a = x + w * u,
      b = y + h * v
    if (box && u > 0.91) continue
    g.moveTo(a, b)
    g.lineTo(a + w * (0.002 + 0.079 * k ** 4), b - (0.18 + 1.25 * k))
  }
  g.strokeStyle = '#fffde63a'
  g.lineWidth = 0.83
  g.stroke()
  g.restore()
}

export function withBrush(ctx, draw) {
  const methods = new Map(),
    gradients = new WeakMap()
  let path = [],
    marks = [],
    dirty = false,
    tiny = false,
    left,
    top,
    right,
    bottom,
    px,
    py
  let fillAlpha = 1,
    orbit = 0,
    box = false,
    loose = false,
    short = 0
  const stack = []
  function original() {
    if (!dirty) return
    ctx.beginPath()
    for (const [op, ...args] of path) ctx[op](...args)
    dirty = false
  }
  function trace(op, ...args) {
    original()
    if (!tiny) path.push([op, ...args])
    ctx[op](...args)
  }
  function point(x, y) {
    px = x
    py = y
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  function start(x, y) {
    trace('moveTo', x, y)
    point(x, y)
  }
  function line(x, y) {
    const a = px,
      b = py,
      dx = x - a,
      dy = y - b
    const length = Math.hypot(dx, dy)
    if (!(length > 25)) {
      if (length < 8) short++
      trace('lineTo', x, y)
    } else {
      const seed = a * 0.039 + b * 0.017
      const weight = clamp((length - 25) / 30)
      const points = [[a, b]]
      for (let i = 1; i <= 12; i++) {
        const t = i / 12
        const jitter =
          Math.sin(t * Math.PI) *
          (0.84 * Math.sin(seed + 8 * t) + 0.44 * Math.sin(23 * t - seed) + 0.21 * Math.sin(44 * t))
        const k = (weight * jitter) / (75 + length * 0.34)
        const u = a + dx * t - dy * k,
          v = b + dy * t + dx * k
        trace('lineTo', u, v)
        points.push([u, v])
      }
      marks.push({ points, weight })
    }
    point(x, y)
  }
  function oval(x, y, w, h, theta) {
    // Open elliptical washes into independent strokes rather than a wire grid.
    loose = w !== h && w > 95
    const count = loose ? 43 : w > 50 ? 88 : 32
    const phase = loose ? orbit++ * 2.39996 : 0
    const sweep = loose ? 0.18 + 0.27 * (0.5 + 0.5 * Math.sin(phase * 1.7)) : 1
    const cos = Math.cos(theta),
      sin = Math.sin(theta)
    const points = []
    for (let i = 0; i <= count; i++) {
      const t = phase + (i * tau * sweep) / count
      const r =
        1 +
        (0.013 * Math.sin(5 * t + 0.3) + 0.007 * Math.sin(9 * t) + 0.004 * Math.sin(22 * t)) *
          (1 + 12 / (w + 1))
      const u = w * r * Math.cos(t),
        v = h * r * Math.sin(t)
      const a = x + cos * u - sin * v,
        b = y + cos * v + sin * u
      trace(i === 0 ? 'moveTo' : 'lineTo', a, b)
      point(a, b)
      points.push([a, b])
    }
    marks.push({ points, weight: clamp((w - 7) / 5) })
  }
  function curve(x, y, a, b) {
    trace('quadraticCurveTo', x, y, a, b)
    point(a, b)
  }
  function gradient(method, args) {
    const value = ctx[method](...args)
    let opacity = 0
    const handle = {
      addColorStop(position, color) {
        const ink = pigment(color)
        opacity = Math.max(opacity, alpha(ink))
        value.addColorStop(position, ink)
      },
    }
    gradients.set(handle, { value, opacity: () => opacity })
    return handle
  }
  function alpha(color) {
    if (typeof color !== 'string') return 1
    if (color === 'transparent') return 0
    return color.startsWith('rgba(') ? Number(color.slice(color.lastIndexOf(',') + 1, -1)) : 1
  }
  function inked(fill) {
    const w = right - left,
      h = bottom - top
    if (tiny || path.length === 0 || Math.max(w, h) < 14 || (!fill && !marks.length)) return
    const strength = fill
      ? clamp((fillAlpha - 0.22) * 2) * clamp((ctx.globalAlpha - 0.045) * 8) * clamp((w * h - 120) / 640)
      : 1
    if (!strength) return
    ctx.save()
    ctx.globalAlpha *= strength
    const width = fill ? 1.62 : loose ? 2.3 : Math.min(2.4, ctx.lineWidth * 0.97)
    if (fill) {
      ctx.strokeStyle = '#24372cc5'
      ctx.lineWidth = 1.38
      ctx.stroke()
      const wash =
        clamp((w * h - 10800) / 7200) * clamp((Math.min(w, h) - 50) / 32) * clamp((fillAlpha - 0.68) / 0.32)
      if (wash) {
        grain(ctx, left, top, w, h, wash, box)
        dirty = true
      }
    }
    if (marks.length) {
      ctx.beginPath()
      dirty = true
      ctx.fillStyle = fill ? pen : loose ? '#293e35aa' : ctx.strokeStyle
      for (const { points, weight } of marks) pressure(ctx, points, width * weight)
      ctx.fill()
      ctx.beginPath()
      let dry = false
      for (const { points } of marks) {
        const n = points.length - 1
        if (n < 10) continue
        const [a, b] = points[0],
          [c, d] = points[Math.floor(n * 0.7)]
        const length = Math.hypot(c - a, d - b)
        if (length < 40) continue
        const k = (3.1 * clamp((length - 40) / 42)) / length
        dry = true
        ctx.moveTo(a + (d - b) * k, b - (c - a) * k)
        for (let i = 1; i <= n * 0.7; i++) {
          const [x, y] = points[i],
            p = k * (1 - i / n)
          ctx.lineTo(x + (d - b) * p, y - (c - a) * p)
        }
      }
      ctx.globalAlpha *= 0.61
      ctx.lineWidth = 0.68
      if (dry) ctx.stroke()
    }
    ctx.restore()
  }
  const api = {
    save() {
      stack.push(fillAlpha)
      ctx.save()
    },
    restore() {
      if (stack.length) {
        fillAlpha = stack.pop()
        ctx.restore()
      }
    },
    beginPath() {
      ctx.beginPath()
      path = []
      marks = []
      dirty = tiny = loose = box = false
      short = 0
      left = top = Infinity
      right = bottom = -Infinity
      px = py = undefined
    },
    moveTo: start,
    lineTo: line,
    quadraticCurveTo: curve,
    bezierCurveTo(...p) {
      trace('bezierCurveTo', ...p)
      point(p[4], p[5])
    },
    closePath() {
      trace('closePath')
    },
    rect(x, y, w, h) {
      if (Math.abs(w) < 7 || Math.abs(h) < 4) tiny = true
      trace('rect', x, y, w, h)
      point(x, y)
      point(x + w, y + h)
    },
    roundRect(x, y, w, h, r = 0) {
      if (w < 22 || h < 8 || typeof r !== 'number') {
        trace('roundRect', x, y, w, h, r)
        point(x, y)
        point(x + w, y + h)
        return
      }
      box = r <= 16 && !path.length
      const a = x + w,
        b = y + h
      start(x + r, y)
      line(a - r, y)
      curve(a, y, a, y + r)
      line(a, b - r)
      curve(a, b, a - r, b)
      line(x + r, b)
      curve(x, b, x, b - r)
      line(x, y + r)
      curve(x, y, x + r, y)
      trace('closePath')
    },
    arc(x, y, r, a, b, ...args) {
      if (r >= 7 && b - a >= tau && !path.length) oval(x, y, r, r, 0)
      else {
        trace('arc', x, y, r, a, b, ...args)
        point(x + r * Math.cos(b), y + r * Math.sin(b))
      }
    },
    ellipse(x, y, w, h, theta, a, b, ...args) {
      if (w >= 7 && b - a >= tau && !path.length) oval(x, y, w, h, theta)
      else trace('ellipse', x, y, w, h, theta, a, b, ...args)
    },
    createLinearGradient(...args) {
      return gradient('createLinearGradient', args)
    },
    createRadialGradient(...args) {
      return gradient('createRadialGradient', args)
    },
    clip(...args) {
      original()
      ctx.clip(...args)
    },
    fill(...args) {
      original()
      const strength = ctx.globalAlpha
      // Omit faint stacked shadow passes on the textured paper.
      if (strength < 0.014 || fillAlpha < 0.023) return
      if (strength < 0.1) {
        ctx.globalAlpha *= 0.42 + 0.58 * clamp((strength - 0.045) / 0.055)
        ctx.fill(...args)
        ctx.globalAlpha = strength
        return
      }
      ctx.fill(...args)
      inked(true)
    },
    stroke(...args) {
      original()
      if (short > 36 && marks.length) {
        // Fine serrations need a dark continuous edge behind the paper wash.
        ctx.save()
        ctx.lineWidth = 2.9
        ctx.strokeStyle = pen
        ctx.stroke(...args)
        ctx.restore()
      } else ctx.stroke(...args)
      inked(false)
    },
  }
  const brush = new Proxy(ctx, {
    get(target, key) {
      if (Object.hasOwn(api, key)) return api[key]
      const value = target[key]
      if (typeof value !== 'function') return value
      if (!methods.has(key)) methods.set(key, value.bind(target))
      return methods.get(key)
    },
    set(target, key, value) {
      if (key === 'fillStyle' || key === 'strokeStyle' || key === 'shadowColor') {
        const g = gradients.get(value)
        value = g?.value ?? pigment(value)
        if (key === 'fillStyle') fillAlpha = g ? g.opacity() : alpha(value)
      }
      target[key] = value
      return true
    },
  })
  ctx.save()
  try {
    ctx.lineJoin = ctx.lineCap = 'round'
    api.beginPath()
    return draw(brush)
  } finally {
    while (stack.length) api.restore()
    ctx.restore()
  }
}
