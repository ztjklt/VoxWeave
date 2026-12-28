// Each export is sent separately to the projection renderer by screen.evaluate.
// No transcript, text node values, accessibility names or image URLs leave it.
export function mapProbe() {
  const key = '__zhiyuMapGeometry'
  clearInterval(window[key]?.timer)
  const samples = []
  const serials = new WeakMap(),
    curves = new WeakMap()
  let serial = 0,
    tracked = null,
    camera = '',
    changed = performance.now()
  function token(el) {
    if (!el) return null
    if (!serials.has(el)) serials.set(el, ++serial)
    return serials.get(el)
  }
  const rect = (el) => el?.getBoundingClientRect()
  const box = (r) => r && [r.left, r.top, r.width, r.height].map(Math.round)
  const intersects = (a, b, pad = 0) =>
    !!(
      a &&
      b &&
      a.right + pad > b.left &&
      a.left - pad < b.right &&
      a.bottom + pad > b.top &&
      a.top - pad < b.bottom
    )
  const excess = (r, outer) =>
    r && outer
      ? Math.max(0, outer.left - r.left, r.right - outer.right, outer.top - r.top, r.bottom - outer.bottom)
      : 0
  const scroll = (el) =>
    el ? Math.max(0, el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight) : 0

  // A curved path's bounding box can cross the screen without its stroke.
  // Check the actual transformed centreline. Cache local points across pans.
  function wireInView(path, viewport) {
    const matrix = path.getScreenCTM()
    if (!matrix) return false
    let entry = curves.get(path)
    const shape = path.getAttribute('d')
    if (!entry || entry.shape !== shape) {
      const length = path.getTotalLength()
      if (!length) return false
      const steps = Math.min(80, Math.max(8, Math.ceil(length / 22)))
      const points = Array.from({ length: steps + 1 }, (_, i) => path.getPointAtLength((length * i) / steps))
      entry = { shape, points }
      curves.set(path, entry)
    }
    for (const p of entry.points) {
      const x = p.x * matrix.a + p.y * matrix.c + matrix.e
      const y = p.x * matrix.b + p.y * matrix.d + matrix.f
      if (x > viewport.left && x < viewport.right && y > viewport.top && y < viewport.bottom) return true
    }
    return false
  }

  function measure(now) {
    const root = document.querySelector('.infinite-stage.field-root')
    const layer = root?.querySelector('.field-layer')
    if (!layer) return { missing: true }
    const windowBox = rect(root.querySelector('.field-map-window') || root)
    const viewport = {
      left: Math.max(0, windowBox.left),
      top: Math.max(0, windowBox.top),
      right: Math.min(innerWidth, windowBox.right),
      bottom: Math.min(innerHeight, windowBox.bottom),
    }
    const opacity = new Map()
    function alpha(el) {
      if (!el) return 1
      if (!opacity.has(el)) {
        const s = getComputedStyle(el)
        opacity.set(
          el,
          s.display === 'none' || s.visibility !== 'visible' || s.contentVisibility === 'hidden'
            ? 0
            : Number(s.opacity) * alpha(el.parentElement),
        )
      }
      return opacity.get(el)
    }
    const visible = (el) => {
      const r = rect(el)
      return !!r && r.width > 0 && r.height > 0 && intersects(r, viewport) && alpha(el) > 0.05
    }
    const transform = getComputedStyle(layer).transform
    if (transform !== camera) {
      camera = transform
      changed = now
    }
    const m = new DOMMatrixReadOnly(transform === 'none' ? undefined : transform)
    const nodes = [...layer.querySelectorAll('.field-node[data-id]')]
    const byId = new Map(nodes.map((n) => [n.dataset.id, n]))
    const active = layer.querySelector('.field-node.is-near')
    const id = active?.dataset.id ?? null
    const piece = active?.querySelector(':scope > .field-piece')
    const scores = [...root.querySelectorAll('.ms-score')]
    const score = piece?.querySelector('.ms-score')
    const copy = score?.querySelector('.ms-copy')
    const phrase = copy?.querySelector('.ms-phrase')
    const object = score?.querySelector('.ms-object')
    const motif = (score || piece)?.querySelector('[data-motif]')
    const parentId = score?.dataset.origin || active?.dataset.inside || active?.dataset.owner
    const parent = parentId !== id ? byId.get(parentId) : null
    const shown = nodes.filter(visible)
    // Keep the first instance of this focus. Replacing a node with a new
    // element carrying the same data-id must count as a remount.
    if (id && id !== tracked?.id && score && visible(score))
      tracked = { id, dom: token(active), score: token(score) }
    const prior = byId.get(tracked?.id)
    const priorScore = prior?.querySelector(':scope > .field-piece .ms-score')
    let wires = 0,
      traced = 0,
      incident = 0,
      linkedParent = false
    for (const g of layer.querySelectorAll('.field-wires g[data-path]')) {
      if (!intersects(rect(g), viewport, 2) || alpha(g) <= 0.05) continue
      const hit = [...g.querySelectorAll('path')].some((path) => {
        if (alpha(path) <= 0.05 || !path.hasAttribute('d')) return false
        const s = getComputedStyle(path)
        return (
          s.stroke !== 'none' &&
          parseFloat(s.strokeWidth) > 0 &&
          Number(s.strokeOpacity) > 0.05 &&
          wireInView(path, viewport)
        )
      })
      if (!hit) continue
      wires++
      if (g.hasAttribute('data-traced')) traced++
      const { from, to } = g.dataset
      if (id && (to === id || from === id)) {
        incident++
        if (parent && (parentId === from || parentId === to)) linkedParent = true
      }
    }
    // Read the actual word boxes, which can protrude even if the flex item
    // itself fits. Keep geometric intersections separate from z-order claims.
    const caption = root.querySelector('.voice-caption .voice-lines')
    // A docked caption sits outside the clipped map window, inside the stage.
    const c = rect(caption)
    const cap = c?.width && c.height && intersects(c, rect(root)) && alpha(caption) > 0.05 ? c : null
    const r = rect(copy),
      outer = rect(piece)
    const words = [...(copy?.querySelectorAll('.ms-phrase > span, .ms-amount > span, .ms-branch') || [])]
    const ink = words.filter(visible).map(rect)
    const scrollPx = Math.max(scroll(copy), scroll(phrase))
    const wordPx = Math.round(Math.max(0, ...ink.map((b) => excess(b, r))))
    const copyPx = Math.round(excess(r, outer))
    const embedded =
      !!score && score.closest('.field-node') === active && score.closest('.field-piece') === piece
    return {
      id,
      dom: token(active),
      piece: token(piece),
      score: token(score),
      embedded,
      direct: embedded && score.parentElement === piece,
      spot: score?.dataset.spot,
      scoreCount: scores.length,
      detached: scores.filter((s) => !s.closest('.field-node > .field-piece')).length,
      visible: visible(active),
      scoreVisible: visible(score),
      copyVisible: visible(copy),
      activeBox: box(rect(active)),
      copyBox: box(r),
      objectBox: box(rect(object)),
      parent: parent?.dataset.id ?? null,
      parentVisible: visible(parent),
      nodes: nodes.length,
      visibleNodes: shown.length,
      otherNodes: shown.filter((n) => n !== active && n !== parent).length,
      tracked: tracked?.id,
      trackedDom: tracked?.dom,
      retained: !!prior && token(prior) === tracked.dom,
      trackedVisible: visible(prior),
      scoreRetained: !!priorScore && token(priorScore) === tracked.score,
      trackedScoreVisible: visible(priorScore),
      wires,
      traced,
      incident,
      linkedParent,
      motif: motif?.dataset.motif,
      motifVisible: visible(motif),
      scale: +Math.hypot(m.a, m.b).toFixed(4),
      pan: [Math.round(m.e), Math.round(m.f)],
      idle: now - changed >= 300 && !layer.hasAttribute('data-gliding'),
      lens: layer.dataset.lens,
      caption: !!cap,
      captionBox: box(cap),
      captionOverlap:
        ink.some((b) => intersects(b, cap)) || (visible(object) && intersects(rect(object), cap)),
      copyOverlap: visible(copy) && intersects(r, cap),
      scrollPx,
      wordPx,
      copyPx,
      overflow: !!copy && Math.max(scrollPx, wordPx, copyPx) > 2,
      clipped: visible(copy) && excess(r, viewport) > 2,
    }
  }
  function sample() {
    const now = performance.now()
    const wall = performance.timeOrigin + now
    try {
      samples.push({ wall, ...measure(now) })
    } catch (e) {
      samples.push({ wall, error: e.name })
    }
  }
  sample()
  window[key] = { samples, timer: setInterval(sample, 350) }
}

// Read checkpoints with screen.evaluate(mapProof, {stop:false}). Default
// reads end the measurement and are idempotent if an export is retried.
export function mapProof(options) {
  const data = window.__zhiyuMapGeometry
  if (!data) throw new Error('Map geometry probe was not started')
  if (options?.stop !== false) clearInterval(data.timer)
  return data.samples
}
