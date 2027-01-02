import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { searchesBill } from '../src/motion/billSearch.js'
import { paintPerformance } from '../src/motion/painting.js'
import { directSpeech } from '../src/motion/director.js'
import { drawReceipt } from '../src/motion/receipt.js'

const first = text => directSpeech([{ text, id: 'first', excerpt: text }])[0]

test('把听见的动作和票据名称分开，找不到也不能暗示已经核对成功', () => {
  for (const [text, label, verb] of [
    ['请你帮我核对账单。', '账单', '核对'],
    ['让AI帮我核对收据。', '收据', '核对'],
    ['现在查找昨天的购物小票。', '购物小票', '查找'],
    ['我带来的发票找不到。', '发票', '找不到'],
    ['最近在核对对账单。', '对账单', '核对'],
    ['请逐笔核查这张电子账单。', '电子账单', '逐笔'],
  ]) {
    const shot = first(text)
    assert.equal(shot?.accent, verb, text)
    assert.equal(shot.label, label)
    assert.equal(searchesBill(shot), true)
  }
  for (const text of ['上月的对账单。', '给我一张收据。', '我整理一下电子账单。', '核对账单上的10元。']) {
    const shot = first(text)
    assert.ok(shot)
    assert.equal(searchesBill(shot), false)
  }
  for (const text of ['这张收据请不要核对。', '明天要不要核对账单？']) {
    assert.equal(first(text), undefined)
  }
})

test('无金额时才画核对动作，明细、零元、改口和回看不主动加戏', () => {
  const shot = first('我来核对收据。')
  for (const patch of [{ main: 0 }, { main: '0' }, { main: '8.25' }, { items: [{ value: '9' }] },
    { picture: 'ledger' }, { kind: 'idea' }, { action: 'revise' }, { action: 'return' }, { action: 'expand' }])
    assert.equal(searchesBill({ ...shot, ...patch }), false)
})

function paper(state) {
  const c = createCanvas(304, 384), g = c.getContext('2d')
  g.translate(152, 192)
  drawReceipt(g, { lightweight: true, label:'收据', ...state })
  return c.toBuffer('image/png')
}

test('静帧能画完整核对动作，价款与明细出现时不会在票面背后残留', () => {
  for (const value of ['0', 0, '11.32']) {
    assert.ok(paper({ main: value, search: true }).equals(paper({ main: value })))
  }
  const rows = [{ value: '9', unit: '元', reveal: 1 }]
  assert.ok(paper({ rows, search: true }).equals(paper({ rows })))
  assert.equal(paper({ search: true }).equals(paper({})), false)
  const shot = first('我来核对收据。')
  const still = (landscape, age, accent) => {
    const c = createCanvas(800, 424)
    paintPerformance(c.getContext('2d'), { ...shot, accent }, { landscape, age, time: 5, still: age >= 5 })
    return c.toBuffer('image/png')
  }
  for (const landscape of [false, true]) {
    const image = still(landscape, 5, shot.accent)
    assert.equal(image.equals(still(landscape, 5, '收据')), false)
    assert.ok(image.equals(still(landscape, 7, shot.accent)))
  }
})
