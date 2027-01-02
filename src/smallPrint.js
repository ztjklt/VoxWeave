import { possiblePrint } from './printStrokes.js'
import { uncertainPrintScope } from './materialPrivacy.js'
import { disputed, isQuestion, unreliable } from './statementChecks.js'

function shades({ width, height, data }) {
  const gray = new Uint8Array(width * height)
  for (let i = 0; i < gray.length; i++)
    gray[i] = (3 * data[i * 4] + 6 * data[i * 4 + 1] + data[i * 4 + 2]) / 10
  return gray
}

// A forced line reading on a landscape or an illustration is often nonsense.
// Look instead for a short band of print on a mostly uniform background.
// The source has already been composited and bounded to 1800 px by the importer.
export function printBand(image, luminance) {
  const { width, height } = image
  if (width < 16 || height < 10 || width > 1800 || height > 1800) return
  const gray = luminance || shades(image)
  const histogram = new Uint32Array(256)
  for (let i = 0; i < gray.length; i++) histogram[gray[i]]++
  const paper = histogram.indexOf(Math.max(...histogram))
  const plain = histogram.slice(Math.max(0, paper - 8), paper + 9).reduce((n, count) => n + count, 0)
  if (plain < gray.length * 2 / 3) return

  // Ignore isolated noise and tall rules at the margins. Keep both polarities.
  const columns = new Uint16Array(width)
  for (let i = 0; i < gray.length; i++) {
    if (Math.abs(gray[i] - paper) >= 24) columns[i % width]++
  }
  const ink = (x, y) => columns[x] > 1 && columns[x] <= height / 2 && Math.abs(gray[y * width + x] - paper) >= 24
  let top = 0, left = width, right = 0, area = 0
  for (let y = 0; y <= height; y++) {
    let start = width, end = 0, pixels = 0
    for (let x = 0; y < height && x < width; x++) {
      if (ink(x, y)) {
        pixels++
        start = Math.min(start, x)
        end = x
      }
    }
    if (pixels >= 3) {
      left = Math.min(left, start)
      right = Math.max(right, end)
      area += pixels
      continue
    }
    const w = right - left + 1, h = y - top
    if (h >= 5 && h <= 40 && w >= 2 * h && w <= 50 * h &&
        area > w * h / 16 && area < .95 * w * h)
      return { left, top, w, h, paper }
    top = y + 1
    left = width
    right = area = 0
  }
}

// A drawing can dominate page-wide contrast while paragraph OCR misses an
// oblique note in a separate margin. Locate isolated columns on plain paper,
// independently of both the OCR boxes and the main illustration.
export function detachedNotes(gray, width, height, rows = false) {
  if (width < 60 || height < 24 || width > 1800 || height > 1800 || gray.length !== width * height) return []
  const levels = new Uint32Array(256)
  for (let i = 0; i < gray.length; i++) levels[gray[i]]++
  const paper = levels.indexOf(Math.max(...levels))
  let plain = 0
  for (let v = Math.max(0, paper - 8); v <= Math.min(255, paper + 8); v++) plain += levels[v]
  if (plain * 3 < gray.length) return []
  const strength = i => Math.abs(gray[i] - paper)
  const extent = rows ? height : width
  const columns = new Uint16Array(extent)
  for (let i = 0; i < gray.length; i++) if (strength(i) >= 24)
    columns[rows ? Math.floor(i / width) : i % width]++
  const bands = []
  let first = -1, last = -1
  for (let x = 0; x <= extent + 8; x++) {
    if (columns[x] > 1) {
      if (first < 0) first = x
      last = x
    } else if (first >= 0 && x - last > 8) {
      bands.push([first, last])
      first = -1
    }
  }
  if (bands.length < 2) return []
  const notes = []
  for (const [left, right] of bands) {
    if (right - left < 5 || (3 * right > extent && 3 * left < 2 * extent)) continue
    let n = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0
    const ink = []
    for (let x = rows ? 0 : left; x <= (rows ? width - 1 : right); x++) {
      for (let y = rows ? left : 0; y <= (rows ? right : height - 1); y++) {
        const i = y * width + x
        if (strength(i) < 24) continue
        n++
        sx += x
        sy += y
        xx += x * x
        yy += y * y
        xy += x * y
        if (n <= 8000) ink.push(i)
      }
    }
    if (n < 48 || n > 8000) continue
    const angle = Math.atan2(2 * (xy - sx * sy / n), xx - yy - (sx * sx - sy * sy) / n) / 2
    const c = Math.cos(angle), s = Math.sin(angle)
    let u = Infinity, v = Infinity, r = -Infinity, b = -Infinity
    let x0 = width, y0 = height, x1 = 0, y1 = 0
    for (const i of ink) {
      const x = i % width, y = Math.floor(i / width)
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
      u = Math.min(u, x * c + y * s)
      v = Math.min(v, y * c - x * s)
      r = Math.max(r, x * c + y * s)
      b = Math.max(b, y * c - x * s)
    }
    const span = Math.ceil(r - u + 1), depth = Math.ceil(b - v + 1)
    if (depth < 6 || depth > 40 || span < 2 * depth || span > 14 * depth || n < span * depth / 10) continue
    // Repeated ticks, rules and solid bars are not enough. Check for
    // discontinuities in the ink along and across the principal direction.
    const down = new Uint8Array(span), prior = new Uint8Array(span)
    let broken = 0
    for (let j = 0; j < depth; j++) {
      let lastInk = false, runs = 0
      for (let k = 0; k < span; k++) {
        const x = Math.round((u + k) * c - (v + j) * s)
        const y = Math.round((u + k) * s + (v + j) * c)
        const axis = rows ? y : x
        const dark = axis >= left && axis <= right && x >= 0 && x < width &&
          y >= 0 && y < height && strength(y * width + x) >= 24
        if (dark && !prior[k]) down[k]++
        if (dark && !lastInk) runs++
        prior[k] = lastInk = dark
      }
      if (runs >= 4) broken++
    }
    if (broken * 4 >= depth && down.filter(n => n >= 2).length * 6 >= span) {
      notes.push({ u, v, angle, span, depth, paper, bounds: [x0, y0, x1, y1] })
      if (notes.length > 1) break
    }
  }
  return notes
}

// Only reconsider a warning about a single, detached, previously unread
// label. A note overlapping even part of an OCR line is not independent.
// Repeat both stroke checks with only that island removed from a *copy*.
// A weak heading or another patch of unexplained ink keeps the warning.
export function isolatedNote(gray, width, height, lines, retryLines) {
  if (!lines?.length) return
  const notes = detachedNotes(gray, width, height)
  if (notes.length > 1) return
  const other = detachedNotes(gray, width, height, true)
  // The edge detector needs two pixels per column. On a rotated line,
  // the other axis may miss a single tip. Never merge adjoining labels.
  const encloses = (a, b) => a.bounds.every((v, i) => {
    const extra = (v - b.bounds[i]) * (i < 2 ? -1 : 1)
    return extra >= 0 && extra <= 1
  })
  let note
  for (const n of [...notes, ...other]) {
    const [l, t, r, b] = n.bounds
    if (lines.some(([x, y, endX, endY]) => x <= r && y <= b && endX >= l && endY >= t)) {
      if (notes.includes(n)) return
      continue
    }
    if (!note || encloses(n, note)) note = n
    else if (!encloses(note, n)) return
  }
  if (!note || note.depth < 8 || note.span < 3 * note.depth) return
  const [l, t, r, b] = note.bounds
  if (l < 6 || t < 6 || r + 6 >= width || b + 6 >= height) return
  for (let y = t - 6; y <= b + 6; y++)
    for (let x = l - 6; x <= r + 6; x++) {
      if (x >= l - 1 && x <= r + 1 && y >= t - 1 && y <= b + 1) continue
      if (Math.abs(gray[y * width + x] - note.paper) > 8) return
    }
  const rest = gray.slice()
  for (let y = t - 1; y <= b + 1; y++)
    rest.fill(note.paper, y * width + l - 1, y * width + r + 2)
  if (possiblePrint(rest, width, height, lines) ||
      (retryLines !== undefined && possiblePrint(rest, width, height, retryLines))) return
  return note
}

// Rotate a single detached mark only in the short-lived recognition worker.
// Reuse its sensitivity checks. Never treat this local reading as a caption,
// keyword or public text, and never lift the main scan's previous warning.
export function sameNote(first, second, complete) {
  if (!(first?.confidence >= 80 && second?.confidence >= 80 &&
        first.confidence <= 100 && second.confidence <= 100 &&
        Math.max(first.confidence, second.confidence) >= 90)) return false
  const line = s => String(s || '').normalize('NFKC').replace(/[ \t]/gu, '')
  const a = line(first.text)
  // If rescuing a stroke warning, require a full row of square glyphs.
  // Two identical readings of a short substring cannot explain a longer row.
  if (complete && (!(first.confidence >= 85 && second.confidence >= 85) ||
      !(complete.span > 0 && complete.depth >= 8) ||
      !/^\p{Script=Han}{4,16}$/u.test(a) || uncertainPrintScope(a) ||
      Math.abs(complete.span / complete.depth - Array.from(a).length) > 0.65)) return false
  return /^[\p{L}\p{N}]{4,32}$/u.test(a) && a === line(second.text)
}

async function confirmNote(canvas, note, read, complete = false) {
  const { u, v, angle, span, depth, paper } = note
  async function sample(reverse, target) {
    // Keep the two resamplings distinct even for a very shallow strip.
    const scale = Math.min(target === 32 ? 4 : 5, target / depth)
    const w = Math.ceil(span * scale) + 32, h = Math.ceil(depth * scale) + 32
    const patch = new OffscreenCanvas(w, h)
    const out = patch.getContext('2d')
    out.fillStyle = '#fff'
    out.fillRect(0, 0, w, h)
    out.beginPath()
    out.rect(12, 12, w - 24, h - 24)
    out.clip()
    out.translate(w / 2, h / 2)
    out.scale(scale, scale)
    if (reverse) out.rotate(Math.PI)
    out.translate(-u - span / 2, -v - depth / 2)
    out.rotate(-angle)
    out.imageSmoothingQuality = 'high'
    if (paper < 128) out.filter = 'invert(100%)'
    out.drawImage(canvas, 0, 0)
    return read(await (await patch.convertToBlob()).arrayBuffer(), 7)
  }
  let confirmed = false
  for (const reverse of [false, true]) {
    const first = await sample(reverse, 32)
    if (complete && uncertainPrintScope(first.text)) return false
    if (!(first.confidence >= 80)) continue
    const second = await sample(reverse, 45)
    if (complete && uncertainPrintScope(second.text)) return false
    if (!sameNote(first, second, complete && note)) {
      if (complete && first.confidence >= 85 && second.confidence >= 85) return false
      continue
    }
    if (!complete) return true
    // A rescued warning needs a unique reading direction, and must not
    // ignore a conflicting restriction visible in the opposite direction.
    if (confirmed) return false
    confirmed = true
  }
  return confirmed
}

// Only a single, complete line on otherwise plain paper may be reread
// this way. printBand by itself ignores some columns and stops at the first
// band. Inspect all channels and all margins, including those columns.
export function lonePrintLine(image) {
  const { width, height, data } = image
  if (!(data instanceof Uint8ClampedArray) || !Number.isInteger(width) || !Number.isInteger(height) ||
      width < 32 || height < 24 || width > 1800 || height > 1800 || data.length !== width * height * 4) return
  const gray = shades(image)
  const band = printBand(image, gray)
  if (!band) return
  const { left, top, w, h, paper } = band
  if (h < 8 || h > 24 || w < 3 * h || w > 16 * h || left < 6 || top < 6 ||
      left + w + 6 > width || top + h + 6 > height || Math.abs(gray[0] - paper) > 4) return
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4
    if (data[i + 3] !== 255) return
    const d = Math.max(Math.abs(data[i] - data[0]), Math.abs(data[i + 1] - data[1]),
      Math.abs(data[i + 2] - data[2]))
    if (d <= 3) continue
    // Outside the row, even opposite deviations from the background
    // must stay below the faintest stroke pass (eight levels).
    if (x < left - 2 || y < top - 2 || x >= left + w + 2 || y >= top + h + 2 ||
        Math.abs(gray[i / 4] - paper) < d / 2) return
  }
  return { left, top, span: w, depth: h, paper }
}

// The two enlarged reads must independently explain the entire footprint
// and agree with every nonempty prior observation, including the sparse
// pass. Never promote a disagreeing guess by averaging confidence scores.
export function verifiedPrintLine(line, prior, first, second) {
  if (!line || !Array.isArray(prior) || !prior.length ||
      ![first, second].every(r => typeof r?.text === 'string' && Number.isInteger(r.confidence) && r.confidence >= 90) ||
      !sameNote(first, second, line)) return false
  const normalize = text => text.normalize('NFKC').replace(/[ \t]/gu, '')
  const text = normalize(first.text)
  if (unreliable.test(text) || disputed.test(text) || isQuestion(text) ||
      /改为|收回|改正|引述|引用|转述|举例|例如|据称|原话|[他她]说/u.test(text)) return false
  return prior.some(r => r?.text) && [...prior, first, second].every(r =>
    typeof r?.text === 'string' && !r.sensitive && !r.unclear && !r.error &&
    (!r.text || normalize(r.text) === text))
}

async function printCanvas(image) {
  const source = await createImageBitmap(new Blob([image], { type: 'image/png' }))
  const canvas = new OffscreenCanvas(source.width, source.height)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.drawImage(source, 0, 0)
  source.close()
  return { canvas, context, imageData: context.getImageData(0, 0, canvas.width, canvas.height) }
}

// Read an independently captioned illustration only. The caller retains
// its original caption and never receives the new text as names or cues.
export async function rereadPrintLine(image, prior, read) {
  if (typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function' ||
      !prior.some(r => r.text) || prior.some(r => uncertainPrintScope(r.text))) return
  const earlier = prior.map(r => r.text.normalize('NFKC').replace(/[ \t]/gu, '')).filter(Boolean)
  if (!/^\p{Script=Han}{4,16}$/u.test(earlier[0]) || earlier.some(s => s !== earlier[0])) return
  const { canvas, imageData } = await printCanvas(image)
  const line = lonePrintLine(imageData)
  if (!line) return
  const { left, top, span, depth, paper } = line
  const sample = async (scale, mode) => {
    const patch = new OffscreenCanvas((span + 8) * scale, (depth + 8) * scale)
    const out = patch.getContext('2d')
    out.imageSmoothingQuality = 'high'
    if (paper < 128) out.filter = 'invert(100%)'
    out.drawImage(canvas, left - 4, top - 4, span + 8, depth + 8, 0, 0, patch.width, patch.height)
    return read(await (await patch.convertToBlob()).arrayBuffer(), mode)
  }
  const first = await sample(3, 7)
  if (first.confidence < 90 || uncertainPrintScope(first.text)) return
  const second = await sample(4, 6)
  if (verifiedPrintLine(line, prior, first, second)) return Math.min(first.confidence, second.confidence)
}

// Keep the retry local to the short-lived OCR worker. At most one small
// contrast-enhanced strip per blank reading. Never emit the strip as artwork.
export async function inspectSmallPrint(image, lines = [], retryLines, read) {
  if (typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function') return {}
  const { canvas, context, imageData } = await printCanvas(image)
  const gray = shades(imageData)
  // A weak reading alone cannot classify an image. Look for actual
  // strokes once more without treating the uncertain line as covered.
  const possible = possiblePrint(gray, canvas.width, canvas.height, lines) ||
    (retryLines !== undefined && possiblePrint(gray, canvas.width, canvas.height, retryLines))
  if (lines.length) {
    if (possible) {
      const note = read && isolatedNote(gray, canvas.width, canvas.height, lines, retryLines)
      // The worker still blocks any sensitive or uncertain reading at any
      // scale, including these samples. This does not supply text or consent.
      return { possible: !note || !(await confirmNote(canvas, note, read, true)) }
    }
    const notes = detachedNotes(gray, canvas.width, canvas.height)
    if (!notes.length) return { possible }
    return { possible: notes.length > 1 || !read || !(await confirmNote(canvas, notes[0], read)) }
  }
  const band = printBand(imageData, gray)
  if (!band) return { possible }
  const { left, top, w, h, paper } = band
  const strip = context.getImageData(left, top, w, h)
  const d = strip.data
  for (let i = 0; i < d.length; i += 4) {
    const shade = (3 * d[i] + 6 * d[i + 1] + d[i + 2]) / 10
    d[i] = d[i + 1] = d[i + 2] = 255 - (Math.abs(shade - paper) - 12) * 4
  }
  context.putImageData(strip, left, top)
  const scale = Math.min(5, 40 / h, 1800 / w)
  const enlarged = new OffscreenCanvas(Math.round(scale * w) + 32, Math.round(scale * h) + 32)
  const out = enlarged.getContext('2d')
  out.fillStyle = '#fff'
  out.fillRect(0, 0, enlarged.width, enlarged.height)
  out.imageSmoothingQuality = 'high'
  out.drawImage(canvas, left, top, w, h, 16, 16, enlarged.width - 32, enlarged.height - 32)
  return { possible, strip: await (await enlarged.convertToBlob()).arrayBuffer() }
}
