import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPenCatalog } from '../src/pen/catalog.js'
import { drawPen, penDrawing, stampDrawing } from '../src/pen/drawing.js'
import ideas from '../src/pen/library/ideas.js'
import metaphor from '../src/pen/library/metaphor.js'
import crossroads from '../src/pen/library/crossroads.js'
import inPractice from '../src/pen/library/inPractice.js'
import workflows from '../src/pen/library/workflows.js'
import thoughtTools from '../src/pen/library/thoughtTools.js'

const prior = [...ideas, ...metaphor, ...crossroads, ...inPractice, ...workflows]
const catalog = createPenCatalog([['思考与选择', [...prior, ...thoughtTools]]])

test('新场景只认完整中文短语，不借标题、图中道具或原有短词触发', () => {
  assert.ok(thoughtTools.length >= 10 && thoughtTools.length <= 13)
  // Compare the geometry alone. Changing a pen or a wash does not make a new scene.
  const geometry = marks => marks.map(mark => mark.slice(mark.indexOf(' ') + 1)).join(' ')
  const keys = new Set(prior.flatMap(([id, title, tags, marks]) =>
    [id, title, ...tags.split(' '), geometry(marks)]))
  for (const entry of thoughtTools) {
    const [id, title, tags, marks] = entry
    const phrases = tags.split(' ')
    assert.match(id, /^[a-z][a-zA-Z]{1,25}$/u)
    for (const key of [id, title, ...phrases, geometry(marks)]) {
      assert.ok(key && !keys.has(key), id)
      keys.add(key)
    }
    assert.equal(catalog.search(title)[0]?.entry, entry)
    assert.deepEqual(catalog.spokenFor(id), phrases)
    for (const phrase of phrases) {
      assert.match(phrase, /^[\p{Script=Han}]{4,10}$/u)
      assert.equal(catalog.search(phrase)[0]?.entry, entry, phrase)
      assert.ok(catalog.permits(id, '这里说的是' + phrase + '。', phrase), phrase)
      assert.equal(catalog.permits(id, '字段名为' + phrase + '。', phrase), false, phrase)
    }
  }
})

test('提假设与验假设、一般复盘与复盘决策各有归属，短词不能截走完整关系', () => {
  for (const [phrase, owner] of [
    ['提出假设', 'hypothesis'], ['验证假设', 'testPrediction'],
    ['反复试错', 'tryAgain'], ['小步试错', 'adjustedToss'],
    ['方案取舍', 'pickOne'], ['在方案之间取舍', 'pruneChoice'],
    ['复盘', 'retraceWork'], ['复盘决策', 'reviewMove'],
    ['证据链', 'questionEvidence'], ['证据链不完整', 'missingEvidence'],
  ]) {
    assert.ok(catalog.spokenFor(owner).includes(phrase), phrase)
    assert.ok(catalog.permits(owner, phrase, phrase))
  }
  assert.equal(catalog.permits('questionEvidence', '证据链不完整', '证据链'), false)
  assert.equal(catalog.permits('retraceWork', '复盘决策', '复盘'), false)
  const cues = thoughtTools.flatMap(([id]) => catalog.spokenFor(id))
  for (const text of ['我们再看一下这个方案。', '如果条件允许，那么就可以了。', '苹果、灯泡、滑轮、木桶和棋盘。'])
    assert.ok(!cues.some(phrase => text.includes(phrase)), text)
})

test('每次提笔都能重绘，色块闭合，笔锋在画幅内，印章与现场路径一致', () => {
  for (const entry of thoughtTools) {
    const [id,,,marks] = entry
    for (const mark of marks) assert.match(mark, /^[bpshtrow_][wajycpmnksl]? [MO]/u, id)
    const stamp = stampDrawing(structuredClone(entry)).strokes
    const { strokes } = penDrawing(entry)
    assert.equal(strokes.length, marks.join('').match(/[MO]/gu).length, id)
    assert.equal(stamp.length, strokes.length, id)
    let end = 0
    for (const [i, stroke] of strokes.entries()) {
      const { at, span, len, d, line, ribbon, size, fill, color } = stroke
      assert.ok(at >= end && span > 0 && len > 0 && (fill || size && color), id)
      assert.equal(stamp[i].d, d, id)
      assert.equal(stamp[i].ribbon, ribbon, id)
      assert.doesNotMatch(d + ribbon, /NaN|Infinity|undefined/u, id)
      for (const { x, y, u, v } of line) {
        assert.ok(Math.min(x, 240 - x) > Math.abs(u) + size, id)
        assert.ok(Math.min(y, 210 - y) > Math.abs(v) + size, id)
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

test('回放按原稿次序逐笔出现，收笔前不抢画最后一笔', () => {
  for (const entry of thoughtTools) {
    const { id, strokes } = penDrawing(entry)
    const expected = strokes.filter(s => s.size).map(({line}) => [line[0].x, line[0].y])
    const last = strokes.at(-1)
    assert.ok(last.size, id)
    for (const stage of [0, .25, .5, .75, last.at, 1]) {
      let start
      const drawn = []
      drawPen({
        save() {}, restore() {}, beginPath() {}, closePath() {}, fill() {}, arc() {},
        moveTo(x, y) { start = [x, y] },
        lineTo(x, y) { assert.ok(Number.isFinite(x) && Number.isFinite(y), id) },
        stroke() { drawn.push(start) },
      }, entry, stage)
      const count = strokes.filter(s => s.size && s.at < stage).length
      assert.deepEqual(drawn, expected.slice(0, count), id)
    }
  }
})

// Inspect the last wash at a point using the sampled outlines, without a canvas.
// A hole in the drawing must also clear the nib, including its pressure ribbon.
function washAt(id, x, y) {
  const entry = thoughtTools.find(([key]) => key === id)
  const { strokes } = penDrawing(entry)
  for (const { fill, size, line } of strokes.toReversed()) {
    let inside = false
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i]
      if (size) {
        const dx = b.x - a.x, dy = b.y - a.y
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)))
        const radius = Math.max(size / 2, Math.hypot(a.u, a.v), Math.hypot(b.u, b.v))
        if (Math.hypot(x - a.x - t * dx, y - a.y - t * dy) <= radius) return 'ink'
      }
      if ((a.y > y) !== (b.y > y) && x < a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y))
        inside = !inside
    }
    if (fill && inside) return fill
  }
}

test('未落下的圈、未合拢的闸刀和残瓷保留空隙，表层样本没有带出底层颜色', () => {
  const sample = (id, points) => points.map(([x, y]) => washAt(id, x, y))
  // A four-unit clear strip still separates the ring and peg at quarter size.
  for (const x of [166, 170, 174])
    for (const y of [59, 61, 63]) assert.equal(washAt('adjustedToss', x, y), undefined, [x, y].join(','))
  assert.deepEqual(sample('adjustedToss', [[167, 48], [174, 79]]), ['#e9af4e', '#478878'])
  assert.deepEqual(sample('openContact', [[175, 71], [185, 90], [198, 126]]),
    ['#d76843', undefined, '#8daebb'])
  assert.deepEqual(sample('missingEvidence', [[112, 46], [122, 102], [128, 148]]),
    ['#478878', undefined, '#fff8df'])
  assert.deepEqual(sample('surfaceSample', [[64, 36], [97, 35], [119, 101], [130, 131], [112, 161]]),
    ['#d76843', '#d76843', '#d76843', '#b4d4bb', '#478878'])
})
