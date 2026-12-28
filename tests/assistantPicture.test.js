import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { drawAssistant } from '../src/motion/assistantPicture.js'

function frame(time, opts = {}) {
  const g = createCanvas(512, 432).getContext('2d')
  g.translate(16, 16)
  g.setLineDash([4, 7])
  const before = g.getTransform()
  drawAssistant(g, { time, ...opts })
  assert.deepEqual(g.getTransform(), before)
  assert.deepEqual(g.getLineDash(), [4, 7])
  for (const box of [
    [0, 0, 512, 16],
    [0, 416, 512, 16],
    [0, 0, 16, 432],
    [496, 0, 16, 432],
  ]) {
    assert.ok(!g.getImageData(...box).data.some(Boolean), `clipping at ${time}`)
  }
  return g.getImageData(16, 16, 480, 400).data
}
function changes(a, b, x, y, w, h) {
  let n = 0
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) {
      const k = (j * 480 + i) * 4
      if (Math.abs(a[k + 3] - b[k + 3]) > 40 || Math.abs(a[k] - b[k]) > 40) n++
    }
  return n
}
test('耳机小猫眨眼、回复、打字、摆尾并随音量开口', () => {
  const a = frame(0),
    b = frame(1.55)
  assert.ok(changes(a, b, 163, 125, 145, 58) > 1400)
  assert.ok(changes(a, b, 348, 20, 113, 90) > 700)
  assert.ok(changes(a, b, 150, 245, 180, 80) > 300)
  assert.ok(changes(a, b, 390, 196, 76, 116) > 850)
  const loud = frame(0, { level: 1 })
  assert.ok(changes(a, loud, 220, 194, 38, 32) > 95)
  assert.equal(changes(a, loud, 135, 284, 198, 64), 0)
})
test('重复取帧相同，静帧无音量抖动，完整画面不越界', () => {
  const start = frame(0)
  for (let j = 1; j <= 24; j++) frame(j / 6, { level: 1 })
  assert.deepEqual(frame(1.55, { level: 1, still: true }), start)
  assert.deepEqual(frame(0), start)
})
