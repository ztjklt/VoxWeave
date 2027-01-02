import test from 'node:test'
import assert from 'node:assert/strict'
import { receiptFace, receiptRowY } from '../src/motion/receipt.js'
import { partRows, receiptDisclosure } from '../src/motion/partScore.js'
import { drawSubjectBoard } from '../src/motion/subjectBoard.js'

const base = Object.freeze({
  kind: 'receipt', action: 'introduce', label: '收据', main: '52.70', unit: '元', items: [],
  phrase: '收据上有一笔52.70元的装订费。', owner: 'a', id: 'b',
})

function picture(shot, options = {}) {
  const words = [], links = [], lens = [], states = []
  const g = new Proxy({
    globalAlpha: 1,
    save() { states.push(this.globalAlpha) },
    restore() { this.globalAlpha = states.pop() },
    measureText: value => ({ width: String(value).length * 28, actualBoundingBoxAscent: 66 }),
    fillText(text) { words.push(text) },
    createLinearGradient() { return { addColorStop() {} } },
  }, { get: (obj, key) => obj[key] ?? (() => {}) })
  drawSubjectBoard(g, shot, { still: true, lightweight: true, ...options }, {
    colors: { ink: '#113932', teal: '#24594d', accent: '#ae4b32', muted: '#506450' },
    link: (_, ...args) => links.push(args.slice(0, 4)),
    magnifier: (_, x, y, p) => lens.push([x, y, p]),
  })
  assert.equal(states.length, 0)
  return { words, links, lens }
}

test('单张只印一份实际金额与单位，零、小数和当次口述附注保留', () => {
  const { words } = picture(base)
  assert.equal(words.join(''), '收据52.70元装订费')
  assert.equal(picture({ ...base, main: 0, phrase: '' }).words.join(''), '收据0元')
  assert.equal(receiptFace({ ...base, phrase: '收据，项目是场地清洁，合计52.70元。' }).note, '场地清洁')
  assert.equal(receiptFace({ ...base, phrase: '收据上写着五十二点七元的材料包', accent: '五十二点七元' }).note, '材料包')
  assert.equal(receiptFace({ ...base, main: '' }), null)
})

test('没有实质项目、同句多价、金额不符、改口和撤回均不补旧注', () => {
  for (const phrase of ['收据有52.70元的交易', '收据，52.70元的装订费和21元的邮费',
    '收据有152.70元的材料费', '不是52.70元的运费', '收据有52.70元的装订费，撤回', '']) {
    assert.equal(receiptFace({ ...base, phrase, source: base.phrase, preview: base.phrase }).note, '')
  }
  const shot = { ...base, action: 'revise', priorMain: '11', source: '旧句', phrase: '从11元改成52.70元' }
  assert.equal(picture(shot, { still: false, age: 0 }).words.join(''), '收据更正52.70元')
  assert.equal(picture({ ...shot, main: '' }).words.join('').includes('11'), false)
})

test('同价多笔仍保留不同索引和页内锚点，指定行核对不挪位', () => {
  const shot = { ...base, action: 'inspect', inspectIndex: 1, expected: 5,
    items: Array.from({ length: 5 }, () => ({ value: '9', unit: '元' })) }
  assert.equal(receiptFace(shot), null)
  assert.equal(receiptDisclosure(shot).warning, true)
  const rows = partRows(shot)
  const { links, words, lens } = picture(shot, { still: false, age: 0.9 })
  assert.equal(new Set(rows.map(r => r.id)).size, 3)
  assert.deepEqual(links, rows.map((r, i) => [314, 209 + receiptRowY(i, 3), 388, r.y]))
  assert.ok(words.includes('明细待核对'))
  assert.equal(lens[0][1], 257)
  assert.ok(lens[0][2] > 0.95)
  assert.equal(partRows({ ...shot, selected: 4 }).at(-1).index, 4)
})
