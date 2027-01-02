import { validPosterBox } from './posterRegion.js'

// Work on the existing bounded sample of the authorized bitmap only. A page
// is a second view of that bitmap. It never refers back to the document.
export const fullPaper = [0, 0, 1, 1]
export const maxReadingParts = 8

// Ignore an unbroken page edge when looking for open rows. An interrupted
// mark (including a glyph at the very edge) still participates in every cut.
function solidEdge(data, stride, x, top, bottom) {
  const first = (top * stride + x) * 4
  for (let y = top + 1; y < bottom; y++) {
    const at = (y * stride + x) * 4
    for (let c = 0; c < 4; c++) if (Math.abs(data[first + c] - data[at + c]) > 3) return false
  }
  return true
}

// Estimate paper color across all pixels. This allows a *single* gap between
// two dense panels without treating a horizontal bar as empty paper.
function rowProfile({ data, width }, left, right, top, bottom) {
  const edge = Math.max(1, Math.floor((right - left) * 0.03))
  for (let i = 0; i < edge && solidEdge(data, width, left, top, bottom); i++) left++
  for (let i = 0; i < edge && solidEdge(data, width, right - 1, top, bottom); i++) right--
  const scan = []
  const frequency = new Uint32Array(4096)
  let bucket = 0
  for (let y = top; y < bottom; y++) {
    const low = [255, 255, 255]
    const high = [0, 0, 0]
    for (let i = 4 * (y * width + left), x = left; x < right; x++, i += 4) {
      const alpha = data[i + 3] / 255
      let key = 0
      for (let j = 0; j < 3; j++) {
        const c = 255 + (data[i + j] - 255) * alpha
        if (c < low[j]) low[j] = c
        if (c > high[j]) high[j] = c
        key = (key << 4) + (c >> 4)
      }
      if (++frequency[key] > frequency[bucket]) bucket = key
    }
    const flat = low.every((v, j) => high[j] - v < 18)
    scan.push(flat && low.map((v, j) => (high[j] + v) / 2))
  }
  if (frequency[bucket] < (right - left) * scan.length * 0.25) return
  const mode = [8, 4, 0].map((shift) => ((bucket >> shift) & 15) * 16 + 8)
  const gaps = []
  const marked = [0]
  let begin = -1
  for (let y = 0; y <= scan.length; y++) {
    const row = scan[y]
    const paper = row && row.every((v, j) => Math.abs(mode[j] - v) <= 16)
    if (paper) {
      if (begin < 0) begin = y
    } else if (begin >= 0) {
      if (begin && y < scan.length && y - begin >= 4) gaps.push([begin, y])
      begin = -1
    }
    // Require actual horizontal contrast, not just a solid line, in each part.
    if (y < scan.length) marked.push(marked[y] + (row ? 0 : 1))
  }
  return { gaps, marked }
}

function separate({ gaps, marked }, n) {
  const height = marked.length - 1
  const step = height / n
  const parts = []
  let start = 0
  const enough = (a, b) => marked[b] - marked[a] >= Math.max(3, step * 0.04)
  for (let i = 1; i < n; i++) {
    const goal = i * step
    let best
    for (const [a, b] of gaps) {
      const margin = Math.min(Math.floor((b - a) / 4), Math.max(1, Math.round(step * 0.035)))
      const at = Math.min(b - margin - 1, Math.max(a + margin + 1, Math.round(goal)))
      const distance = Math.abs(goal - at)
      if (distance > step * 0.25 || at - start < step * 0.55 || !enough(start, at - margin)) continue
      const cost = distance - Math.min(step * 0.12, (b - a) * 0.25)
      if (!best || cost < best.cost) best = { at, margin, cost }
    }
    if (!best) return
    // Both ends are in the same quiet run. A small overlap prevents a
    // rounding seam without cutting a glyph or duplicating a line of text.
    parts.push([start, best.at + best.margin])
    start = best.at - best.margin
  }
  if (!enough(start, height)) return
  return [...parts, [start, height]]
}

export function readingParts(image, box) {
  if (!validPosterBox(box) || !image?.data) return
  const { width, height, data } = image
  if (![width, height].every((v) => Number.isInteger(v) && v > 0 && v <= 480) || data.length !== width * height * 4)
    return
  const [x, y, right, bottom] = box
  const left = Math.ceil(x * width), end = Math.floor(right * width)
  const top = Math.ceil(y * height), last = Math.floor(bottom * height)
  const w = end - left, h = last - top
  if (w < 24 || h < 72 || w / h > 0.8) return
  const rows = rowProfile(image, left, end, top, last)
  if (!rows?.gaps.length) return
  // The detail pane is wider than tall. Favor legible strips, use fewer
  // if necessary, and retain the unsplit view on an uncertain boundary.
  const preferred = Math.min(maxReadingParts, Math.ceil((1.2 * h) / w), Math.floor(h / 34))
  for (let n = preferred; n >= 2; n--) {
    const parts = separate(rows, n)
    if (!parts) continue
    const pages = parts.map(([a, b]) => [x, a ? (top + a) / height : y, right, b < h ? (top + b) / height : bottom])
    if (pages.every(validPosterBox)) return pages
  }
}

export function readingPage(view) {
  const index = view?.posterPart
  const count = view?.posterParts
  if (
    !view?.posterWhole && Number.isInteger(index) && Number.isInteger(count) &&
    index > 0 && index <= count && count >= 2 && count <= maxReadingParts
  ) return index
}


// A subscriber can receive the new picture and the presenter's first
// selection together. Only a previously *held* selection can carry over.
// This state stays local to the rendered point, never in a published view.
export function readingScope(previous, { id, image, posterFocus }, manual, part) {
  const held = !!(manual || part)
  const blocked = held && !!previous?.held && (
    previous.blocked || previous.image !== image || previous.id !== id ||
    (!manual && previous.posterFocus !== posterFocus)
  )
  return { id, image, posterFocus, held, blocked }
}


// Reflow a regular board without changing its place on the map, crop
// coordinates, button order, visibility, permissions or image source.
export function evidenceLayout(node, shape, area, reading) {
  if (!validPosterBox(area) || !Number.isFinite(shape) || shape <= 0) return 'whole'
  const width = area[2] - area[0], height = area[3] - area[1]
  const detail = shape * width / height
  if (detail > 2.6) return 'strip'
  if (detail < 0.74) return 'column'
  const label = node.label || ''
  if (
    reading || node.posterCaution || node.posterPartial || node.detail || node.hasNotes ||
    node.w !== 800 || node.h !== 450 || !label || /[\r\n]/.test(label) ||
    label.length * (node.font || 40) > 252 || !Number.isFinite(detail) || detail < 1.5
  ) return 'side'

  // The right pane can use 560 x 376 with a narrow rail, or 768 x 314
  // below the heading. Only shrink the reference for a real gain.
  const rail = Math.min(560, detail * 376)
  const below = Math.min(768, detail * 314)
  const broad = below > rail + 12
  const mapWidth = Math.min(194, shape * (broad ? 88 : 200))
  const mapHeight = mapWidth / shape
  if (mapWidth < 128 || mapHeight < 76 || width * mapWidth < 32 || height * mapHeight < 24) return 'side'
  return broad ? 'broad' : 'rail'
}

// Session-local identity prevents a restored bookmark, a manual pan, or
// another slide with the same ID from switching the presenter into follow.
export function posterPeek(automatic, node, view) {
  if (!automatic || !node?.image || !node.posterFocus || !view?.posterWhole ||
      view.focusId !== node.id || view.posterRegion || view.posterPart) return null
  return { view, image: node.image, focus: node.posterFocus }
}

export function returnsToPoster(peek, node, view) {
  return !!peek && peek.view === view && view.focusId === node.id &&
    peek.image === node.image && peek.focus === node.posterFocus &&
    view.posterWhole === true && !view.posterPart && !view.posterRegion
}
