import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { drawDelivery } from '../src/motion/deliveryPicture.js'

function frame(time, still = false, level = 0) {
  const g = createCanvas(490, 410).getContext('2d')
  g.translate(5, 5)
  g.setLineDash([2, 4])
  const transform = g.getTransform()
  drawDelivery(g, { time, still, level })
  assert.deepEqual(g.getTransform(), transform)
  assert.deepEqual(g.getLineDash(), [2, 4])
  for (const bounds of [
    [0, 0, 490, 5],
    [0, 405, 490, 5],
    [0, 0, 5, 410],
    [485, 0, 5, 410],
    [5, 5, 50, 40],
  ]) {
    assert.ok(!g.getImageData(...bounds).data.some(Boolean))
  }
  return g
}
test('骑手蹬车、车轮转动、地景后移，保温箱稳定', () => {
  const a = frame(0),
    b = frame(0.375)
  function delta(x, y, w, h) {
    const before = a.getImageData(x, y, w, h).data,
      after = b.getImageData(x, y, w, h).data
    let changed = 0
    for (let i = 0; i < before.length; i += 4) if (Math.abs(before[i] - after[i]) > 35) changed++
    return changed
  }
  assert.ok(delta(202, 213, 90, 91) > 1700)
  assert.ok(delta(315, 237, 104, 104) > 750)
  assert.ok(delta(340, 146, 67, 72) > 200)
  assert.equal(delta(70, 123, 101, 19), 0)
})
test('骑手支持连续循环、静画与声音驱动围巾', () => {
  const pixels = (...opts) => frame(...opts).getImageData(5, 5, 480, 400).data
  assert.deepEqual(pixels(0.125), pixels(6000.125))
  assert.deepEqual(pixels(1, true, 1), pixels(2, true))
  assert.notDeepEqual(pixels(0.125, false, 1), pixels(0.125, false, 0))
})
