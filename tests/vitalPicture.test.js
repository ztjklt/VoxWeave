import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { drawVitalPicture, drawSportPicture } from '../src/motion/vitalPicture.js'
import { drawSoundPicture } from '../src/motion/soundPicture.js'

const shots = [[drawVitalPicture], [drawVitalPicture, 'sleep'], [drawSportPicture], [drawSoundPicture]]
function image([draw, variant], time, options = {}) {
  const g = createCanvas(520, 440).getContext('2d')
  g.translate(20, 20)
  g.setLineDash([1, 5])
  const m = g.getTransform()
  draw(g, { time, variant, ...options })
  assert.deepEqual(g.getTransform(), m)
  assert.deepEqual(g.getLineDash(), [1, 5])
  assert.equal(g.globalAlpha, 1)
  for (const bounds of [
    [0, 0, 20, 440],
    [500, 0, 20, 440],
    [0, 0, 520, 20],
    [0, 420, 520, 20],
  ])
    assert.ok(!g.getImageData(...bounds).data.some(Boolean))
  return g.getImageData(20, 20, 480, 400).data
}
function diff(a, b, x, y, w, h) {
  let changed = 0
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) {
      const k = (480 * j + i) * 4
      if (Math.abs(a[k] - b[k]) + Math.abs(a[k + 3] - b[k + 3]) > 27) changed++
    }
  return changed
}
test('运动、体检、夜月和留声机画面可跳转和静态导出，长时钟稳定', () => {
  for (const scene of shots) {
    const first = image(scene, 0)
    assert.deepEqual(first, image(scene, 6 * 1903))
    assert.deepEqual(first, image(scene, 1.7, { still: true, level: 0.9 }))
    assert.deepEqual(image(scene, -0.875), image(scene, 5.125))
  }
})
test('无声时保留两层以上的内部动作', () => {
  const frames = shots.map((scene) => [image(scene, 0), image(scene, 1.65)])
  assert.ok(diff(...frames[0], 128, 75, 159, 146) > 300)
  assert.ok(diff(...frames[0], 223, 210, 180, 144) > 1500)
  assert.ok(diff(...frames[1], 212, 110, 153, 102) > 500)
  assert.ok(diff(...frames[1], 195, 257, 94, 69) > 350)
  assert.ok(diff(...frames[2], 56, 200, 380, 140) > 5000)
  assert.ok(diff(...frames[2], 63, 30, 165, 140) > 2000)
  assert.ok(diff(...frames[3], 16, 24, 193, 126) > 550)
  assert.ok(diff(...frames[3], 112, 175, 211, 62) > 520)
})
