import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { drawClockPicture } from '../src/motion/clockPicture.js'
import { drawLedgerPicture, drawMailPicture } from '../src/motion/ledgerPicture.js'

function frame(draw, time, options = {}) {
  const g = createCanvas(480, 400).getContext('2d')
  draw(g, { time, ...options })
  return g.getImageData(0, 0, 480, 400).data
}
function changes(a, b, x = 0, y = 0, w = 480, h = 400) {
  let n = 0
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) {
      const k = 4 * (j * 480 + i)
      if (Math.abs(a[k + 3] - b[k + 3]) + Math.abs(a[k] - b[k]) > 36) n++
    }
  return n
}
test('账本核对与翻页、信纸展开与纸飞机折返，均在没有讲话声时持续运动', () => {
  const book = (t) => frame(drawLedgerPicture, t)
  const mail = (t) => frame(drawMailPicture, t)
  assert.ok(changes(book(0), book(3.8), 240, 70, 200, 200) > 7000)
  assert.ok(changes(book(5.1), book(6.2), 74, 30, 150, 200) > 2000)
  assert.ok(changes(mail(0), mail(1.8), 100, 20, 240, 170) > 10000)
  assert.ok(changes(mail(3.4), mail(6), 240, 15, 230, 170) > 4000)
})
test('表链、指针、齿轮和指南针分别振荡，并保持十二秒回环', () => {
  const start = frame(drawClockPicture, 0),
    later = frame(drawClockPicture, 1.5)
  for (const area of [
    [140, 10, 260, 65],
    [85, 110, 210, 125],
    [120, 235, 135, 60],
    [275, 222, 142, 123],
  ])
    assert.ok(changes(start, later, ...area) > 700)
  assert.equal(changes(start, frame(drawClockPicture, 1200)), 0)
  assert.ok(changes(start, frame(drawClockPicture, 11.999)) < 1000)
  assert.equal(
    changes(
      frame(drawClockPicture, -1, { still: true }),
      frame(drawClockPicture, 3, { still: true, level: 0.5 }),
    ),
    0,
  )
})
test('静帧、倒退与跨周期寻址均可复现，绘制不会越过节点边界', () => {
  for (const draw of [drawLedgerPicture, drawMailPicture]) {
    assert.equal(changes(frame(draw, 0, { still: true }), frame(draw, 5, { still: true, level: 1 })), 0)
    assert.equal(changes(frame(draw, -1.5), frame(draw, 80006.5)), 0)
    assert.ok(changes(frame(draw, 7.999), frame(draw, 0)) < 1000)
    const g = createCanvas(500, 420).getContext('2d')
    g.translate(10, 10)
    g.setLineDash([2, 8])
    g.globalAlpha = 0.6
    const transform = g.getTransform(),
      alpha = g.globalAlpha
    for (const time of [0, 0.8, 1.5, 2.72, 3.2, 4.5, 5.95, 6.32, 7.2]) draw(g, { time, level: 1 })
    assert.deepEqual(g.getTransform(), transform)
    assert.deepEqual(g.getLineDash(), [2, 8])
    assert.equal(g.globalAlpha, alpha)
    for (const area of [
      [0, 0, 500, 10],
      [0, 410, 500, 10],
      [0, 0, 10, 420],
      [490, 0, 10, 420],
    ])
      assert.ok(!g.getImageData(...area).data.some((v) => v))
  }
})
