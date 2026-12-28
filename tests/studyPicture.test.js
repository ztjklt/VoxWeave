import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { drawSafePicture } from '../src/motion/safePicture.js'
import { drawBookPicture, drawEnginePicture } from '../src/motion/studyPicture.js'

function render(draw, time, opts = {}) {
  const g = createCanvas(500, 420).getContext('2d')
  g.translate(10, 10)
  g.lineWidth = 3
  g.globalAlpha = 0.85
  g.setLineDash([7, 5])
  const matrix = g.getTransform()
  const alpha = g.globalAlpha
  draw(g, { time, ...opts })
  assert.deepEqual(g.getTransform(), matrix)
  assert.equal(g.lineWidth, 3)
  assert.equal(g.globalAlpha, alpha)
  assert.deepEqual(g.getLineDash(), [7, 5])
  for (const [x, y, w, h] of [
    [0, 0, 500, 10],
    [0, 410, 500, 10],
    [0, 0, 10, 420],
    [490, 0, 10, 420],
  ]) {
    assert.ok(!g.getImageData(x, y, w, h).data.some((v) => v))
  }
  return g.getImageData(10, 10, 480, 400).data
}
function count(a, b, x, y, w, h) {
  let n = 0
  for (let i = y; i < y + h; i++)
    for (let j = x; j < x + w; j++) {
      const k = (i * 480 + j) * 4
      if (Math.abs(a[k] - b[k]) + Math.abs(a[k + 3] - b[k + 3]) > 25) n++
    }
  return n
}
test('翻页和运笔分时发生，书脊外仍能看见飞鸟', () => {
  const start = render(drawBookPicture, 0)
  const written = render(drawBookPicture, 1.6)
  const turned = render(drawBookPicture, 3.9)
  assert.ok(count(start, written, 250, 90, 180, 206) > 1300)
  assert.ok(count(start, written, 100, 20, 150, 76) > 65)
  assert.ok(count(start, turned, 54, 53, 179, 220) > 5000)
})
test('插入扩展板，独立浮窗展开，屏幕光流继续滚动', () => {
  const start = render(drawEnginePicture, 0)
  const off = render(drawEnginePicture, 2.8)
  assert.ok(count(start, off, 4, 135, 93, 84) > 2700)
  assert.ok(count(start, off, 243, 37, 176, 133) > 7500)
  assert.ok(count(start, off, 143, 94, 91, 109) > 1500)
})
test('书册、电脑和锁匣均能静帧打印和倒序重绘', () => {
  for (const draw of [drawBookPicture, drawEnginePicture, drawSafePicture]) {
    const a = render(draw, 3.45)
    const start = render(draw, 0)
    assert.deepEqual(render(draw, 103.11, { still: true, level: 0.71 }), start)
    assert.deepEqual(render(draw, 3.45), a)
  }
})

test('钥匙送入时锁梁保持打开，转动后锁梁闭合，护盾重新勾勒', () => {
  const draw = drawSafePicture
  const resting = render(draw, 0)
  const inserted = render(draw, 3.4)
  const locked = render(draw, 4.2)
  assert.ok(count(resting, inserted, 8, 274, 149, 117) > 2800)
  assert.ok(count(inserted, locked, 146, 131, 93, 99) > 1150)
  assert.ok(count(resting, inserted, 291, 164, 135, 130) > 2100)
})
