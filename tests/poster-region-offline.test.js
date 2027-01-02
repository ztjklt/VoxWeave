import assert from 'node:assert/strict'
import test from 'node:test'
import { posterDirection, resolvePosterRegion, validPosterBox } from '../src/posterRegion.js'
import { readingPage, readingScope } from '../src/posterReading.js'

// Normalized ground truth comes from the drawing rectangles, never from
// the detector. All inputs are generated in memory, with no canvas backend.
function paper(width, height, dark) {
  const data = new Uint8ClampedArray(width * height * 4)
  function fill(x, y, right, bottom, value = dark ? 230 : 35) {
    assert.ok(x >= 0 && y >= 0 && right <= width && bottom <= height && x < right && y < bottom)
    for (let j = y; j < bottom; j++) for (let i = x; i < right; i++) {
      const p = 4 * (j * width + i)
      data[p] = data[p + 1] = data[p + 2] = value
      data[p + 3] = 255
    }
  }
  fill(0, 0, width, height, dark ? 15 : 251)
  return { image: { data, width, height }, fill }
}

function layout(kind, i) {
  const w = 336 + i * 9, h = 220 + 7 * (i % 5)
  const { image, fill } = paper(w, h, i % 2)
  const box = ([x, y, r, b]) => [x / w, y / h, r / w, b / h]
  if (kind === 2) {
    const widths = [[0, 0.39, 1], [0, 0.31, 0.69, 1], [0, 0.2, 0.47, 0.78, 1]]
    const edges = widths[i % 3].map(f => Math.round(f * w))
    const n = edges.length - 1, index = (i + 1) % n
    const expected = box([edges[index], 0, edges[index + 1], h])
    const code = String(index + 1)
    const request = '请看第' + code + '栏'
    // Running header / footer rules span gutters. Columns have staggered
    // baselines and ragged right edges, without a row of aligned panels.
    fill(12, 7, w >> 1, 16)
    if (i !== 0) fill(4, 34, w - 4, 36)
    if (i % 2) fill(4, h - 17, w - 4, h - 15)
    for (let k = 0; k < n; k++) {
      for (let y = 45 + k * 2; y < h - 26; y += 10 + k)
        fill(edges[k] + 8, y, edges[k + 1] - 8 - ((y * 3 + k) % 13), y + 3)
    }
    return { expected, request, code, image }
  }
  const split = Math.round(w * [0.42, 0.57, 0.49, 0.36, 0.61][i % 5])
  const mid = Math.round(h * [0.49, 0.54, 0.58, 0.51, 0.55][i % 5])
  const top = 12 + i * 2, gutter = 6 + (i % 3) * 2
  const panels = [[9, top, split - gutter, mid - gutter], [split + gutter, top, w - 9, mid - gutter],
    [9, mid + gutter, split - gutter, h - 8], [split + gutter, mid + gutter, w - 9, h - 8]]
  const index = (i + kind) % 4
  const expected = box(panels[index])
  const code = ['nw', 'ne', 'sw', 'se'][index]
  const request = '请留意' + ['左上', '右上', '左下', '右下'][index] + '角'
  for (const [x, y, r, b] of panels) {
    fill(x, y, r, y + (kind ? 2 : 9))
    if (!kind) {
      fill(x, y, x + 2, b)
      fill(r - 2, y, r, b)
      fill(x, b - 2, r, b)
      for (let row = y + 17; row < b - 11; row += 16) {
        fill(x + 8, row, x + 14, row + 6)
        fill(x + 19, row, r - 15 - (row % 17), row + 3)
      }
    } else {
      fill(x + 9, y + 10, x + 11, b - 8)
      fill(x + 9, b - 10, r - 7, b - 8)
      for (let col = x + 14; col < r - 16; col += 14) {
        const bar = 9 + (col * 5 + i) % (b - y - 35)
        fill(col, b - 10 - bar, col + 7, b - 10)
      }
    }
  }
  return { expected, request, code, image }
}

function iou(a, b) {
  if (!validPosterBox(a)) return 0
  const area = ([x, y, r, bottom]) => (r - x) * (bottom - y)
  const overlap = [0, 1].reduce((v, i) => v * Math.max(0, Math.min(a[i + 2], b[i + 2]) - Math.max(a[i], b[i])), 1)
  return overlap / (area(a) + area(b) - overlap)
}

for (let kind = 0; kind < 3; kind++) test('06c · declared targets ' + (kind + 1), t => {
  const scores = [], negative = [], manual = []
  for (let i = 0; i < 10; i++) {
    const { expected, image, request, code } = layout(kind, i)
    assert.equal(posterDirection(request), code)
    const bounds = resolvePosterRegion(code, image)
    const score = iou(bounds, expected)
    scores.push(score)
    const location = request.replace(/^请(?:留意|看)/u, '')
    for (const [j, phrase] of [
      '请看' + location + '还是其他区域', '请看' + location + '和左半部',
      '不必放大' + location, '稍后再看' + location, '引述如下：请看' + location,
    ].entries()) if (posterDirection(phrase) !== undefined) negative.push([i + 1, j + 1])
    const node = { id: 'shared', image, posterFocus: code }
    const picked = readingScope(null, node, expected)
    const corrected = readingScope(picked, { ...node, posterFocus: 'east' }, expected)
    const replaced = readingScope(corrected, { ...node, image: {} }, expected)
    const whole = readingScope(replaced, node, null)
    const back = readingScope(whole, node, expected)
    if (!validPosterBox(expected) || picked.blocked || corrected.blocked || !replaced.blocked ||
      whole.held || !back.held || back.blocked || readingPage({ posterWhole: true, posterPart: 1, posterParts: 2 }) ||
      validPosterBox([-0.1, 0, 1, 1])) manual.push(i + 1)
  }
  t.diagnostic(JSON.stringify({ kind: kind + 1, scores: scores.map(n => +n.toFixed(6)), negative, manual }))
  assert.equal(scores.filter(n => n >= 0.6).length, 10)
  assert.deepEqual(negative, [])
  assert.deepEqual(manual, [])
})

test('06c · empty, unpartitioned, implausible and malformed samples fall back', () => {
  const { image, fill } = paper(320, 204, false)
  for (const code of ['left', '1', 'se', 'north']) assert.equal(resolvePosterRegion(code, image), undefined)
  for (let y = 12; y < 187; y += 14) fill(3, y, 317, y + 2)
  for (const code of ['left', '1', 'middle', '4']) assert.equal(resolvePosterRegion(code, image), undefined)
  for (const [width, height] of [[320.5, 204], [0, 180], [500, 182], ['320', 204]])
    assert.equal(resolvePosterRegion('se', { width, height, data: new Uint8Array(width * height * 4) }), undefined)
})

test('06c · running headings cannot establish or override the body column count', t => {
  const shapes = [
    [[8, 350]],
    [[9, 100], [130, 225], [256, 350]],
    [[9, 240], [270, 350]],
    [],
    [[9, 155], [181, 350]],
  ]
  const unexpected = []
  for (const [i, body] of shapes.entries()) {
    const { image, fill } = paper(360, 240, i % 2)
    fill(9, 15, 155, 17)
    fill(181, 15, 350, 17)
    for (let y = 66; y < 224; y += 14) for (const [l, r] of body) fill(l, y, r, y + 2)
    const actual = resolvePosterRegion('2', image)
    if (i === 4 ? iou(actual, [0.5, 0.05, 0.98, 1]) < 0.9 : actual) unexpected.push(i + 1)
  }
  t.diagnostic(JSON.stringify({ unexpected }))
  assert.deepEqual(unexpected, [])
})
