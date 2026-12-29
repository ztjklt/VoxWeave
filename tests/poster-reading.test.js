import assert from 'node:assert/strict'
import test from 'node:test'
import { fullPaper, maxReadingParts, readingPage, readingParts, readingScope } from '../src/posterReading.js'
import { validPosterBox } from '../src/posterRegion.js'

function sample({ width = 108, height = 276, dark = false, border = false, extra = null } = {}) {
  const data = new Uint8ClampedArray(width * height * 4)
  const lines = new Set()
  const background = dark ? 24 : 246
  const foreground = dark ? 235 : 16
  for (let y = 0; y < height; y++) {
    const line = (y % 22 > 2 && y % 22 < 13)
    if (line) lines.add(y)
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x)
      const ink = (border && x === 0) || (line && x > 8 && x + 8 < width && x % 12 < 9)
      const value = ink ? foreground : background
      data[i] = data[i + 1] = data[i + 2] = value
      data[i + 3] = 255
      extra?.(data, i, x, y)
    }
  }
  return { width, height, data, lines }
}

function expectCovered(image, box, pages) {
  assert.ok(pages?.length >= 2 && pages.length <= maxReadingParts)
  assert.equal(pages[0][1], box[1], 'keep the heading and first row')
  assert.equal(pages.at(-1)[3], box[3], 'keep the bottom edge')
  for (let n = 0; n < pages.length; n++) {
    const current = pages[n]
    assert.ok(validPosterBox(current))
    assert.equal(current[0], box[0])
    assert.equal(current[2], box[2])
    assert.ok(current[1] >= box[1] && current[3] <= box[3])
    if (!n) continue
    const last = pages[n - 1]
    assert.ok(last[1] < current[1] && last[3] < current[3])
    const overlap = (last[3] - current[1]) * image.height
    assert.ok(overlap >= 1.99 && overlap <= image.height * 0.08)
    for (let y = Math.round(current[1] * image.height); y < Math.round(last[3] * image.height); y++)
      assert.ok(!image.lines.has(y), 'a repeated band cannot contain a line of type')
  }
}

test('light and dark pages divide in blank rows and keep the same heading and footer', () => {
  for (const dark of [false, true]) {
    const image = sample({ dark })
    const before = image.data.slice()
    const pages = readingParts(image, fullPaper)
    expectCovered(image, fullPaper, pages)
    assert.deepEqual(pages, readingParts(image, fullPaper))
    assert.deepEqual(before, image.data)
  }
})

test('never scan beyond a selected rectangle or include the excluded area', () => {
  const box = [0.21, 0.08, 0.7, 0.96]
  const normal = sample()
  const dirty = sample({
    extra(d, i, x, y) {
      if (x < 108 * box[0] || x > 108 * box[2] || y < 276 * box[1] || y > 276 * box[3])
        d[i] = (x * 47 + y * 53) % 255
    },
  })
  const pages = readingParts(normal, box)
  expectCovered(normal, box, pages)
  assert.deepEqual(pages, readingParts(dirty, box))
})

test('a thin continuous ruling down a page does not obscure breaks in the paragraphs', () => {
  const image = sample({ border: true })
  expectCovered(image, fullPaper, readingParts(image, fullPaper))
})

test('a dark colored divider cannot be mistaken for a blank row', () => {
  const image = sample({
    extra(d, i, x, y) {
      if (y > 107 && y < 123) d[i] = d[i + 1] = d[i + 2] = 4
    },
  })
  for (let y = 108; y < 123; y++) image.lines.add(y)
  expectCovered(image, fullPaper, readingParts(image, fullPaper))
})

test('a full-bleed gradient, a continuous edge and isolated empty bands do not offer guessed cuts', () => {
  for (const extra of [
    (d, i, x, y) => { d[i] = (x * 39 + y * 105) & 255 },
    (d, i, x) => { if (x === 53) d[i] = 0 },
    (d, i) => { d[i + 3] = 0 },
    (d, i, x, y) => { if (y > 90) d[i] = d[i + 1] = d[i + 2] = 246 },
  ]) assert.equal(readingParts(sample({ extra }), fullPaper), undefined)
})

test('one central gutter between two crowded panels is a valid two-step fallback', () => {
  const image = sample({
    extra(d, i, x, y) {
      if (y >= 134 && y < 144) d[i] = d[i + 1] = d[i + 2] = 246
      else if (x === 64) d[i] = 0
    },
  })
  image.lines = new Set(Array.from({ length: 276 }, (_, i) => i).filter(y => y < 134 || y >= 144))
  const pages = readingParts(image, fullPaper)
  assert.equal(pages?.length, 2)
  expectCovered(image, fullPaper, pages)
})

test('invalid regions, oversize samples, low-resolution and wide evidence keep the existing mode', () => {
  const image = sample()
  for (const box of [null, undefined, [], [0, 0, 1, Infinity], [-1, 0, 1, 1], [0, 1, 1, 0], [0, 0, 1, 1.00001]])
    assert.equal(readingParts(image, box), undefined)
  for (const v of [
    null, {}, { ...image, width: 107 }, { ...image, data: [] },
    sample({ height: 481 }), sample({ width: 23 }), sample({ height: 71 }), sample({ width: 260 }),
  ]) assert.equal(readingParts(v, fullPaper), undefined)
})

test('a page is opt-in, integer and bounded, and disappears in overview', () => {
  for (const args of [[1, 1], [0, 3], [9, 9], [4, 3], [NaN, 3], [1.2, 3], [1, 2.6], ['1', 2], [null, 4]])
    assert.equal(readingPage({ posterPart: args[0], posterParts: args[1] }), undefined)
  const view = { posterPart: 2, posterParts: 3 }
  assert.equal(readingPage(), undefined)
  assert.equal(readingPage(view), 2)
  assert.equal(readingPage({ ...view, posterWhole: true }), undefined)
})


test('first selection can arrive together with new pixels, including at a reused point', () => {
  const a = { id: 'p', image: 'old', posterFocus: 'left' }
  const b = { id: 'p', image: 'new', posterFocus: 'right' }
  const box = [0.1, 0.1, 0.9, 0.9]
  for (const prior of [null, readingScope(null, a, null, null)]) {
    assert.equal(readingScope(prior, b, box, null).blocked, false)
    assert.equal(readingScope(prior, b, null, 1).blocked, false)
    assert.equal(readingScope(prior, b, box, 1).blocked, false)
  }
})

test('after a source change held regions and pages stay blocked until deselection', () => {
  const current = { id: 'p', image: 'old', posterFocus: 'right' }
  const box = [0.2, 0.1, 0.8, 0.9]
  for (const [manual, part] of [[box, null], [null, 1], [box, 2]]) {
    const holding = readingScope(null, current, manual, part)
    assert.equal(readingScope(holding, current, manual, 2).blocked, false)
    assert.equal(readingScope(holding, { ...current, posterFocus: 'left' }, manual, part).blocked, !manual)
    for (const next of [{ ...current, image: 'new' }, { ...current, id: 'q' }]) {
      const stale = readingScope(holding, next, manual, part)
      assert.equal(stale.blocked, true)
      assert.equal(readingScope(stale, next, manual, part).blocked, true)
      const reset = readingScope(stale, next, null, null)
      assert.equal(reset.blocked, false)
      assert.equal(readingScope(reset, next, manual, part).blocked, false)
    }
  }
})
