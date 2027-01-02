import { test } from 'node:test'
import assert from 'node:assert/strict'
import dailyWit from '../src/pen/library/dailyWit.js'
import { createPenCatalog } from '../src/pen/catalog.js'
import { penDrawing, stampDrawing } from '../src/pen/drawing.js'
import { blankDrawing, personalAside } from '../src/pen/intent.js'

test('生活小插曲各有独立笔稿，只用第一人称整句和口语变体', () => {
  const catalog = createPenCatalog([['会心一笑', dailyWit]])
  const seen = new Set()
  assert.equal(dailyWit.length, 12)
  for (const row of dailyWit) {
    const [id, title, tags, marks] = row
    const phrases = tags.split(' ')
    const geometry = marks.map(mark => mark.slice(mark.indexOf(' ') + 1)).join(' ')
    assert.equal(row.length, 4)
    assert.match(id, /^[a-z][a-zA-Z]{1,25}$/u)
    for (const key of [id, title, ...phrases, geometry]) {
      assert.ok(key && !seen.has(key), id)
      seen.add(key)
    }
    assert.ok(phrases.length >= 2 && phrases.some(p => personalAside(p, p) && !blankDrawing({ text:p })), id)
    assert.deepEqual(catalog.spokenFor(id), phrases)
    assert.equal(catalog.search(title)[0]?.entry, row)
    for (const phrase of phrases) {
      const text = '哈哈，' + phrase + '。'
      assert.match(phrase, /^我(?!们)\p{Script=Han}{3,}$/u)
      assert.equal(catalog.search(phrase)[0]?.entry, row, phrase)
      assert.ok(catalog.permits(id, text, phrase) && personalAside(text, text) && !blankDrawing({ text }), phrase)
    }
  }
})

test('每一笔都能独立回放，色块闭合，笔锋留在画幅内，印章重现同一轮廓', () => {
  for (const row of dailyWit) {
    const [id, , , marks] = row
    for (const mark of marks) assert.match(mark, /^[bpshtrow_][wajycpmnksl]? [MO]/u, id)
    const { strokes } = penDrawing(row)
    const stamp = stampDrawing(structuredClone(row)).strokes
    assert.equal(strokes.length, marks.join('').match(/[MO]/gu).length, id)
    assert.equal(stamp.length, strokes.length, id)
    let end = 0
    for (const [i, { at, span, len, size, color, fill, d, ribbon, line }] of strokes.entries()) {
      assert.ok(at >= end && span > 0 && len > 0 && (size && color || fill), id)
      assert.equal(stamp[i].d, d, id)
      assert.equal(stamp[i].ribbon, ribbon, id)
      assert.doesNotMatch(d + ribbon, /NaN|Infinity|undefined/u, id)
      if (fill) {
        assert.equal(line[0].x, line.at(-1).x, id)
        assert.equal(line[0].y, line.at(-1).y, id)
      }
      for (const { x, y, u, v } of line) {
        assert.ok(Math.min(x, 240 - x) > Math.abs(u) + size, id)
        assert.ok(Math.min(y, 210 - y) > Math.abs(v) + size, id)
      }
      end = at + span
    }
    assert.ok(end > .9 && end <= 1, id)
    assert.ok(strokes.at(-1).size && !strokes.at(-1).fill, id)
  }
})
