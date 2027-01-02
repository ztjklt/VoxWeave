// A TSV line (level 4) can span multiple headings and the gap between
// them. Use word geometry (level 5) to leave wide gaps open for the same
// stroke check. Do not retain text or make a decision from one score.
export function printedLines(tsv) {
  return printedLayout(tsv).lines
}

// Keep the original geometry for the first check. A high page score
// (or a clearer resampled page) may coexist with a whole unverified word
// on this raster. Rule boxes and punctuation do not verify a word.
export function printedLayout(tsv) {
  const lines = []
  let line
  for (const row of tsv.split('\n')) {
    if (row.startsWith('4\t')) line = undefined
    else if (!line || !row.startsWith('5\t')) continue
    const fields = row.split('\t', 12)
    const bounds = fields.slice(6, 10)
    if (bounds.length !== 4 || !bounds.every(value => /^\d{1,4}$/u.test(value))) continue
    const [x, y, w, h] = bounds.map(Number)
    if (!w || !h || x + w > 1800 || y + h > 1800) continue
    if (fields[0] === '4') {
      line = { x, y, w, h, words: [] }
      lines.push(line)
    } else if (y < line.y + line.h && y + h > line.y && x < line.x + line.w && x + w > line.x) {
      const score = Number(fields[10])
      if (/[\p{L}\p{N}]/u.test(fields[11] || '')) {
        if (score >= 80 && score <= 100) line.verified = true
        else line.weak = true
        line.firstEnd = Math.min(line.firstEnd ?? Infinity, x + w)
        line.lastStart = Math.max(line.lastStart ?? -1, x)
      }
      if (score >= 80 || h * 3 >= line.h * 2)
        line.words.push([Math.max(x, line.x), Math.min(x + w, line.x + line.w)])
    }
  }
  const retryLines = lines.some(r => r.weak && !r.verified) ? [] : undefined
  const boxes = lines.flatMap(({ x, y, w, h, words, verified }) => {
    const spans = []
    let left = x, end = x
    for (const [l, r] of words.sort((a, b) => a[0] - b[0])) {
      if (end > left && l - end > 12) {
        spans.push([left, y, end - 1, y + h - 1])
        left = l
      }
      end = Math.max(end, r)
    }
    spans.push([left, y, x + w - 1, y + h - 1])
    if (retryLines && verified) for (const span of spans) retryLines.push(span)
    return spans
  })
  // Only one uninterrupted line with at least two separate words can
  // qualify for corroboration at a larger scale. Retain no glyphs.
  const result = { lines: boxes, retryLines }
  if (lines.length === 1 && boxes.length === 1 && lines[0].firstEnd <= lines[0].lastStart) {
    const page = tsv.slice(0, tsv.indexOf('\n')).split('\t')
    const w = Number(page[8]), h = Number(page[9])
    if (page[0] === '1' && Number.isInteger(w) && Number.isInteger(h) &&
        w > boxes[0][2] && h > boxes[0][3] && w <= 1800 && h <= 1800)
      result.single = { w, h, clear: !!lines[0].verified && !lines[0].weak }
  }
  return result
}

// A resample may validate an existing line, never contribute a new mask.
// The original scan outside the first reading always remains mandatory.
export function confirmedHeading(layout, firstText, best) {
  const second = best?.enlarged, a = layout?.single, b = second?.single
  if (!a || !b?.clear || layout.retryLines?.length !== 0 || !(best.confidence >= 90 && best.confidence <= 100) ||
      b.w <= a.w || b.h <= a.h || Math.abs(a.w * b.h / b.w - a.h) > 1) return false
  const letters = s => (s || '').normalize('NFKC').match(/[\p{L}\p{N}]/gu) || []
  const raw = letters(firstText), title = letters(best.text)
  if (raw.length < 4 || title.length < 4 || Math.abs(raw.length - title.length) > 1 ||
      raw[0] !== title[0] || raw.at(-1) !== title.at(-1)) return false
  return layout.lines[0].every((edge, i) => {
    const adjust = i < 2 ? 0 : 1
    const scale = i % 2 ? a.h / b.h : a.w / b.w
    return Math.abs(edge + adjust - (second.lines[0][i] + adjust) * scale) <= 1
  })
}

// A narrow, irregular sequence of light/dark strokes on a locally quiet
// strip can remain unreadable after magnification. Keep the signal boolean.
// Never extract names, infer a caption, or store this scan in the document.
export function possiblePrint(gray, width, height, lines = []) {
  if (width < 4 || height < 4 || width > 1800 || height > 1800 || gray.length !== width * height) return false
  if (strokeBand(gray, width, height, lines)) return true

  // A long heading and an unread note can occupy the same row. The heading
  // wins the longest-run search, then is correctly ignored as already read.
  // Look once outside those boxes without creating artificial edges at them.
  let covered
  if (lines.length) {
    covered = new Uint8Array(gray.length)
    for (const [left, top, right, bottom] of lines) {
      for (let y = top; y <= bottom && y < height; y++)
        covered.fill(1, y * width + left, y * width + Math.min(width, right + 1))
    }
    if (strokeBand(gray, width, height, lines, covered)) return true
  }

  // Grain, light falloff or lines underneath a stamp can obscure both
  // quiet margins. Isolate only short-range contrasts well above the
  // background (upper percentile). Still require a full band of strokes.
  const edges = new Uint8Array(gray.length)
  const histogram = new Uint32Array(256)
  for (let y = 0; y < height; y++) {
    for (let i = y * width; i < (y + 1) * width - 3; i++) {
      if (covered && (covered[i] || covered[i + 3])) continue
      edges[i] = Math.abs(gray[i] - gray[i + 3])
      histogram[edges[i]]++
    }
  }
  let noise = 255, count = 0
  while (noise && (count += histogram[noise]) <= gray.length / 100) noise--
  const threshold = Math.max(40, noise * 1.25)
  if (threshold > 255) return false
  for (let i = 0; i < edges.length; i++) edges[i] = edges[i] >= threshold ? 255 : 0
  return strokeBand(edges, width, height, lines, covered, [16]) ||
    tiltedBand(edges, gray, width, height, covered)
}

// A diagonal stamp can be too tall and too wide for either scan direction.
// Deskew just a connected patch of the strongest edges, not the whole page.
// Only the scratch mask is consumed. At most 1% of pixels can exceed
// the percentile cutoff above.
function tiltedBand(edges, gray, width, height, covered) {
  const group = []
  for (let i = 0; i < edges.length; i++) {
    if (!edges[i]) continue
    group.length = 0
    group.push(i)
    edges[i] = 0
    let sx = 0, sy = 0, xx = 0, yy = 0, xy = 0
    for (let j = 0; j < group.length; j++) {
      const x = group[j] % width, y = Math.floor(group[j] / width)
      sx += x
      sy += y
      xx += x * x
      yy += y * y
      xy += x * y
      for (let v = Math.max(0, y - 4); v <= Math.min(height - 1, y + 4); v++) {
        for (let u = Math.max(0, x - 4); u <= Math.min(width - 1, x + 4); u++) {
          const k = v * width + u
          if (!edges[k]) continue
          group.push(k)
          edges[k] = 0
        }
      }
    }
    const n = group.length
    if (n < 48) continue
    // Principal axis of the edge positions. Off-axis patches only.
    const angle = Math.atan2(2 * (xy - sx * sy / n), xx - yy - (sx * sx - sy * sy) / n) / 2
    if (alignStrokes(group, gray, width, height, covered, Math.cos(angle), Math.sin(angle))) return true
  }
  return false
}

function alignStrokes(group, gray, width, height, covered, c, s) {
  if (Math.min(c, Math.abs(s)) < 0.1) return false
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  let x0 = width, y0 = height, x1 = 0, y1 = 0, peak = 0
  for (const k of group) {
    const x = k % width, y = Math.floor(k / width)
    const u = x * c + y * s, v = y * c - x * s
    x0 = Math.min(x0, x)
    y0 = Math.min(y0, y)
    x1 = Math.max(x1, x + 3)
    y1 = Math.max(y1, y)
    peak = Math.max(peak, Math.abs(gray[k] - gray[k + 3]))
    left = Math.min(left, u)
    right = Math.max(right, u)
    top = Math.min(top, v)
    bottom = Math.max(bottom, v)
  }
  const span = Math.ceil(right - left + 1), depth = Math.ceil(bottom - top + 1)
  if (depth < 6 || depth > 32 || span < 2 * depth || span > 10 * depth || group.length < span * depth / 8) return false
  // The contrast measurement spans three pixels. Keep the endpoints
  // plus one pixel for rounding, and project actual ink in either polarity.
  const w = span + 8, h = depth + 8
  const patch = new Uint8Array(w * h)
  let paper = 0, quiet = 0
  for (let x = x0; x <= x1; x++) {
    const a = gray[Math.max(0, y0 - 2) * width + x], b = gray[Math.min(height - 1, y1 + 2) * width + x]
    if (Math.abs(a - b) <= peak / 4) quiet++
    paper += a + b
  }
  paper /= 2 * (x1 - x0 + 1)
  // OCR word boxes can cut through a glyph. A sliver in a narrow gap,
  // bounded on both sides by the same line with ink crossing the seam,
  // isn't independent evidence for a second, nearly vertical inscription.
  if (covered && x0 > 0 && x1 + 1 < width && 2 * (x1 - x0 + 1) <= y1 - y0 + 1) {
    let sides = 0, joined = 0
    const ink = i => Math.abs(gray[i] - paper) >= peak / 2
    for (let y = y0; y <= y1; y++) {
      const a = y * width + x0, b = y * width + x1
      if (!covered[a - 1] || !covered[b + 1]) continue
      sides++
      if (ink(a - 1) && ink(a) || ink(b + 1) && ink(b)) joined++
    }
    if (sides === y1 - y0 + 1 && joined >= 2) return false
  }
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const k = y * width + x
      const u = Math.round(x * c + y * s - left) + 4, v = Math.round(y * c - x * s - top) + 4
      if (u < 0 || u >= w || v < 0 || v >= h) continue
      if (covered?.[k]) return false
      if (Math.abs(gray[k] - paper) >= peak / 2) patch[v * w + u] = 1
    }
  }
  const dense = group.length >= span * depth / 4
  return brokenStrokes(patch, w, h, dense, quiet * 4 >= 3 * (x1 - x0 + 1))
}

// A wave, a filled shape, a run of ticks and a grid may also make a
// compact, sloping band. Require both stems and broken crossbars.
function brokenStrokes(patch, w, h, dense, quiet) {
  const columns = new Uint8Array(w), runs = new Uint8Array(w)
  let splitRows = 0, splitColumns = 0, emptyRows = 0
  let across = 0, down = 0, longest = 0, occupied = 0
  for (let y = 1; y < h - 1; y++) {
    let count = 0, start = 0, last = -3, segments = 0
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (patch[i]) {
        if (!x || !patch[i - 1]) segments++
        if (!patch[i - w] && ++runs[x] === 2) splitColumns++
        if (!columns[x]) occupied++
        down = Math.max(down, ++columns[x])
        count++
      }
      // A rule can lose a pixel or move up or down one on rotation.
      if (patch[i] || patch[i - w] || patch[i + w]) {
        if (x - last > 2) start = x
        last = x
        longest = Math.max(longest, x - start + 1)
      }
    }
    across = Math.max(across, count)
    if (segments >= 3) splitRows++
    // Two separate borders of an object may be projected onto the same
    // strip. On a sparse, uneven background require a common centre.
    if (!dense && !quiet && y * 3 >= h && y * 3 <= 2 * h) {
      emptyRows = count ? 0 : emptyRows + 1
      if (emptyRows >= 2) return false
    }
  }
  const span = w - 8, depth = h - 8
  if (occupied < span * 2 / 3 || down < depth / 2 || longest < span / 10) return false
  // Dense, repeatedly broken strokes in both directions can still form
  // print when diagonal sampling fragments a crossbar or joins two words.
  const interleaved = splitRows >= depth / 3 && splitColumns >= span / 5
  if (across >= span / 3 && longest <= span / 2) return true
  return dense && interleaved && across >= span / 4 && longest <= span * 2 / 3
}

function strokeBand(gray, width, height, lines, covered, thresholds = [16, 8]) {
  function direction(w, h, step, index) {
    // Limit the fallback to a short run of small marks between two calm
    // margins. A textured band in a drawing can look like a row of words.
    function strokes(left, right, first, last) {
      const span = right - left + 1, thickness = last - first + 1
      if (thickness < 4 || thickness > 32 || span < thickness * 2 || span > thickness * 10) return false
      if (first < 4 && last + 4 >= h) return false
      if (lines.length) {
        const [x, y, endX, endY] = step === 1 ? [left, first, right, last] : [first, left, last, right]
        if (lines.some(([l, t, r, b]) => x <= r && y <= b && endX >= l && endY >= t)) return false
      }
      const above = first < 4 ? last + 4 : first - 4
      const below = last + 4 >= h ? above : last + 4
      const top = Math.max(0, first - 2), bottom = Math.min(h - 1, last + 2)
      let peak = 0, low = 255, high = 0
      for (let x = left; x <= right; x++) {
        const paper = (gray[index(x, above)] + gray[index(x, below)]) / 2
        low = Math.min(low, paper)
        high = Math.max(high, paper)
        if (high - low > 32) return false
        for (let y = top; y <= bottom; y++)
          peak = Math.max(peak, Math.abs(gray[index(x, y)] - paper))
      }
      // Compare coverage column by column at a fraction of local contrast.
      // Broad flat marks and evenly filled rules aren't enough.
      const threshold = Math.max(8, peak / 5)
      let ink = 0, changes = 0, quiet = 0, occupied = 0, prior = 0
      for (let x = left; x <= right; x++) {
        const a = gray[index(x, above)], b = gray[index(x, below)]
        if (Math.abs(a - b) <= 20) quiet++
        const paper = (a + b) / 2
        let count = 0
        for (let y = top; y <= bottom; y++) {
          if (Math.abs(gray[index(x, y)] - paper) >= threshold) count++
        }
        if (count) occupied++
        if (prior && count && count !== prior) changes++
        prior = count
        ink += count
      }
      const fill = ink / ((bottom - top + 1) * span)
      return quiet > span * 0.8 && occupied > span * 0.5 && changes > span * 0.2 && fill > 0.1 && fill < 0.95
    }

    // A coarser pass ignores fine texture behind a label. The lighter pass
    // can find fainter strokes against plain paper. No additional OCR run.
    for (const threshold of thresholds) {
      let top = -1, last = -1, left = w, right = 0
      for (let y = 0; y < h + 2; y++) {
        let start = 0, end = 0, edges = 0, previous = 0
        let longest = 0, rowLeft = w, rowRight = 0
        for (let x = 0, i = index(0, y); y < h && x < w - 3; x++, i += step) {
          if (covered && (covered[i] || covered[i + 3 * step])) continue
          const diff = gray[i + 3 * step] - gray[i]
          if (Math.abs(diff) < threshold || previous * diff > 0) continue
          if (!edges || x - end > 12) {
            start = x
            edges = 0
          }
          end = x + 3
          previous = diff
          if (++edges > longest) {
            longest = edges
            rowLeft = start
            rowRight = end
          }
        }
        if (longest >= 5) {
          if (top < 0) top = y
          left = Math.min(left, rowLeft)
          right = Math.max(right, rowRight)
          last = y
        } else if (top >= 0 && y > last + 1) {
          if (strokes(left, right, top, last)) return true
          top = -1
          left = w
          right = 0
        }
      }
    }
    return false
  }
  // Read across and down in place without allocating a second bitmap.
  return direction(width, height, 1, (x, y) => y * width + x) ||
    direction(height, width, width, (x, y) => x * width + y)
}
