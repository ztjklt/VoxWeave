import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { drawWorkshopPicture } from '../src/motion/workshopPicture.js'

function frame(time, options = {}) {
  const g = createCanvas(480, 400).getContext('2d')
  drawWorkshopPicture(g, { time, ...options })
  return g.getImageData(0, 0, 480, 400).data
}
function changed(a, b, x, y, w, h) {
  let count = 0
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) {
      const offset = 4 * (j * 480 + i)
      if (Math.abs(a[offset + 3] - b[offset + 3]) + Math.abs(a[offset] - b[offset]) > 38) count++
    }
  return count
}
test('小助手的收信、送料、折纸和飞行在无声时均有独立动作', () => {
  const start = frame(0),
    flight = frame(1.56),
    take = frame(2.38),
    insert = frame(2.87),
    print = frame(4.28)
  assert.ok(changed(start, flight, 264, 40, 100, 125) > 4500)
  assert.ok(changed(start, flight, 370, 10, 97, 87) > 1000)
  assert.ok(changed(start, take, 84, 233, 145, 97) > 3000)
  assert.ok(changed(take, insert, 248, 200, 103, 50) > 1500)
  assert.ok(changed(take, print, 266, 99, 103, 70) > 800)
  assert.ok(changed(take, print, 374, 230, 39, 71) > 200)
})
test('同一时刻可重绘，长时钟与倒退时循环不断帧，静帧避开空纸', () => {
  const still = frame(1.8, { still: true, level: 0.83 })
  const start = frame(0)
  assert.deepEqual(still, start)
  assert.deepEqual(frame(3.17), frame(3.17))
  assert.ok(changed(start, frame(52000), 0, 0, 480, 400) < 4)
  assert.ok(changed(frame(0.394 - 1 / 240), frame(0.394 + 1 / 240), 0, 0, 480, 400) < 1700)
  assert.ok(changed(start, frame(0, { variant: 'media' }), 243, 45, 129, 130) > 4000)
  assert.ok(changed(start, frame(0, { level: 0.9 }), 105, 93, 106, 130) > 15)
})
test('输出位于原有画布坐标内，绘制结束后恢复透明度、线条、裁剪和变换', () => {
  const g = createCanvas(530, 450).getContext('2d')
  g.translate(20, 20)
  g.scale(1.02, 1.02)
  g.setLineDash([8, 4])
  g.globalAlpha = 0.74
  g.lineWidth = 5
  const transform = g.getTransform()
  const alpha = g.globalAlpha
  drawWorkshopPicture(g, { time: 1.8 })
  assert.deepEqual(g.getTransform(), transform)
  assert.equal(g.globalAlpha, alpha)
  assert.equal(g.lineWidth, 5)
  assert.deepEqual(g.getLineDash(), [8, 4])
  for (const [x, y, w, h] of [
    [0, 0, 530, 20],
    [0, 430, 530, 20],
    [0, 0, 20, 450],
    [510, 0, 20, 450],
  ])
    assert.ok(!g.getImageData(x, y, w, h).data.some((x) => x !== 0))
  g.fillRect(-15, -15, 20, 20)
  assert.ok(g.getImageData(10, 10, 1, 1).data[3] > 0)
})
