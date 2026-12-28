import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { drawRiverPicture } from '../src/motion/riverPicture.js'

function draw(options) {
  const g = createCanvas(500, 420).getContext('2d')
  g.translate(10, 10)
  g.lineWidth = 7
  g.fillStyle = '#00aa66'
  drawRiverPicture(g, options)
  return g
}

const read = (g, x = 0, y = 0, w = 480, h = 400) => g.getImageData(10 + x, 10 + y, w, h).data

function changed(a, b) {
  let count = 0
  for (let i = 0; i < a.length; i += 4)
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) count++
  return count
}

test('山水与套印都有完整首帧，回放按时钟重现，静态插画忽略时间和语音', () => {
  for (const variant of ['river', 'print']) {
    const first = read(draw({ variant }))
    let opaque = 0
    for (let i = 3; i < first.length; i += 4) if (first[i] > 240) opaque++
    assert.ok(opaque > 100000)
    const still = read(draw({ variant, still: true }))
    assert.equal(changed(still, read(draw({ variant, still: true, time: 7526.55, level: 1 }))), 0)
    assert.equal(changed(first, read(draw({ variant, time: 0 }))), 0)
  }
  assert.ok(changed(read(draw({ variant: 'print' })), read(draw({ variant: 'print', still: true }))) > 10000)
})

test('远景、帆船、水纹、前景松针与红叶在连续演讲中持续变化', () => {
  const a = draw({ time: 6.8 }),
    b = draw({ time: 7.6 })
  for (const bounds of [
    [50, 40, 86, 47],
    [125, 90, 200, 72],
    [125, 195, 156, 103],
    [148, 302, 157, 53],
    [348, 270, 81, 67],
  ]) {
    const pixels = changed(read(a, ...bounds), read(b, ...bounds))
    assert.ok(pixels > 100, bounds + ' 改变像素 ' + pixels)
  }
  assert.ok(changed(read(a), read(draw({ time: 6.8, level: 1 }))) > 400)
})
test('局部绘画不越过裁剪区域或改变相邻文字样式', () => {
  for (const variant of ['river', 'print']) {
    const g = draw({ variant, time: 1249.31 })
    assert.equal(g.getTransform().e, 10)
    assert.equal(g.getTransform().f, 10)
    assert.equal(g.lineWidth, 7)
    assert.equal(g.fillStyle, '#00aa66')
    for (const box of [
      [0, 0, 10, 420],
      [490, 0, 10, 420],
      [0, 0, 500, 10],
      [0, 410, 500, 10],
    ]) {
      assert.ok(!g.getImageData(...box).data.some(Boolean))
    }
    g.fillRect(-10, -10, 10, 10)
    assert.equal(g.getImageData(3, 3, 1, 1).data[3], 255)
  }
})
