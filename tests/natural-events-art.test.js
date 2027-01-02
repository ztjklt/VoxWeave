import assert from 'node:assert/strict'
import { test } from 'node:test'
import { penDrawing, stampDrawing } from '../src/pen/drawing.js'
import events from '../src/pen/library/naturalEvents.js'

test('十二幅自然小景各有独立的名称、口语词和笔稿', () => {
  assert.equal(events.length, 12)
  const seen = new Set()
  for (const entry of events) {
    assert.equal(entry.length, 4)
    const [id, title, tags, marks] = entry
    assert.match(id, /^[a-z][a-zA-Z]{1,25}$/u)
    assert.match(tags, /^\p{Script=Han}{2,10}( \p{Script=Han}{2,10})*$/u)
    for (const key of [id, title, ...tags.split(' '), marks.join('\n')]) {
      assert.ok(key && !seen.has(key), id)
      seen.add(key)
    }
    for (const mark of marks) assert.match(mark, /^(?:[bpshtrow][wajycpmnksl]?|_[wajycpmnksl]) [MO]/u, id)
  }
})

test('自然小景每笔按序落在纸内，着色闭合，印章与逐笔线条一致', () => {
  for (const entry of events) {
    const [id, , , marks] = entry
    const stamp = stampDrawing(structuredClone(entry)).strokes
    const { strokes } = penDrawing(entry)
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
        assert.ok(Math.min(x, 240 - x) > Math.abs(u) + size, id)
        assert.ok(Math.min(y, 210 - y) > Math.abs(v) + size, id)
      }
      end = at + span
    }
    assert.ok(end > .9 && end <= 1, id)
  }
})
