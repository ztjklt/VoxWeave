import assert from 'node:assert/strict'
import test from 'node:test'
import { possiblePrint } from '../src/printStrokes.js'

function raster(f, transpose = false) {
  const width = 172, height = 76
  const gray = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++)
      gray[transpose ? x * height + y : y * width + x] = f(x, y)
  }
  return possiblePrint(gray, transpose ? height : width, transpose ? width : height)
}

// Five abstract marks with stems of different heights and short crossbars.
// There are no embedded names, transcripts or dependence on an OCR result.
function strokes(x, y) {
  if (x < 35 || x >= 95 || y < 52 || y >= 63) return false
  const u = (x - 35) % 12, v = y - 52
  return u < 2 || (u < 9 && (v === 1 || v === 6 || v === u + 2)) || (u === 7 && v < 8)
}

test('a faint irregular band can be flagged in either direction beside an unrelated graphic', () => {
  for (const vertical of [true, false]) {
    for (const polarity of [1, -1]) {
      const value = (x, y) => y < 40 ? (x * 71 + y * 17) % 256 :
        113 + polarity * (strokes(x, y) ? 15 : 0)
      assert.equal(raster(value, vertical), true)
    }
  }
})

test('uniform rules, dense texture, solid panels and a band without a quiet margin stay unflagged', () => {
  assert.equal(raster((x, y) => y >= 60 && y < 65 ? 15 : 250), false)
  assert.equal(raster((x, y) => (x * 91 + y * 37) % 256), false)
  assert.equal(raster((x, y) => y < 35 && x >= 45 && x < 105 ? 240 : 28), false)
  assert.equal(raster((x, y) => (x < 70 ? 48 : 141) + (strokes(x, y) ? 23 : 0)), false)
})
