import test from 'node:test'
import assert from 'node:assert/strict'
import { posterPeek, returnsToPoster } from '../src/posterReading.js'
import { posterDirection } from '../src/posterRegion.js'

test('自动定位的全图往返恢复跟随，书签、移动过的镜头和换图不沿用', () => {
  const node = { id: 'a', image: {}, posterFocus: 'west' }
  const whole = { focusId: 'a', posterWhole: true, posterFit: true }
  const peek = posterPeek(true, node, whole)
  assert.equal(returnsToPoster(peek, node, whole), true)
  for (const altered of [{ id: 'b' }, { image: {} }, { posterFocus: 'south' }])
    assert.equal(returnsToPoster(peek, { ...node, ...altered }, whole), false)
  for (const view of [null, { ...whole }, { ...whole, posterRegion: [0, 0, .3, .4] }])
    assert.equal(returnsToPoster(peek, node, view), false)
  assert.equal(posterPeek(false, node, whole), null)
  for (const altered of [{ posterPart: 1 }, { posterRegion: [.1, 0, .7, .8] }, { posterWhole: false }, { focusId: 'x' }])
    assert.equal(posterPeek(true, node, { ...whole, ...altered }), null)
})

test('支持一个位置时不能忽略同时提出的其他目标，不明确时保留获准原图', () => {
  for (const line of ['请看图的右上角与中间区域', '请分别看下半部和另一边', '看看中央还有第三栏',
    '请框选左上角和顶部', '请放大第二列、右侧', '看左栏以及其余位置', '同时展示第一列和注释栏',
    '请看这张图的左半部与中 间部分', '请看上半部，再看底端的数据。'])
    assert.equal(posterDirection(line), undefined, line)
  for (const [line, code] of [['请看左侧这一栏', 'left'], ['请放大中间一列', 'middle'],
    ['请展示左上角的图例', 'nw'], ['请留意右半部的折线和读数', 'east']])
    assert.equal(posterDirection(line), code, line)
})
