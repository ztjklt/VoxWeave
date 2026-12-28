import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { drawCabinet, drawScroll, drawWeights } from '../src/motion/lifePicture.js'

function render(draw, time, still = false, level = 0.5) {
  const canvas = createCanvas(496, 416)
  const g = canvas.getContext('2d')
  g.translate(8, 8)
  g.setLineDash([2, 4])
  const transform = g.getTransform()
  draw(g, { time, still, level })
  assert.deepEqual(g.getTransform(), transform)
  assert.deepEqual(g.getLineDash(), [2, 4])
  assert.equal(g.globalAlpha, 1)
  for (const rect of [
    [0, 0, 496, 8],
    [0, 408, 496, 8],
    [0, 0, 8, 416],
    [488, 0, 8, 416],
  ]) {
    assert.ok(!g.getImageData(...rect).data.some(Boolean))
  }
  return g.getImageData(8, 8, 480, 400).data
}
for (const [name, draw, rect] of [
  ['卷轴展开', drawScroll, [70, 110, 92, 180]],
  ['杠铃上举', drawWeights, [50, 80, 120, 150]],
  ['药柜抽屉拉开', drawCabinet, [105, 122, 107, 92]],
]) {
  test(name + '，动画循环、画布边界和静帧稳定', () => {
    const a = render(draw, 0),
      b = render(draw, 1.25)
    const [x, y, w, h] = rect
    let changed = 0
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) {
        const k = (j * 480 + i) * 4
        if (Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) > 50) changed++
      }
    assert.ok(changed > w * h * 0.25)
    assert.deepEqual(render(draw, 6001.25), b)
    assert.deepEqual(render(draw, 1, true, 0), render(draw, 5, true, 1))
    for (let i = 1; i < 12; i++) render(draw, i / 2)
  })
}
test('落印后留下朱砂印迹', () => {
  const countRed = (time) => {
    const data = render(drawScroll, time)
    let pixels = 0
    for (let j = 215; j < 267; j++)
      for (let i = 320; i < 372; i++) {
        const k = (j * 480 + i) * 4
        if (data[k] > 150 && data[k + 1] < 110) pixels++
      }
    return pixels
  }
  assert.ok(countRed(4.25) - countRed(2.8) > 800)
})
