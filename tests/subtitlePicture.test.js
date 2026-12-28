import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { drawSubtitles } from '../src/motion/subtitlePicture.js'

function frame(time, still = false, level = 0) {
  const g = createCanvas(488, 408).getContext('2d')
  g.translate(4, 4)
  g.setLineDash([2, 4])
  const transform = g.getTransform()
  drawSubtitles(g, { time, still, level })
  assert.deepEqual(g.getTransform(), transform)
  assert.deepEqual(g.getLineDash(), [2, 4])
  for (const bounds of [
    [0, 0, 488, 4],
    [0, 404, 488, 4],
    [0, 0, 4, 408],
    [484, 0, 4, 408],
    [4, 4, 24, 24],
  ])
    assert.ok(!g.getImageData(...bounds).data.some(Boolean))
  return g
}
test('鱼跃、字幕检查与声波分别在画面内连续变化', () => {
  const a = frame(0),
    b = frame(2.5)
  function delta(x, y, w, h) {
    const before = a.getImageData(x, y, w, h).data,
      after = b.getImageData(x, y, w, h).data
    let changed = 0
    for (let i = 0; i < before.length; i += 4) if (Math.abs(before[i] - after[i]) > 35) changed++
    return changed
  }
  assert.ok(delta(100, 75, 290, 115) > 2100)
  assert.ok(delta(80, 227, 285, 45) > 2000)
  assert.ok(delta(80, 275, 285, 36) > 1300)
  assert.ok(delta(42, 331, 331, 52) > 1250)
  assert.equal(delta(60, 37, 300, 10), 0)
})
test('循环、静帧不受时钟累积影响，声音只影响波形', () => {
  const pixels = (...opts) => frame(...opts).getImageData(4, 4, 480, 400).data
  assert.deepEqual(pixels(0.125), pixels(6000.125))
  assert.deepEqual(pixels(1, true, 1), pixels(2, true))
  assert.notDeepEqual(pixels(0.125, false, 1), pixels(0.125, false, 0))
  assert.deepEqual(
    frame(1, false, 1).getImageData(60, 50, 340, 146).data,
    frame(1).getImageData(60, 50, 340, 146).data,
  )
})
