import test from 'node:test'
import assert from 'node:assert/strict'
import { possiblePrint } from '../src/printStrokes.js'

const width = 320, height = 160
function marks(image, x0, y0, n, ink) {
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 13 * n; x++) {
      const u = x % 13
      if (u < 2 || (u < 10 && (y === 3 || y === u + 2)) || (u === 7 && y < 7))
        image[(y0 + y) * width + x0 + x] += ink
    }
  }
}

test('a long read title does not cancel shorter unread strokes on the same line', () => {
  const data = new Uint8Array(width * height).fill(220)
  marks(data, 24, 36, 9, -182)
  const first = [21, 33, 142, 52]
  assert.equal(possiblePrint(data, width, height, [first]), false)
  marks(data, 177, 36, 4, -36)
  const before = data.slice()
  assert.equal(possiblePrint(data, width, height, [first]), true)
  assert.deepEqual(data, before)
  assert.equal(possiblePrint(data, width, height, [first, [173, 34, 232, 50]]), false)
})

test('dense grain is not text, but stronger strokes on top can warrant a review', () => {
  for (const sign of [-1, 1]) {
    const image = new Uint8Array(width * height)
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        image[y * width + x] = 115 + (x * 51 + y * 41 + x * y) % 31
    assert.equal(possiblePrint(image, width, height), false)
    marks(image, 114, 72, 5, sign * 81)
    assert.equal(possiblePrint(image, width, height), true)
  }
})

test('slight natural brightness variation does not conceal a contrasting note', () => {
  const image = new Uint8Array(width * height)
  let value = 13579
  for (let i = 0; i < image.length; i++) {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0
    image[i] = 130 + 24 * Math.sin(i / width / 8) + (value >>> 27)
  }
  assert.equal(possiblePrint(image, width, height), false)
  marks(image, 132, 47, 5, -90)
  assert.equal(possiblePrint(image, width, height), true)
})
