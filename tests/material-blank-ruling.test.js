import test from 'node:test'
import { crc32, deflateSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { onlyRuling, pixelWarning, finishBlank } from '../src/blankRuling.js'
import { possiblePrint } from '../src/printStrokes.js'
import { strokeCluster } from '../src/materialPrintCheck.js'
import { scanReview } from '../src/materialPrivacy.js'

const w = 336, h = 208
const lattice = (x, y) => x % 10 === 0 || y % 4 === 0
const hatch = (x, y) => (x - y) % 10 === 0 || (x + y) % 10 === 0
function page(draw, dark = false, width = 81, height = 17) {
  const gray = new Uint8Array(w * h).fill(dark ? 18 : 240)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++)
    if (draw(x, y)) gray[(41 + y) * w + x + 49] = dark ? 230 : 38
  const data = new Uint8ClampedArray(gray.length * 4)
  for (let i = 0; i < gray.length; i++) {
    data.fill(gray[i], 4 * i, 4 * i + 3)
    data[4 * i + 3] = 255
  }
  return { gray, width: w, height: h, data }
}

test('short rules still trigger the original detectors, but can explain the entire native image', () => {
  for (const dark of [false, true]) {
    const grid = page(lattice, dark), crossed = page(hatch, dark)
    assert.equal(strokeCluster(grid.gray, w, h), true)
    assert.equal(possiblePrint(crossed.gray, w, h), true)
    for (const image of [grid, crossed, page((x, y) => x % 8 === 0 || y === 0, dark),
      page((x, y) => x % 12 < 2 || y % 10 < 2, dark, 98, 32)]) {
      const before = image.data.slice()
      assert.ok(onlyRuling(image))
      assert.deepEqual(image.data, before)
    }
  }
})

test('a missing stroke, overlay, equal-luminance ink, translucent pixel or extra corner mark keeps review', () => {
  for (const draw of [lattice, hatch]) {
    for (const [x, y, rgba] of [
      [49, 41, [240, 240, 240, 255]], [50, 43, [38, 38, 38, 255]],
      [56, 43, [242, 239, 240, 255]], [49, 41, [38, 38, 38, 254]],
      [w - 1, h - 1, [38, 38, 38, 255]],
    ]) {
      const image = page(draw)
      image.data.set(rgba, 4 * (w * y + x))
      assert.equal(onlyRuling(image), false)
    }
    const overlay = page((x, y) => draw(x, y) || x % 11 === 2 && y < 12 || y === 7 && x < 34)
    assert.equal(onlyRuling(overlay), false)
  }
  const original = page(lattice)
  assert.equal(onlyRuling({ ...original, data: original.data.slice(4) }), false)
})

test('a glyph, a periodic tile, uneven ticks and barcode-like runs are not blank ruling', () => {
  for (const draw of [
    (x, y) => x === 9 || x === 30 || y === 6 || y === 14,
    (x, y) => x % 8 === 0 || y === 10,
    (x, y) => x === 0 || x === 40 || y % 10 === 0,
    (x, y) => x % 8 < 4 && y % 7 < 4,
    (x, y) => [0, 6, 10, 27, 40].includes(x) || !y || y === 20,
    x => x % 8 < 2,
  ]) assert.equal(onlyRuling(page(draw, false, 41, 21)), false)
})

test('the only request is an unresolved pixel warning after genuinely blank readings', () => {
  const blank = { sensitive: false, uncertain: false, paragraphInk: false, sparse: { text: '' } }
  const request = pixelWarning(blank)
  assert.equal(request.checkRuling, true)
  assert.equal(scanReview(request), 'unclear')
  assert.equal(pixelWarning({ ...blank, strip: true, forced: { text: '' } }).checkRuling, true)
  for (const extra of [
    { sensitive: true }, { uncertain: true }, { paragraphInk: true }, { sparse: undefined },
    { sparse: { text: '@' } }, { strip: true },
    ...['。', 'AAAAAA', '仅限本人', '普通图注', '7'].map(text => ({ strip: true, forced: { text } })),
  ]) {
    const warning = pixelWarning({ ...blank, ...extra })
    assert.deepEqual(warning, { empty: true, sensitive: !!extra.sensitive, unclear: true })
    assert.equal(scanReview(warning), extra.sensitive ? 'sensitive' : 'unclear')
  }
  for (const image of [undefined, { naturalWidth: 1801, naturalHeight: 30 },
    { naturalWidth: w, naturalHeight: h, src: 'data:image/png;base64,AA==' }]) {
    const result = finishBlank(request, image)
    assert.deepEqual(result, { empty: true, sensitive: false, unclear: true })
  }
  assert.equal(scanReview(finishBlank({ ...request, sensitive: true })), 'sensitive')
})

test('overprinted crossings have to agree everywhere, in both colour and position', () => {
  const image = page(hatch)
  for (let y = 0; y < 17; y++) for (let x = 0; x < 81; x++)
    if ((x + y) % 10 === 0 && (x - y) % 10 === 0)
      image.data.set([16, 16, 16], 4 * ((41 + y) * w + 49 + x))
  assert.equal(onlyRuling(image), true)
  const crossing = 4 * (41 * w + 49)
  for (const value of [[18, 15, 16], [38, 38, 38], [240, 240, 240]]) {
    image.data.set(value, crossing)
    assert.equal(onlyRuling(image), false)
  }
})

// Build a tiny anonymous PNG in memory. The canvas stand-in supplies its
// native pixels, without loading a browser, OCR engine or image fixture.
function png({ data }, animated = false) {
  function chunk(name, bytes) {
    const buf = Buffer.alloc(12 + bytes.length)
    buf.writeUInt32BE(bytes.length)
    buf.write(name, 4)
    buf.set(bytes, 8)
    buf.writeUInt32BE(crc32(buf.subarray(4, -4)), buf.length - 4)
    return buf
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(w)
  header.writeUInt32BE(h, 4)
  header.set([8, 6], 8)
  const row = w * 4, raw = Buffer.alloc((row + 1) * h)
  for (let y = 0; y < h; y++)
    raw.set(data.subarray(y * row, (y + 1) * row), y * (row + 1) + 1)
  const chunks = [Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header)]
  if (animated) chunks.push(chunk('acTL', [0, 0, 0, 2, 0, 0, 0, 0]))
  chunks.push(chunk('IDAT', deflateSync(raw)), chunk('IEND', []))
  return 'data:image/png;base64,' + Buffer.concat(chunks).toString('base64')
}

test('only original, static pixels can resolve a request and the reply contains no proposal or text', () => {
  const raster = page(lattice)
  const context = { drawImage() {}, getImageData: () => raster }
  const image = { naturalWidth: w, naturalHeight: h, src: png(raster),
    ownerDocument: { createElement: () => ({ getContext: () => context }) } }
  const held = { empty: true, sensitive: false, unclear: true }
  const request = { ...held, checkRuling: true }
  assert.deepEqual(finishBlank(request, image), { empty: true, sensitive: false })
  assert.deepEqual(finishBlank(held, image), held)
  for (const extra of [{ sensitive: true }, { confidence: 0 }, { text: '禁投' }, { error: true }])
    assert.deepEqual(finishBlank({ ...request, ...extra }, image), { ...held, ...extra })
  for (const extra of [{ naturalWidth: w + 1 }, { src: png(raster, true) }, { src: image.src.slice(0, -12) },
    { ownerDocument: null }, { src: image.src.replace('png', 'jpeg') }])
    assert.deepEqual(finishBlank(request, { ...image, ...extra }), held)
})

test('a single dot cannot extend the bounds of a patch along the predicted diagonal', () => {
  const lines = page((x, y) => (x + y) % 8 === 0, false, 41, 13)
  assert.ok(onlyRuling(lines))
  lines.data.set([38, 38, 38], 4 * ((41 + 7) * w + 49 + 41))
  assert.equal(onlyRuling(lines), false)
})
