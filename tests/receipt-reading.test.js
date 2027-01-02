import assert from 'node:assert/strict'
import test from 'node:test'
import { drawReceipt } from '../src/motion/receipt.js'

// Capture the pen independently of the fonts and paper texture.
function paper(state = {}) {
  const lines = [], words = [], stack = []
  const g = new Proxy({
    globalAlpha: 1,
    save() { stack.push(this.globalAlpha) },
    restore() { this.globalAlpha = stack.pop() },
    lineTo(x, y) { lines.push([x, y]) },
    fillText(word) { words.push(word) },
    measureText() { return { width: 25, actualBoundingBoxAscent: 54 } },
    createLinearGradient() { return { addColorStop() {} } },
  }, { get: (obj, key) => obj[key] ?? (() => {}) })
  drawReceipt(g, { label: '收据', lightweight: true, ...state })
  assert.equal(stack.length, 0)
  return { lines, words }
}

test('空票只写原题，图形跟随卷纸落笔，完成后不随时间变化', () => {
  const added = open => paper({ open }).lines.length - paper({ open, label: ' ' }).lines.length
  assert.equal(added(.3), 0)
  assert.ok(added(.6) > 0 && added(.6) < added(1))
  assert.deepEqual(paper().words, ['收据'])
  assert.deepEqual(paper({ main: 0 }).words, ['收据', '0', '元'])
  assert.deepEqual(paper({ main: '', time: 1 }), paper({ main: null, time: 30, level: 1 }))
})

test('临时开场、尚未显现的金额或明细、汇总与检索各自保留原画面', () => {
  for (const open of [.63, .81, 1]) {
    const blank = paper({ open, label: ' ' }).lines
    const search = paper({ open, search: true }).lines
    assert.notDeepEqual(search, blank)
    assert.notDeepEqual(search, paper({ open }).lines)
    for (const state of [{ main: 0, mainIn: 0 }, { main: '0' }, { main: '3.50', mainIn: 0 },
      { rows: [{ value: '4', reveal: 0 }] }, { summary: { title: '明细', count: '一笔' } }])
      assert.deepEqual(paper({ open, ...state }).lines, blank)
    assert.deepEqual(paper({ open, label: ' ', search: true }).lines, search)
  }
})
