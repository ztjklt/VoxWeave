import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { drawGardenPicture } from '../src/motion/gardenPicture.js'

function scene(options) {
  const c = createCanvas(240, 200)
  const g = c.getContext('2d')
  g.scale(0.5, 0.5)
  drawGardenPicture(g, options)
  return Buffer.from(c.data())
}
function difference(a, b) {
  assert.equal(a.length, b.length)
  let count = 0
  for (let i = 0; i < a.length; i += 4) {
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 44) count++
  }
  return count
}
function petals(image) {
  let count = 0
  for (let i = 0; i < image.length; i += 4) {
    if (
      image[i + 3] > 150 &&
      image[i] > 130 &&
      image[i] > image[i + 1] * 1.8 &&
      image[i] > image[i + 2] * 1.8
    )
      count++
  }
  return count
}
test('花枝首帧有主花，向外展开且驻足和飞行期间均保持独立运动', () => {
  const first = scene({ time: 0 }),
    open = scene({ time: 3.5 })
  assert.ok(petals(first) > 1000)
  assert.ok(petals(open) > 1.55 * petals(first))
  assert.ok(difference(first, open) > 10000)
  assert.ok(difference(open, scene({ time: 3.8 })) > 650)
  assert.ok(difference(scene({ time: 6.7 }), scene({ time: 7.3 })) > 1500)
})
test('十秒循环连续，关闭动态时固定在停蝶画面，音量只影响动态', () => {
  const start = scene()
  assert.deepEqual(scene({ time: 10000 }), start)
  assert.ok(difference(start, scene({ time: 9.99999 })) < 40)
  assert.deepEqual(scene({ still: true }), scene({ still: true, time: 14.1, level: 1 }))
  assert.ok(difference(scene({ time: 1.5 }), scene({ time: 1.5, level: 1 })) > 1000)
})
test('投影和全图导出不改变画布的裁剪、透明度、缩放和笔刷', () => {
  const c = createCanvas(260, 220),
    g = c.getContext('2d')
  g.translate(10, 10)
  g.scale(0.5, 0.5)
  g.fillStyle = '#224433'
  g.lineWidth = 7
  g.globalAlpha = 0.69
  for (let j = 0; j < 8; j++) drawGardenPicture(g, { time: j * 1.38, level: 0.95 })
  assert.equal(g.fillStyle, '#224433')
  assert.equal(g.lineWidth, 7)
  assert.ok(Math.abs(g.globalAlpha - 0.69) < 0.01)
  assert.equal(g.getTransform().a, 0.5)
  assert.equal(g.getTransform().e, 10)
  const image = c.data()
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++) {
      if (x < 10 || x >= 250 || y < 10 || y >= 210) assert.equal(image[(y * c.width + x) * 4 + 3], 0)
    }
  g.fillRect(-18, -18, 8, 8)
  assert.ok(c.data()[(2 * c.width + 2) * 4 + 3] > 100)
})
