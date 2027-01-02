// A page with no paragraph reading can still have an angled stamp over
// a photograph or drawing. Look for both sides of thin strokes. Strong
// boundaries of large objects usually only have one contrasting side.
export function strokeCluster(gray, width, height) {
  const stride = Math.ceil(width / 5), rows = Math.ceil(height / 5)
  const contrast = new Uint8Array(gray.length), histogram = new Uint32Array(256)
  for (let y = 3; y < height - 3; y++) {
    for (let i = y * width + 3; i < (y + 1) * width - 3; i++) {
      const v = gray[i]
      const left = gray[i - 3] - v, right = gray[i + 3] - v
      const up = gray[i - 3 * width] - v, down = gray[i + 3 * width] - v
      const strength = Math.max(0, Math.min(left, right), Math.min(-left, -right),
        Math.min(up, down), Math.min(-up, -down))
      contrast[i] = strength
      histogram[strength]++
    }
  }
  // Use the high end of the picture's own background texture. Group
  // nearby responses in five-pixel cells, independent of writing direction.
  let noise = 255, count = 0
  while (noise && (count += histogram[noise]) <= gray.length / 100) noise--
  const threshold = Math.max(36, noise * 1.35)
  const hits = new Uint8Array(stride * rows)
  for (let i = 0; i < contrast.length; i++) {
    if (contrast[i] >= threshold) hits[Math.floor(i % width / 5) + Math.floor(i / width / 5) * stride]++
  }
  const queue = []
  for (let start = 0; start < hits.length; start++) {
    if (!hits[start]) continue
    queue.length = 0
    queue.push(start)
    let strong = hits[start] > 1 ? 1 : 0, total = hits[start], x = 0, y = 0, xx = 0, yy = 0, xy = 0
    hits[start] = 0
    for (let j = 0; j < queue.length; j++) {
      const a = queue[j] % stride, b = Math.floor(queue[j] / stride)
      x += a
      y += b
      xx += a * a
      yy += b * b
      xy += a * b
      for (let v = Math.max(0, b - 1); v <= Math.min(b + 1, rows - 1); v++) {
        for (let u = Math.max(0, a - 1); u <= Math.min(a + 1, stride - 1); u++) {
          const k = v * stride + u
          if (!hits[k]) continue
          queue.push(k)
          total += hits[k]
          if (hits[k] > 1) strong++
          hits[k] = 0
        }
      }
    }
    const n = queue.length
    if (n < 12 || total < 48 || strong * 2 < n) continue
    // The variances along the principal axes give an equivalent rectangle.
    // Reject an isolated line, a round spot or a whole textured background.
    xx -= x * x / n
    yy -= y * y / n
    xy -= x * y / n
    const d = Math.hypot(xx - yy, 2 * xy)
    const depth = Math.sqrt((xx + yy - d) * 6 / n) * 5
    const span = Math.sqrt((xx + yy + d) * 6 / n) * 5
    if (depth >= 7 && depth <= 34 && span >= 2 * depth && span <= 12 * depth) return true
  }
  return false
}

// A forced single-line pass sometimes reads ruled cells as a string of
// identical letters. Only reconsider that zero-confidence result on a
// regular grid with flat cells. Any unexplained ink keeps the warning.
function gridCells(votes, span) {
  const rules = []
  for (let i = 0; i < votes.length; i++) {
    if (votes[i] < span * .7) continue
    const last = rules.at(-1)
    if (!last || i > last[1] + 2) rules.push([i, i])
    else last[1] = i
  }
  if (rules.length < 4 || rules.some(([a, b]) => b - a > 3)) return
  const cells = []
  let from = 0
  for (const [a, b] of rules) {
    if (a - 1 > from) cells.push([from, a - 1])
    from = b + 1
  }
  if (from < votes.length) cells.push([from, votes.length])
  // Thin or tightly packed lines can themselves be lettering. Require
  // substantial interiors and a small fraction of excluded border pixels.
  const area = cells.reduce((sum, [a, b]) => sum + b - a, 0)
  if (area >= votes.length * .8 && cells.filter(([a, b]) => b - a >= 12).length >= 3) return cells
}

export function emptyGrid(gray, width, height, pixels) {
  const rows = new Uint16Array(height), cols = new Uint16Array(width)
  for (let y = 1; y < height; y++) {
    for (let x = 1, i = y * width + 1; x < width; x++, i++) {
      if (Math.abs(gray[i] - gray[i - 1]) >= 14) cols[x]++
      if (Math.abs(gray[i] - gray[i - width]) >= 14) rows[y]++
    }
  }
  const xs = gridCells(cols, height), ys = gridCells(rows, width)
  if (!xs || !ys) return false
  for (const [top, bottom] of ys) for (const [left, right] of xs) {
    const origin = top * width + left, paper = gray[origin]
    let ink = 0, x0 = right, x1 = -1, y0 = bottom, y1 = -1
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
      const i = y * width + x
      if (Math.abs(gray[i] - paper) <= 16) {
        // A coloured label can have the same luminance as the cell.
        if (pixels && (Math.abs(pixels[i * 4] - pixels[origin * 4]) > 32 ||
          Math.abs(pixels[i * 4 + 1] - pixels[origin * 4 + 1]) > 32 ||
          Math.abs(pixels[i * 4 + 2] - pixels[origin * 4 + 2]) > 32)) return false
        continue
      }
      ink++
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
    }
    // At most one small, solid square marker per cell. Never ignore
    // lettering, a broken stroke or a mark touching a boundary.
    if (!ink) continue
    const w = x1 - x0 + 1, h = y1 - y0 + 1
    if (w < 4 || w > 9 || Math.abs(w - h) > 1 || ink < w * h * .95 ||
      x0 === left || x1 === right - 1 || y0 === top || y1 === bottom - 1) return false
  }
  return true
}

export async function checkBlankRaster(image, checkGrid) {
  if (typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function') return {}
  const source = await createImageBitmap(new Blob([image], { type: 'image/png' }))
  const { width, height } = source
  if (!width || !height || width > 1800 || height > 1800) {
    source.close()
    return { suspect: true }
  }
  const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
  ctx.drawImage(source, 0, 0)
  source.close()
  const { data } = ctx.getImageData(0, 0, width, height)
  const gray = new Uint8Array(width * height)
  for (let i = 0; i < gray.length; i++)
    gray[i] = (3 * data[i * 4] + 6 * data[i * 4 + 1] + data[i * 4 + 2]) / 10
  const suspect = strokeCluster(gray, width, height)
  return { suspect, grid: checkGrid && !suspect && emptyGrid(gray, width, height, data) }
}
