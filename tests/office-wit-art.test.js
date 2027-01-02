import { test } from 'node:test'
import assert from 'node:assert/strict'
import { drawPen, penDrawing, stampDrawing } from '../src/pen/drawing.js'
import { createPenCatalog } from '../src/pen/catalog.js'
import { blankDrawing, personalAside } from '../src/pen/intent.js'
import officeWit from '../src/pen/library/officeWit.js'
import quips from '../src/pen/library/quips.js'
import riffs from '../src/pen/library/riffs.js'
import littleOops from '../src/pen/library/littleOops.js'
import littleBreak from '../src/pen/library/littleBreak.js'
import happen from '../src/pen/library/happen.js'
import doodles from '../src/pen/library/doodles.js'
import feelings from '../src/pen/library/feelings.js'
import spark from '../src/pen/library/spark.js'

const prior = [...quips, ...riffs, ...littleOops, ...littleBreak, ...happen, ...doodles, ...feelings, ...spark]
const catalog = createPenCatalog([['会心一笑', [...prior, ...officeWit]]])

test('新梗独占自己的名称、完整短语和笔稿，不用单个道具抢场', () => {
  const used = new Set(prior.flatMap(([id, title, tags, marks]) => [id, title, ...tags.split(' '), marks.join('\n')]))
  assert.ok(officeWit.length >= 8 && officeWit.length <= 12)
  for (const row of officeWit) {
    const [id, title, tags, marks] = row
    const phrases = tags.split(' ')
    assert.match(id, /^[a-z][a-zA-Z]{1,25}$/u)
    for (const value of [id, title, ...phrases, marks.join('\n')]) {
      assert.ok(value && !used.has(value), id)
      used.add(value)
    }
    assert.deepEqual(catalog.spokenFor(id), phrases)
    assert.equal(catalog.search(title)[0].entry, row)
    for (const phrase of phrases) {
      assert.match(phrase, /^我[\p{Script=Han}]+$/u)
      assert.equal(catalog.search(phrase)[0].entry, row)
      assert.ok(catalog.permits(id, '哈哈，'+phrase+'。', phrase), phrase)
    }
  }
})

test('现有语气判断允许明确自嘲，保留转述、严肃语境和原图限制', () => {
  for (const [id, , tags] of officeWit) {
    const phrases = tags.split(' ')
    assert.ok(phrases.some(p => personalAside(p, p) && !blankDrawing({text:p})), id)
    for (const phrase of phrases) {
      const label = '哈哈，'+phrase+'。'
      assert.ok(personalAside(label, label) && !blankDrawing({text:label}), label)
      assert.equal(personalAside(label, '同事说“'+label+'”'), false)
      assert.equal(personalAside(label, label+'这里是紧急求助。'), false)
      assert.ok(blankDrawing({text:label, detail:'请保留原图。'+label}))
      assert.ok(blankDrawing({text:label, detail:label+'别画。'}))
    }
  }
})

test('每一次提笔都能按顺序落在画幅内，独立生成的印章与现场轮廓一致', () => {
  for (const row of officeWit) {
    const [id, , , marks] = row
    for (const mark of marks) assert.match(mark, /^[bpshtrow_][wajycpmnksl]? [MO]/u, id)
    const stamp = stampDrawing(structuredClone(row)).strokes
    const { strokes } = penDrawing(row)
    assert.equal(strokes.length, marks.join('').match(/[MO]/gu).length, id)
    assert.equal(stamp.length, strokes.length)
    let end = 0
    for (const [i, stroke] of strokes.entries()) {
      const { line, at, span, len, d, ribbon, size, fill } = stroke
      assert.ok(at >= end && span > 0 && len > 0 && (size || fill), id)
      assert.equal(stamp[i].d, d, id)
      assert.equal(stamp[i].ribbon, ribbon, id)
      assert.doesNotMatch(d + ribbon, /NaN|Infinity|undefined/u, id)
      for (const { x, y, u, v } of line) {
        assert.ok(Math.min(x, 240-x) > Math.abs(u) + size, id)
        assert.ok(Math.min(y, 210-y) > Math.abs(v) + size, id)
      }
      if (fill) {
        assert.equal(line[0].x, line.at(-1).x, id)
        assert.equal(line[0].y, line.at(-1).y, id)
      }
      end = at + span
    }
    assert.ok(end > .9 && end <= 1, id)
  }
})

// Observe actual pen starts. Ribbon fills and wash layers are separate canvas operations.
function starts(row, stage) {
  const points = []
  let start
  drawPen({
    save() {}, restore() {}, beginPath() {}, closePath() {}, lineTo() {}, arc() {}, fill() {},
    moveTo(x, y) { start = [x, y] },
    stroke() { points.push(start) },
  }, row, stage)
  return points
}

test('收尾的回应单独落笔，回放到它之前不会提前出现', () => {
  for (const row of officeWit) {
    const { id, strokes } = penDrawing(row)
    const final = strokes.at(-1)
    assert.ok(final.size && final.color, id)
    const points = strokes.filter(s => s.size).map(({line}) => [line[0].x, line[0].y])
    assert.deepEqual(starts(row, 0), [], id)
    assert.deepEqual(starts(row, final.at), points.slice(0, -1), id)
    assert.deepEqual(starts(row, 1), points, id)
  }
})
