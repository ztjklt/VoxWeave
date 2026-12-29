import test from 'node:test'
import assert from 'node:assert/strict'
import { evidenceLayout, fullPaper, readingParts } from '../src/posterReading.js'

function column(seed, interrupted) {
  const width = 61 + (seed * 19) % 53
  const height = 183 + (seed * 23) % 93
  const dark = seed % 2 === 1
  const baseline = dark ? 25 : 239
  const ink = dark ? 219 : 43
  const lineHeight = 16 + seed % 8
  const opaqueMargin = seed % 2 ? width - 1 : 0
  const data = new Uint8ClampedArray(width * height * 4)
  const rows = []
  for (let y = 0; y < height; y++) {
    const text = (y + seed * 5) % lineHeight < 8
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const body = (text && x >= 4 && x < width - 3 && (x + seed * 13) % 9 < 6)
      const guard = interrupted && (x + seed + y) % 17 === 0
      const value = body || guard || x === opaqueMargin ? ink : baseline + ((x * 7 + y) % 3)
      data[i] = data[i + 1] = data[i + 2] = value
      data[i + 3] = 255
    }
    rows.push(text)
  }
  return { data, width, height, rows }
}

test('ordered coverage and contrast across 64 unrelated page geometries', () => {
  const misses = []
  for (let n = 0; n < 64; n++) {
    const image = column(n, false)
    const pages = readingParts(image, fullPaper)
    if (!pages) { misses.push(n); continue }
    assert.equal(pages[0][1], 0)
    assert.equal(pages.at(-1)[3], 1)
    for (let i = 0; i < pages.length; i++) {
      const [left, y, right, b] = pages[i]
      assert.deepEqual([left, right], [0, 1])
      assert.ok(y < b && b - y <= 0.7)
      if (!i) continue
      const end = pages[i - 1][3]
      assert.ok(y < end && end < b)
      assert.ok(!image.rows.slice(Math.round(y * image.height), Math.round(end * image.height)).some(Boolean))
    }
  }
  assert.deepEqual(misses, [])
})

test('a competing stroke in every possible gap keeps 64 different examples whole', () => {
  const falsePositives = []
  for (let n = 0; n < 64; n++) {
    if (readingParts(column(n, true), fullPaper)) falsePositives.push(n)
  }
  assert.deepEqual(falsePositives, [])
})


const board = Object.freeze({ w: 800, h: 450, font: 35, label: '自由练习' })

test('ordinary landscape slots allocate width by the available space, without moving a point', () => {
  const area = Object.freeze([0.1, 0.18, 0.9, 0.98])
  assert.equal(evidenceLayout(board, 1.6, area), 'rail')
  assert.equal(evidenceLayout(board, 2, area), 'broad')
  assert.equal(evidenceLayout(board, 2, null), 'whole')
  assert.equal(evidenceLayout(board, 2, [0, 0, 1, 0.38]), 'strip')
  assert.equal(evidenceLayout(board, 2, [0, 0, 0.14, 1]), 'column')
  assert.equal(evidenceLayout(board, 1.2, area), 'side')
})

test('tiny context, ambiguous source, long heading, restricted or annotated boards keep the original slots', () => {
  const target = [0.17, 0.31, 0.67, 0.81]
  for (const patch of [
    { label: '这个标题需要保留更宽的空间' }, { label: '一行\n下一行' }, { label: '' },
    { posterCaution: 'recognition' }, { detail: '有附加说明' }, { hasNotes: true },
    { posterPartial: true }, { w: 788 }, { h: 489 },
  ]) {
    for (const shape of [1.6, 2])
      assert.equal(evidenceLayout({ ...board, ...patch }, shape, target), 'side')
  }
  assert.equal(evidenceLayout(board, 2, target, true), 'side')
  assert.equal(evidenceLayout(board, 1.9, [0.03, 0.18, 0.15, 0.3]), 'side')
  assert.equal(evidenceLayout(board, 3.1, [0.2, 0, 0.7, 0.9]), 'side')
  assert.equal(evidenceLayout(board, 0.6, [0, 0, 1, 0.3]), 'side')
  for (const shape of [NaN, Infinity, 0, -2]) assert.equal(evidenceLayout(board, shape, target), 'whole')
})

test('a wide detail gains area only with a visible overview, clear locator and unchanged controls', () => {
  const seen = new Set()
  for (let k = 6; k <= 32; k++) {
    const shape = k / 10
    for (let i = 1; i <= 10; i++) for (let j = 1; j <= 10; j++) {
      const x = i / 10, y = j / 10
      const box = [0, 0, x, y]
      const role = evidenceLayout(board, shape, box)
      seen.add(role)
      const detail = shape * x / y
      if (detail > 2.6) assert.equal(role, 'strip')
      else if (detail < 0.74) assert.equal(role, 'column')
      else if (detail < 1.5) assert.equal(role, 'side')
      if (role !== 'broad' && role !== 'rail') continue
      const panel = role === 'broad' ? [768, 314] : [560, 376]
      const thumb = Math.min(194, shape * (role === 'broad' ? 88 : 200))
      assert.ok(thumb >= 128 && thumb / shape >= 76)
      assert.ok(x * thumb >= 32 && y * (thumb / shape) >= 24)
      assert.ok(Math.min(panel[0], panel[1] * detail) > Math.min(506, 331 * detail))
      assert.equal(evidenceLayout(board, shape, box, true), 'side')
    }
  }
  assert.deepEqual(seen, new Set(['strip', 'column', 'side', 'broad', 'rail']))
})
