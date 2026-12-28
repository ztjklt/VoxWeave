// Keeps the animation card out of the growing mind map. The map nodes are DOM
// elements transformed in screen space, so their bounding rectangles are the
// ground truth for "where is empty paper right now". No canvas internals are
// touched; the card picks the spot with the least overlap, falling back to a
// fine grid when all fixed anchor docks are covered by a finished map.

export const DOCK_INSET = Object.freeze({ top: 64, bottom: 96, left: 20, right: 20 })

export function dockCandidates(viewport, card, inset = DOCK_INSET) {
  const w = Math.max(1, Number(viewport?.width) || 1280)
  const h = Math.max(1, Number(viewport?.height) || 720)
  const cw = Math.min(Math.max(1, Number(card?.width) || 300), w - inset.left - inset.right)
  const ch = Math.min(Math.max(1, Number(card?.height) || 270), h - inset.top - inset.bottom)
  const left = inset.left
  const right = Math.max(left, w - inset.right - cw)
  const top = inset.top
  const bottom = Math.max(top, h - inset.bottom - ch)
  const midY = Math.round((top + bottom) / 2)
  const midX = Math.round((left + right) / 2)
  return [
    { name: 'bottom-left', left, top: bottom },
    { name: 'bottom-right', left: right, top: bottom },
    { name: 'top-right', left: right, top },
    { name: 'top-left', left, top },
    { name: 'mid-left', left, top: midY },
    { name: 'mid-right', left: right, top: midY },
    { name: 'bottom-center', left: midX, top: bottom },
    { name: 'top-center', left: midX, top },
  ]
}

export function overlapArea(a, b, pad = 14) {
  const ax = a.right ?? a.left + a.width
  const ay = a.bottom ?? a.top + a.height
  const bx = b.right ?? b.left + b.width
  const by = b.bottom ?? b.top + b.height
  const x = Math.max(0, Math.min(ax, bx + pad) - Math.max(a.left, b.left - pad))
  const y = Math.max(0, Math.min(ay, by + pad) - Math.max(a.top, b.top - pad))
  return x * y
}

function scoreBox(box, occupied) {
  let score = 0
  for (const r of occupied) score += overlapArea(box, r)
  return score
}

export function chooseDock({ rects = [], viewport = {}, card = {}, inset = DOCK_INSET } = {}) {
  const w = Math.max(1, Number(viewport?.width) || 1280)
  const h = Math.max(1, Number(viewport?.height) || 720)
  const cw = Math.min(Math.max(1, Number(card?.width) || 300), w - inset.left - inset.right)
  const ch = Math.min(Math.max(1, Number(card?.height) || 270), h - inset.top - inset.bottom)
  const candidates = dockCandidates(viewport, card, inset)
  const occupied = rects
    .filter((r) => r && Number.isFinite(r.left) && Number.isFinite(r.top) && r.width > 0 && r.height > 0)
    .map((r) => ({
      left: r.left,
      top: r.top,
      right: r.left + r.width,
      bottom: r.top + r.height,
    }))
  let best = candidates[0]
  let bestScore = Infinity
  for (const spot of candidates) {
    const score = scoreBox({ ...spot, width: cw, height: ch }, occupied)
    if (score < bestScore) {
      best = { ...spot, width: cw, height: ch }
      bestScore = score
    }
  }
  // A finished mind map often spreads beyond all eight anchor docks. Scan the
  // remaining paper on a fine grid so the card still slides into a real gap
  // instead of sitting on top of a node.
  if (bestScore > 0 && occupied.length) {
    const minX = inset.left
    const maxX = Math.max(minX, w - inset.right - cw)
    const minY = inset.top
    const maxY = Math.max(minY, h - inset.bottom - ch)
    const step = 32
    for (let y = maxY; y >= minY; y -= step) {
      for (let x = minX; x <= maxX; x += step) {
        const box = { left: x, top: y, width: cw, height: ch }
        const score = scoreBox(box, occupied)
        if (score < bestScore) {
          best = { ...box, name: 'free' }
          bestScore = score
          if (score === 0) break
        }
      }
      if (bestScore === 0) break
    }
  }
  return { ...best, overlap: bestScore }
}

// A wide board can leave a useful strip below the last row but beside
// (not above) the toolbars. The dock controls themselves are in rects.
export function fitDock({ rects, viewport, card }) {
  const preferred = chooseDock({ rects, viewport, card })
  if (preferred.overlap === 0 || !rects.length) return preferred
  const inset = { ...DOCK_INSET, bottom: DOCK_INSET.left }
  const lower = chooseDock({ rects, viewport, card, inset })
  return lower.overlap < preferred.overlap ? lower : preferred
}

export function mapOccupiedRects(root = typeof document !== 'undefined' ? document : null) {
  if (!root?.querySelectorAll) return []
  const nodes = root.querySelectorAll(
    '.board > .node, .dock, .transcript-window, .caption, .field-guide, ' +
    '.field-layer .field-piece, .field-layer .field-bridge, .field-layer .field-figure, .field-layer .field-note, .field-layer .field-art, .field-layer .field-core, .field-layer .field-group',
  )
  const rects = []
  const seen = new Set()
  for (const node of nodes) {
    const r = node.getBoundingClientRect()
    if (
      r.width > 0 &&
      r.height > 0 &&
      r.right > 0 &&
      r.bottom > 0 &&
      r.left < window.innerWidth &&
      r.top < window.innerHeight
    ) {
      const key = `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`
      if (seen.has(key)) continue
      seen.add(key)
      rects.push({ left: r.left, top: r.top, width: r.width, height: r.height })
    }
  }
  return rects
}

// Small hysteresis stops the card from jittering between two nearly identical
// positions while the map settles.
export function shouldShiftDock(prev, next) {
  if (!prev) return true
  if (next.width !== prev.width || next.height !== prev.height) return true
  if (next.name === prev.name && next.left === prev.left && next.top === prev.top) return false
  const dx = Math.abs((next.left ?? 0) - (prev.left ?? 0))
  const dy = Math.abs((next.top ?? 0) - (prev.top ?? 0))
  const overlapGain = (prev.overlap ?? 0) - (next.overlap ?? 0)
  if (dx < 24 && dy < 24 && overlapGain < 400) return false
  return true
}
