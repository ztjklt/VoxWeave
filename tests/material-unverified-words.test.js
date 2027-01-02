import test from 'node:test'
import assert from 'node:assert/strict'
import { printedLayout, printedLines, possiblePrint } from '../src/printStrokes.js'

const box = (level, x, y, w, h, score, text = '') =>
  [level, 1, 1, 1, 1, 1, x, y, w, h, score, text].join('\t')
const heading = [box(4, 5, 3, 92, 19, -1), box(5, 5, 3, 92, 19, 91, '组件编号')]
const label = (score, text) => [box(4, 14, 42, 75, 17, -1), box(5, 14, 42, 75, 17, score, text)]
const rule = [box(4, 6, 35, 142, 2, -1), box(5, 6, 35, 142, 2, 98, ' ')]

test('a good page score cannot verify a weak line, but the read heading stays covered', () => {
  const tsv = [...heading, ...rule, ...label(39, '疑似字样')].join('\n')
  const result = printedLayout(tsv)
  assert.deepEqual(result.lines, printedLines(tsv))
  assert.deepEqual(result.retryLines, [[5, 3, 96, 21]])
  assert.ok(!JSON.stringify(result).includes('字样'))

  const width = 165, height = 85
  const gray = new Uint8Array(width * height).fill(240)
  assert.equal(possiblePrint(gray, width, height, result.retryLines), false)
  for (let y = 0; y < 11; y++) {
    for (let x = 0; x < 60; x++) {
      const k = x % 12
      if (k < 2 || k < 9 && (y === 1 || y === 6 || y === k + 2) || k === 7 && y < 8)
        gray[(y + 45) * width + x + 19] = 174
    }
  }
  assert.equal(possiblePrint(gray, width, height, result.lines), false)
  assert.equal(possiblePrint(gray, width, height, result.retryLines), true)
})

test('all-weak text can reopen the pixel check, not punctuation, blank rules or a reliable word', () => {
  for (const [score, text] of [[0, '轮廓'], [55, 'AB'], ['NaN', '19']]) {
    const tsv = [...rule, ...label(score, text)].join('\n')
    assert.deepEqual(printedLayout(tsv).retryLines, [])
  }
  for (const [score, text] of [[92, '轮廓'], [80, 'AB'], [4, '—'], [3, '']]) {
    const tsv = [...rule, ...label(score, text)].join('\n')
    assert.equal(printedLayout(tsv).retryLines, undefined)
  }
})
