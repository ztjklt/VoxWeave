import assert from 'node:assert/strict'
import { test } from 'node:test'
import { penDrawing, stampDrawing } from '../src/pen/drawing.js'
import originals from '../src/pen/library/deskStillLife.js'

test('桌面静物各有自己的物件词、题名和线稿', () => {
  assert.equal(originals.length, 12)
  const seen = new Set()
  for (const [id, title, tags, marks] of originals) {
    assert.match(id, /^[a-z][a-zA-Z]{1,25}$/u)
    const words = tags.split(' ')
    assert.ok(title.includes(words[0]), title)
    for (const word of words) assert.match(word, /^\p{Script=Han}{2,8}$/u)
    const geometry = marks.map(mark => mark.slice(mark.indexOf(' ') + 1)).join(' ')
    for (const key of [id, title, ...words, geometry]) {
      assert.ok(key && !seen.has(key), id)
      seen.add(key)
    }
  }
})

test('逐笔线条和印章相符，铺色闭合，笔锋留在纸内', () => {
  for (const row of originals) {
    const [id,,, marks] = row
    for (const mark of marks) assert.match(mark, /^[bpshtrow_][wajycpmnksl]? [MO][MLCQOZ\d. ]+$/u, id)
    const stamp = stampDrawing(structuredClone(row)).strokes
    const { strokes } = penDrawing(row)
    assert.equal(strokes.length, marks.join('').match(/[MO]/gu).length, id)
    assert.equal(stamp.length, strokes.length, id)
    let end = 0
    for (const [i, stroke] of strokes.entries()) {
      const { at, span, len, line, size, color, fill, ribbon, d } = stroke
      assert.ok(at >= end && span > 0 && len > 0 && (fill || size && color), id)
      assert.equal(d, stamp[i].d, id)
      assert.equal(ribbon, stamp[i].ribbon, id)
      if (fill) {
        assert.equal(line[0].x, line.at(-1).x, id)
        assert.equal(line[0].y, line.at(-1).y, id)
      }
      for (const { x, y, u, v } of line) {
        assert.ok(Math.min(x, 240 - x) > size + Math.abs(u), id)
        assert.ok(Math.min(y, 210 - y) > size + Math.abs(v), id)
      }
      end = at + span
    }
    assert.ok(end > .9 && end <= 1 && strokes.at(-1).size, id)
  }
})
