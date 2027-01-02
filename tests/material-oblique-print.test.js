import assert from 'node:assert/strict'
import test from 'node:test'
import { possiblePrint } from '../src/printStrokes.js'

const width = 426, height = 246

// Independent strokes, not rendered characters or a known OCR reading.
function drawing(angle, shape = 'strokes', polarity = -1) {
  const gray = new Uint8Array(width * height)
  const rad = angle * Math.PI / 180
  const c = Math.cos(rad), s = Math.sin(rad)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = Math.round((x - 197) * c + (y - 85) * s) + 32
      const v = Math.round((y - 85) * c - (x - 197) * s) + 7
      const inside = u >= 0 && u < 64 && v >= 0 && v < 14
      const k = u % 16
      const marks = k === 1 || k === 9 && v < 9 || (k <= 12 && (v === 2 || v === 8 || k + v === 14))
      const ink = inside && (shape === 'strokes' && marks || shape === 'solid' ||
        shape === 'lines' && (v === 1 || v === 9) || shape === 'ticks' && k < 2 ||
        shape === 'dots' && (k - 8) ** 2 + (v - 7) ** 2 < 16)
      gray[y * width + x] = 127 + polarity * (ink ? 84 : (x + y) % 13 ? 0 : 22)
    }
  }
  return gray
}

test('tilted short strokes can require review in light and dark ink', () => {
  for (const angle of [18, -29, 36, -57, 69]) {
    for (const polarity of [1, -1]) {
      const gray = drawing(angle, 'strokes', polarity)
      const before = gray.slice()
      assert.equal(possiblePrint(gray, width, height), true, 'angle ' + angle + ' ink ' + polarity)
      assert.deepEqual(gray, before)
      assert.equal(possiblePrint(gray, width, height, [[140, 33, 251, 135]]), false)
    }
  }
})

test('plain hatching, a solid panel, ticks, dots and paired lines stay eligible', () => {
  for (const shape of ['empty', 'solid', 'ticks', 'lines', 'dots']) {
    for (const angle of [18, -29, 36, -57, 69]) {
      assert.equal(possiblePrint(drawing(angle, shape), width, height), false, shape + ' ' + angle)
    }
  }
})

test('a deskewed patch stays local when another part of the image was read', () => {
  const title = [10, 8, 136, 36]
  const gray = drawing(-27)
  for (let y = 10; y <= 34; y++) {
    for (let x = 12; x <= 134; x++) gray[y * width + x] = (x * 13 + y * 9) % 221
  }
  assert.equal(possiblePrint(gray, width, height, [title]), true)
  assert.equal(possiblePrint(gray, width, height, [title, [140, 33, 251, 135]]), false)
})
