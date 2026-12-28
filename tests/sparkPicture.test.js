import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { drawSparkPicture } from '../src/motion/sparkPicture.js'

function frame(time, options = {}) {
  const g = createCanvas(480, 400).getContext('2d')
  drawSparkPicture(g, { time, ...options })
  return g.getImageData(0, 0, 480, 400).data
}
function difference(a, b, x, y, w, h) {
  let count = 0
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) {
      const k = 4 * (j * 480 + i)
      if (Math.abs(a[k] - b[k]) + Math.abs(a[k + 3] - b[k + 3]) > 36) count++
    }
  return count
}
test('灯泡内的枝叶生长，灯外的光芒在无声时仍能起伏', () => {
  const early = frame(0.08),
    full = frame(3.5),
    later = frame(5.5)
  assert.ok(difference(early, full, 135, 80, 210, 140) > 5000)
  assert.ok(difference(full, later, 136, 64, 200, 140) > 1100)
  assert.ok(difference(early, full, 24, 24, 86, 180) > 300)
})
test('灵感场景可单独渲染静帧，支持倒退与八秒循环', () => {
  assert.equal(difference(frame(-1.25), frame(8006.75), 0, 0, 480, 400), 0)
  assert.equal(
    difference(frame(2, { still: true }), frame(5, { still: true, level: 0.9 }), 0, 0, 480, 400),
    0,
  )
})
