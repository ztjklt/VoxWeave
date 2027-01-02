// A strip of closely spaced rules can look like a short printed line. To
// reconsider that signal require a whole drawing, down to the last pixel.
// No tolerance, OCR masks, components discarded as noise or colour averaging.
function rules(counts, span) {
  let first, last, step, thickness, n = 0
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] !== span) continue
    const start = i
    while (counts[i + 1] === span) i++
    first ??= start
    thickness ??= i - start + 1
    if (thickness > 3 || i - start + 1 !== thickness) return 0
    if (n) {
      step ??= start - last
      if (step < Math.max(4, 3 * thickness) || start - last !== step) return 0
    }
    last = start
    n++
  }
  if (!n || (first !== 0 && last + thickness !== counts.length)) return 0
  if (n > 1 && (first !== 0 || last + thickness !== counts.length)) return 0
  return n
}

// Check every pixel, including the colour at every crossing. Two layers
// printed over each other can have a different shade at their intersections.
// Neither a single changed intersection nor an extra mark may be ignored.
function matches(w, h, pixel, paper, layers) {
  const colours = [paper]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const value = pixel(x, y), n = layers(x, y)
    if (n && value === paper) return false
    colours[n] ??= value
    if (value !== colours[n]) return false
  }
  return true
}

function ruled(rows, cols, pixel, paper) {
  const h = rows.length, w = cols.length
  const y = rules(rows, w), x = rules(cols, h)
  // Require outer borders or an edge with regular ticks, not an isolated
  // character with a central bar.
  const frame = x === 2 && y === 2 && Math.max(h, w) >= 3 * Math.min(h, w)
  const ticks = Math.min(x, y) === 1 && Math.max(x, y) >= 4
  return (frame || ticks || Math.min(x, y) >= 4) &&
    matches(w, h, pixel, paper, (i, j) => Number(cols[i] === h) + Number(rows[j] === w))
}

// Infer parallel or crossed diagonals from one square of the pattern.
// A repeating tile alone could contain letters. Allow one continuous
// diagonal per direction per period and reconstruct the entire rectangle.
function hatched(w, h, pixel, paper) {
  const limit = Math.min(64, Math.floor(w / 4), h)
  for (let period = 4; period <= limit; period++) {
    const rising = new Uint8Array(period), falling = new Uint8Array(period)
    for (let y = 0; y < period; y++) for (let x = 0; x < period; x++) {
      if (pixel(x, y) === paper) continue
      rising[(x + y) % period]++
      falling[(x - y + period) % period]++
    }
    const a = rising.indexOf(period), b = falling.indexOf(period)
    if (a < 0 && b < 0) continue
    if (matches(w, h, pixel, paper, (x, y) =>
      Number((x + y) % period === a) + Number((x - y + h * period) % period === b))) return true
  }
  return false
}

export function onlyRuling({ data, width, height }) {
  if (!(data instanceof Uint8ClampedArray) || data.byteOffset % 4 ||
      !Number.isInteger(width) || !Number.isInteger(height) || width < 8 || height < 8 ||
      width > 1800 || height > 1800 || data.length !== 4 * width * height) return false
  const pixels = new Uint32Array(data.buffer, data.byteOffset, data.length / 4)
  const rows = new Uint16Array(height), cols = new Uint16Array(width)
  const paper = pixels[0]
  let firstInk, secondInk, left = width, right = -1, top = height, bottom = -1, count = 0
  for (let i = 0; i < pixels.length; i++) {
    if (data[i * 4 + 3] !== 255) return false
    if (pixels[i] === paper) continue
    firstInk ??= pixels[i]
    if (pixels[i] !== firstInk) {
      secondInk ??= pixels[i]
      if (pixels[i] !== secondInk) return false
    }
    const x = i % width, y = Math.floor(i / width)
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = y
    cols[x]++
    rows[y]++
    count++
  }
  const w = right - left + 1, h = bottom - top + 1
  if (left < 4 || top < 4 || right + 4 >= width || bottom + 4 >= height ||
      Math.min(w, h) < 8 || Math.max(w, h) < 32 || count * 2 > w * h) return false
  // A lone speck on the continuation of a diagonal must not redefine
  // the drawing bounds. Require independent support on every edge.
  if (Math.min(cols[left], cols[right], rows[top], rows[bottom]) < 2) return false
  const origin = top * width + left
  const pixel = (x, y) => pixels[origin + y * width + x]
  if (ruled(rows.subarray(top, bottom + 1), cols.subarray(left, right + 1), pixel, paper)) return true
  return w >= h ? hatched(w, h, pixel, paper) : hatched(h, w, (x, y) => pixel(y, x), paper)
}

// The worker's white, possibly reduced OCR sample is insufficient evidence.
// Only reconsider small, static 8-bit PNGs in their original dimensions.
// The image has already been decoded. Decline animation, alternate colour
// profiles, unknown chunks or a size mismatch instead of trusting one frame.
function stillPng(src, width, height, opaque = false) {
  const prefix = 'data:image/png;base64,'
  if (!src.startsWith(prefix) || src.length > 512 * 1024) return false
  const bytes = atob(src.slice(prefix.length))
  const uint = i => bytes.charCodeAt(i) * 16777216 + bytes.charCodeAt(i + 1) * 65536 +
    bytes.charCodeAt(i + 2) * 256 + bytes.charCodeAt(i + 3)
  if (!bytes.startsWith('\x89PNG\r\n\x1a\n') || uint(8) !== 13 || bytes.slice(12, 16) !== 'IHDR' ||
      uint(16) !== width || uint(20) !== height || bytes.charCodeAt(24) !== 8 ||
      !(opaque ? [2] : [2, 6]).includes(bytes.charCodeAt(25))) return false
  let pixels = 0
  for (let i = 33; i + 12 <= bytes.length; i += uint(i) + 12) {
    const kind = bytes.slice(i + 4, i + 8)
    if (kind === 'IEND') return pixels > 0 && uint(i) === 0 && i + 12 === bytes.length
    if (kind === 'IDAT') pixels += uint(i)
    else if (pixels || !(kind === 'sRGB' && uint(i) === 1 || kind === 'pHYs' && uint(i) === 9)) return false
  }
  return false
}

// A white inspection sample cannot represent a translucent caption.
// Limit a line reread to opaque, original-size stills, never animations.
export function nativePrintSource(src, width, height) {
  if (typeof src !== 'string' || !Number.isInteger(width) || !Number.isInteger(height) ||
      width <= 0 || height <= 0 || width > 1800 || height > 1800) return false
  try {
    // The browser has already decoded this file. Require a complete
    // JPEG stream rather than trusting the declared MIME type alone.
    if (src.startsWith('data:image/jpeg;base64,/9j/'))
      return src.length > 64 && atob(src.slice(-8)).endsWith('\xff\xd9')
    return stillPng(src, width, height, true)
  } catch {
    return false
  }
}

function originalRuling(image) {
  try {
    const { naturalWidth: width, naturalHeight: height } = image
    if (!width || !height || width > 1800 || height > 1800 || width * height > 1024 * 1024 ||
        !stillPng(image.src, width, height)) return false
    // No background fill. Even a single translucent pixel disqualifies it.
    const canvas = image.ownerDocument.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.drawImage(image, 0, 0)
    const raster = context.getImageData(0, 0, width, height)
    return raster.width === width && raster.height === height && onlyRuling(raster)
  } catch {
    return false
  }
}

// Ask the caller for a native check only after *all* OCR passes. The
// worker response remains a warning even if a caller ignores the request.
export function pixelWarning({ sensitive, uncertain, paragraphInk, sparse, strip, forced }) {
  const held = { empty: true, sensitive, unclear: true }
  if (sensitive === false && uncertain === false && paragraphInk === false &&
      sparse?.text === '' && (strip ? forced?.text === '' : !forced)) held.checkRuling = true
  return held
}

export function finishBlank({ checkRuling, ...held }, image) {
  if (checkRuling === true && held.empty === true && held.unclear === true && held.sensitive === false &&
      !held.error && held.text === undefined && held.confidence === undefined && originalRuling(image))
    return { empty: true, sensitive: false }
  return held
}
