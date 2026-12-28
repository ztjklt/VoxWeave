import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { pondVerse } from '../src/motion/pond.js'

function frame(t, mirror, age = 1) {
  const g = createCanvas(816, 440).getContext('2d')
  g.translate(8, 8)
  const transform = g.getTransform()
  g.globalAlpha = 0.75
  const opacity = g.globalAlpha
  g.setLineDash([2, 3])
  pondVerse(g, t, age, 1, mirror)
  assert.equal(g.globalAlpha, opacity)
  assert.deepEqual(g.getTransform(), transform)
  assert.deepEqual(g.getLineDash(), [2, 3])
  for (const rect of [
    [0, 0, 816, 8],
    [0, 432, 816, 8],
    [0, 0, 8, 440],
    [808, 0, 8, 440],
    [97, 108, 623, 176],
  ]) {
    assert.ok(!g.getImageData(...rect).data.some(Boolean))
  }
  return g.getImageData(248, 288, 320, 112).data
}
test('鱼塘和蜻蜓在两个方向都不侵入正文，不改变画布状态', () => {
  for (let i = 0; i < 24; i++) {
    const pixels = frame((i * 13) / 24, Boolean(i % 2))
    assert.ok(pixels.some(Boolean))
  }
})
test('锦鲤随时间游动，首次出现时透明，重复绘制同一时刻稳定', () => {
  assert.ok(!frame(2, true, 0).some(Boolean))
  const first = frame(1, false)
  assert.deepEqual(first, frame(1, false))
  const next = frame(1.6, false)
  let changed = 0
  for (let i = 0; i < next.length; i += 4) if (Math.abs(next[i] - first[i]) > 50) changed++
  assert.ok(changed > 1500)
})
