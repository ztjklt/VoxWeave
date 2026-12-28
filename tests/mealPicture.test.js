import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { drawMealPicture } from '../src/motion/mealPicture.js'

function lunch(time, still = false) {
  const g = createCanvas(488, 408).getContext('2d')
  g.translate(4, 4)
  g.setLineDash([2, 4])
  const transform = g.getTransform()
  drawMealPicture(g, { time, still })
  assert.deepEqual(g.getTransform(), transform)
  assert.deepEqual(g.getLineDash(), [2, 4])
  assert.equal(g.globalAlpha, 1)
  for (const bounds of [
    [0, 0, 488, 4],
    [0, 404, 488, 4],
    [0, 0, 4, 408],
    [484, 0, 4, 408],
  ])
    assert.ok(!g.getImageData(...bounds).data.some(Boolean))
  return g.getImageData(117, 42, 253, 185).data
}
test('餐盒揭盖后露出食物，蒸气仍然变化，静帧可独立重绘', () => {
  const closed = lunch(4.85)
  const opened = lunch(1.5)
  let n = 0
  for (let i = 0; i < closed.length; i += 4) if (Math.abs(closed[i] - opened[i]) > 42) n++
  assert.ok(n > 11000)
  assert.notDeepEqual(lunch(1.75), opened)
  assert.deepEqual(lunch(1.5 + 6 * 5000), opened)
  assert.deepEqual(lunch(0.5, true), lunch(4.85, true))
})
