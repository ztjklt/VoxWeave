import { test } from 'node:test'
import assert from 'node:assert/strict'
import { penDrawing, stampDrawing } from '../src/pen/drawing.js'
import scenes from '../src/pen/library/computingScenes.js'

test('十二幅技术手绘各有独立题名、口语词和线稿', () => {
  assert.equal(scenes.length, 12)
  const seen = new Set()
  for (const [id, title, tags, marks] of scenes) {
    assert.match(id, /^[a-z][a-zA-Z]{1,25}$/u)
    assert.match(tags, /^[\p{Script=Han}]{2,}(?: [\p{Script=Han}]{2,})+$/u, id)
    const paths = marks.map(mark => mark.slice(mark.indexOf(' ') + 1)).join(' ')
    for (const value of [id, title, ...tags.split(' '), paths]) {
      assert.ok(value && !seen.has(value), id)
      seen.add(value)
    }
  }
})

test('逐笔解析，色块闭合，笔锋留在纸内，现场和印章使用同一条线', () => {
  for (const entry of scenes) {
    const [id, , , marks] = entry
    for (const mark of marks) assert.match(mark, /^[bpshtrow_][wajycpmnksl]? [MO]/u, id)
    const { strokes } = penDrawing(entry)
    const stamp = stampDrawing(structuredClone(entry)).strokes
    assert.equal(strokes.length, marks.join('').match(/[MO]/gu).length, id)
    assert.equal(stamp.length, strokes.length, id)
    let end = 0
    for (const [i, { at, span, len, size, color, fill, line, d, ribbon }] of strokes.entries()) {
      assert.ok(at >= end && span > 0 && len > 0 && (size && color || fill), id)
      assert.equal(stamp[i].d, d, id)
      assert.equal(stamp[i].ribbon, ribbon, id)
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
