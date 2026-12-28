import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { drawSquat } from '../src/motion/exercisePicture.js'

function frame(time, still = false, level = 1) {
  const g = createCanvas(496, 416).getContext('2d')
  g.translate(8, 8)
  g.setLineDash([2, 3])
  const transform = g.getTransform()
  drawSquat(g, { time, still, level })
  assert.deepEqual(g.getTransform(), transform)
  assert.deepEqual(g.getLineDash(), [2, 3])
  for (const rect of [
    [0, 0, 496, 8],
    [0, 408, 496, 8],
    [0, 0, 8, 416],
    [488, 0, 8, 416],
  ])
    assert.ok(!g.getImageData(...rect).data.some(Boolean))
  return g
}
test('徒手深蹲上下移动时双脚不滑动', () => {
  const shoes = (g) => g.getImageData(196, 347, 100, 20).data
  const first = shoes(frame(0))
  assert.ok(first.some(Boolean))
  for (let j = 1; j <= 42; j++) assert.deepEqual(shoes(frame(j / 12)), first)
})
test('蹲下时头部降低、手臂向前，静帧与循环重绘可复现', () => {
  const posture = (g) => g.getImageData(8, 8, 480, 320).data
  const stand = frame(0),
    squat = frame(1.6)
  const solid = (g, x, y) => g.getImageData(x + 8, y + 8, 1, 1).data[3] > 240
  assert.ok(solid(stand, 209, 61) && !solid(squat, 209, 61))
  assert.ok(!solid(stand, 310, 222) && solid(squat, 310, 222))
  assert.deepEqual(posture(frame(0, true, 0)), posture(frame(2, true, 1)))
  assert.deepEqual(posture(frame(0, true, 0)), posture(frame(1.6, false, 0)))
  assert.deepEqual(posture(frame(3500)), posture(stand))
})
