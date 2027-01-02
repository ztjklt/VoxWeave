import assert from 'node:assert/strict'
import test from 'node:test'
import { possiblePrint } from '../src/printStrokes.js'

// A row of staggered strokes on a ruled sheet. A crossbar can be split
// between adjacent rows by projection. Include both ink polarities.
function raster(angle, kind, sign) {
  const w = 385, h = 245
  const gray = new Uint8Array(w * h)
  const c = Math.cos(angle), s = Math.sin(angle)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = Math.round((x - 148) * c + (y - 103) * s) + 30
      const v = Math.round((y - 103) * c - (x - 148) * s) + 8
      const k = u % 15, row = Math.floor(u / 15)
      const crosses = k > 0 && k < 12 && (v === 2 + row || v === 12 - row || k === v)
      const stems = k === 2 || k === 10 && v > 1 && v < 14
      const lattice = k === 2 || v === 3 || v === 12
      const inside = u >= 0 && u < 60 && v >= 0 && v < 16
      const ink = inside && (kind === 'grid' ? lattice : kind === 'marks' && (crosses || stems))
      gray[y * w + x] = 125 + sign * (ink ? 97 : (x + y) % 17 === 0 ? 25 : 0)
    }
  }
  return [gray, w, h]
}

test('interleaved strokes can warrant review even at an angle, unlike continuous grid lines', () => {
  for (const sign of [-1, 1]) {
    for (const angle of [Math.PI / 5, -Math.PI / 4]) {
      assert.equal(possiblePrint(...raster(angle, 'marks', sign)), true)
      for (const kind of ['empty', 'grid']) assert.equal(possiblePrint(...raster(angle, kind, sign)), false)
    }
  }
})

test('masking one read region does not cover an independent warning beside it', () => {
  const [gray, width, height] = raster(-Math.PI / 4, 'marks', -1)
  const box = [34, 31, 112, 58]
  assert.equal(possiblePrint(gray, width, height, [box]), true)
  assert.equal(possiblePrint(gray, width, height, [box, [109, 64, 189, 144]]), false)
})
