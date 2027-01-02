import test from 'node:test'
import assert from 'node:assert/strict'
import * as small from '../src/smallPrint.js'
import { possiblePrint } from '../src/printStrokes.js'

// Synthetic type-like strokes and a heading. The shape has no actual
// characters. All decisions about the picture stay separate from the OCR.
function page({ side = 'top', second = false, dark = false, edge = false, blocked = false } = {}) {
  const width = 460, height = 328
  const raster = new Uint8Array(width * height).fill(dark ? 19 : 234)
  function mark(x, y, vertical = false) {
    for (let u = 0; u < 70; u++) {
      const t = u % 14
      for (let v = 0; v < 14; v++) {
        const line = t < 12 && (t <= 1 || t >= 10 || v <= 1 || v >= 12 || v === 6 || (t === 5 && v < 10))
        if (line) raster[(y + (vertical ? u : v)) * width + x + (vertical ? v : u)] = dark ? 109 : 86
      }
    }
  }
  mark(198, 122)
  const vertical = side === 'left' || side === 'right'
  const x = vertical ? (side === 'left' ? 61 : 397) : side === 'corner' ? 333 : 207
  const y = vertical ? 108 : edge ? 1 : side === 'top' ? 44 : 281
  mark(x, y, vertical)
  if (side === 'corner') raster[(y - 1) * width + x + 5] = 100
  if (second) mark(203, 244)
  if (blocked) raster[(y - 4) * width + x + 2] = dark ? 34 : 219
  return [raster, width, height, [[192, 118, 273, 140]]]
}

test('an independent margin on every edge may ask for a second read, leaving the full raster unchanged', () => {
  for (const side of ['top', 'bottom', 'left', 'right']) for (const dark of [false, true]) {
    const a = page({ side, dark })
    const original = a[0].slice()
    assert.equal(possiblePrint(...a), true)
    const note = small.isolatedNote(...a)
    assert.ok(note && note.span >= 65 && note.depth >= 12, side)
    assert.deepEqual(a[0], original)
  }
})

test('the full larger margin wins over a nested axis scan missing one edge pixel', () => {
  const a = page({ side: 'corner' })
  const full = small.detachedNotes(...a.slice(0, 3))[0]
  const row = small.detachedNotes(...a.slice(0, 3), true)[0]
  assert.equal(full.bounds[1], row.bounds[1] - 1)
  assert.deepEqual(small.isolatedNote(...a)?.bounds, full.bounds)
})

test('a second unresolved label, weak heading, collision, nearby stray marks or missing edge cannot borrow a read', () => {
  assert.equal(small.isolatedNote(...page({ second: true })), undefined)
  assert.equal(small.isolatedNote(...page({ edge: true })), undefined)
  assert.equal(small.isolatedNote(...page({ blocked: true })), undefined)
  assert.equal(small.isolatedNote(...page(), []), undefined)
  const a = page()
  a[3].push([208, 44, 214, 50])
  assert.equal(small.isolatedNote(...a), undefined)
})

test('a recovered margin must agree in both readings, score and apparent glyph footprint', () => {
  const a = { text: '温室幼苗', confidence: 95 }
  const b = { text: '温室 幼苗', confidence: 89 }
  const note = { span: 57, depth: 14 }
  assert.equal(small.sameNote(a, b, note), true)
  assert.equal(small.sameNote(a, b, { span: 82, depth: 14 }), false)
  assert.equal(small.sameNote(a, { ...b, text: '温度幼苗' }, note), false)
  assert.equal(small.sameNote(a, { ...b, confidence: 81 }, note), false)
  assert.equal(small.sameNote(a, { ...b, text: '温室' }, note), false)
  assert.equal(small.sameNote(a, { ...b, text: '温室·幼苗' }, note), false)
})

test('a fluent, confidently read instruction is not evidence that the image can be shared', () => {
  for (const words of [
    '图样切勿外借', '不对访客开放', '资料对外需核准', '授权范围受限',
    '仅供评审查阅', '严禁复制资料', '流转请先登记', '讲者专用',
  ]) {
    const reading = { text: words, confidence: 98 }
    const note = { span: Array.from(words).length * 13, depth: 13 }
    assert.equal(small.sameNote(reading, reading, note), false, words)
  }
})
