import assert from 'node:assert/strict'
import test from 'node:test'
import { possiblePrint, printedLines } from '../src/printStrokes.js'

test('only bounded line geometry survives the local OCR layout read', () => {
  const input = [
    '1\t1\t0\t0\t0\t0\t0\t0\t172\t90\t-1\t',
    '4\t1\t1\t1\t1\t0\t21\t11\t84\t24\t-1\t',
    '5\t1\t1\t1\t1\t1\t21\t11\t84\t24\t96\ttest label',
    '4\t1\t1\t1\t2\t0\t1741\t0\t88\t91\t-1\t',
    '4\t1\t1\t1\t2\t0\t-1\t0\t10\t10\t-1\t',
    '4\t1',
  ].join('\n')
  assert.deepEqual(printedLines(input), [[21, 11, 104, 34]])
})

test('a covered heading cannot explain a separate, unread row of marks', () => {
  const width = 172, height = 90
  const image = new Uint8Array(width * height).fill(244)
  function row(start) {
    for (let y = 0; y < 11; y++) {
      for (let x = 35; x < 95; x++) {
        const u = (x - 35) % 12
        if (u < 2 || (u < 9 && (y === 1 || y === 6 || y === u + 2)) || (u === 7 && y < 8))
          image[(start + y) * width + x] = 214
      }
    }
  }
  const first = [21, 11, 104, 34], last = [27, 62, 110, 80]
  row(15)
  assert.equal(possiblePrint(image, width, height, [first]), false)
  row(65)
  assert.equal(possiblePrint(image, width, height, [first]), true)
  assert.equal(possiblePrint(image, width, height, [first, last]), false)
})

test('a single OCR line may span two real titles with an unresolved short word between them', () => {
  const box = (level, id, x, y, width, height, score) =>
    [level, 1, 1, 1, 1, id, x, y, width, height, score, ''].join('\t')
  const heading = box(4, 0, 10, 10, 218, 24, -1)
  const first = box(5, 1, 10, 11, 74, 21, 93)
  const last = box(5, 3, 154, 12, 74, 20, 96)
  const word = confidence => box(5, 2, 97, 22, 44, 11, confidence)
  for (const extra of [word(37), '', word('NaN')]) {
    assert.deepEqual(printedLines([heading, first, extra, last].join('\n')),
      [[10, 10, 83, 33], [154, 10, 227, 33]])
  }
  // A recovered short label is covered as well. Do not reject the entire
  // page blindly on the basis of either its size or its OCR score.
  const complete = printedLines([heading, first, word(95), last].join('\n'))
  assert.ok(complete.some(([x, y, r, b]) => x <= 97 && y <= 22 && r >= 140 && b >= 32))
})
