import assert from 'node:assert/strict'
import test from 'node:test'
import { printedLayout, confirmedHeading } from '../src/printStrokes.js'

function boxes({ scale = 1, scores = [18, 43], x = 24, pageWidth = 400, second = false, offset = 24 } = {}) {
  const mark = (level, left, top, width, height, value = -1, text = '') =>
    [level, 1, 0, 0, 0, 0, left*scale, top*scale, width*scale, height*scale, value, text].join('\t')
  const tsv = [mark(1, 0, 0, pageWidth, 180), mark(4, x, 52, 48, 10)]
  for (const [i, score] of scores.entries()) tsv.push(mark(5, x + offset*i, 52, 24, 10, score, '排版'))
  if (second) tsv.push(mark(4, 258, 100, 40, 10), mark(5, 258, 100, 40, 10, 39, '脚注'))
  return printedLayout(tsv.join('\n'))
}
const best = (extra, text = '河道示意', confidence = 95) =>
  ({ text, confidence, enlarged: boxes({ scale: 1.5, scores: [96, 94], ...extra }) })

test('keep only the original line box when independent words confirm the same single enlarged heading', () => {
  const raw = boxes()
  assert.equal(confirmedHeading(raw, '河首示意', best()), true)
  assert.deepEqual(raw.retryLines, [])
  assert.deepEqual(raw.lines, [[24, 52, 71, 61]])
  assert.ok(!JSON.stringify(raw).includes('排版'))
})

test('a single word, weak second reading, different location, changed bounds or another line must not restore a mask', () => {
  const raw = boxes()
  for (const next of [
    best({ x: 26 }), best({ scale: 1 }), best({ pageWidth: 300 }), best({ scores: [97] }),
    best({ scores: [96, 56] }), best({ second: true }), best({ offset: 5 }),
    best({}, '路线示意'), best({}, '河道示图'), best({}, '河道示意', 89), { confidence: 99 },
  ]) assert.equal(confirmedHeading(raw, '河首示意', next), false)
  for (const first of [boxes({ second: true }), boxes({ scores: [20] }), boxes({ scores: [95, 98] })])
    assert.equal(confirmedHeading(first, '河首示意', best()), false)
})
