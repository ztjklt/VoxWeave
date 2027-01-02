import assert from 'node:assert/strict'
import test from 'node:test'
import { createPenCatalog } from '../src/pen/catalog.js'
import { drawPen, penDrawing, stampDrawing } from '../src/pen/drawing.js'
import cooperation from '../src/pen/library/cooperation.js'

test('合作与示范各有独立原稿，完整动作词可在画册中找到', () => {
  const ids = new Set(cooperation.map(([id]) => id))
  const titles = new Set(), words = new Set(), pictures = new Set()
  const shelf = createPenCatalog([['日常一幕', cooperation]], ids)
  assert.ok(cooperation.length >= 8 && cooperation.length <= 12)
  assert.equal(ids.size, cooperation.length)
  for (const entry of cooperation) {
    const [id, title, tags, marks] = entry
    assert.match(id, /^[A-Za-z]{1,26}$/u)
    assert.ok(title && !titles.has(title), title)
    titles.add(title)
    assert.equal(shelf.search(title)[0]?.entry, entry)
    for (const word of tags.split(' ')) {
      assert.match(word, /^[\p{Script=Han}]{3,10}$/u)
      assert.ok(!words.has(word), word)
      words.add(word)
      assert.equal(shelf.search(word)[0]?.entry, entry, word)
    }
    const picture = marks.join('|')
    assert.ok(!pictures.has(picture), id)
    pictures.add(picture)
  }
})

test('印章与逐笔重绘保持相同路径，每一次提笔均有效且不截纸边', () => {
  for (const entry of cooperation) {
    const [id,,,marks] = entry
    const stamp = stampDrawing(entry).strokes
    const { strokes } = penDrawing(entry)
    assert.ok(marks.length > 20, id)
    assert.equal(strokes.length, marks.join('').match(/[MO]/gu).length, id)
    assert.deepEqual(strokes.map(s => s.d), stamp.map(s => s.d), id)
    let end = 0
    for (const stroke of strokes) {
      const { at, span, len, line, d, ribbon, size, fill, color } = stroke
      assert.ok(at >= end && span > 0 && len > 0 && line.length > 1, id)
      assert.ok((size && color) || fill, id)
      assert.match(d, /^M[\d. ]+/u)
      assert.doesNotMatch(d + ribbon, /NaN|undefined|Infinity/u)
      const pad = Math.max(1, size)
      for (const { x, y, u, v } of line) {
        assert.ok(x > pad && x < 240 - pad && y > pad && y < 210 - pad, id)
        assert.ok(Number.isFinite(u) && Number.isFinite(v), id)
      }
      end = at + span
    }
    assert.ok(end > .9 && end <= 1, id)
    assert.ok(strokes.some(s => s.ribbon && s.color === '#203b33'), id)
    assert.ok(strokes.some(s => s.fill === '#fff8df'), id)
    assert.ok(strokes.some(s => s.color === '#b94a2b' || s.fill === '#d76843'), id)
  }
})

// Count the drawn contours without requiring a browser or a native canvas.
function contours(entry, progress) {
  const paths = []
  let start
  const context = {
    globalAlpha:1,
    save() {}, restore() {}, beginPath() {}, closePath() {}, fill() {}, arc() {},
    moveTo(x, y) { start = [x, y] },
    lineTo(x, y) { assert.ok(Number.isFinite(x) && Number.isFinite(y)) },
    stroke() { paths.push(start) },
  }
  drawPen(context, entry, progress)
  return paths
}

test('回放从留白开始，中间帧只出现已落笔的轮廓，完成帧无缺笔', () => {
  for (const entry of cooperation) {
    const { strokes } = penDrawing(entry)
    const expected = strokes.filter(s => s.size).map(s => [s.line[0].x, s.line[0].y])
    let count = 0
    assert.deepEqual(contours(entry, 0), [])
    for (const progress of [.25, .5, .75, 1]) {
      const paths = contours(entry, progress)
      assert.ok(paths.length > count, entry[0])
      assert.deepEqual(paths, expected.slice(0, paths.length), entry[0])
      count = paths.length
    }
    assert.equal(count, expected.length, entry[0])
  }
})
