import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { drawCloudPicture } from '../src/motion/cloudPicture.js'
function frame(time, opts = {}) {
  const g = createCanvas(500, 420).getContext('2d')
  g.translate(10, 10)
  g.setLineDash([7, 12])
  const matrix = g.getTransform()
  drawCloudPicture(g, { time, ...opts })
  assert.deepEqual(g.getTransform(), matrix)
  assert.deepEqual(g.getLineDash(), [7, 12])
  for (const reg of [
    [0, 0, 500, 10],
    [0, 410, 500, 10],
    [0, 0, 10, 420],
    [490, 0, 10, 420],
  ])
    assert.ok(!g.getImageData(...reg).data.some((x) => x))
  return g.getImageData(10, 10, 480, 400).data
}
test('云端文档能交替入槽，存储机柜独立变化，静帧不受时钟和音量影响', () => {
  const a = frame(0),
    b = frame(1.24)
  let page = 0,
    rack = 0
  for (let i = 0; i < a.length; i += 4) {
    const row = Math.floor(i / 1920)
    if (Math.abs(a[i] - b[i]) > 28) {
      if (row < 180) page++
      if (row > 190 && (i / 4) % 480 > 180) rack++
    }
  }
  assert.ok(page > 4200)
  assert.ok(rack > 720)
  assert.deepEqual(frame(123.8, { still: true, level: 0.78 }), a)
  assert.deepEqual(frame(1.24), b)
})
