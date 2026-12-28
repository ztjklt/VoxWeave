import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { drawAutomaton, drawModule, drawNeural } from '../src/motion/invention.js'

function frame(draw, time, options = {}) {
  const g = createCanvas(512, 432).getContext('2d')
  g.translate(16, 16)
  g.setLineDash([4, 3])
  const origin = g.getTransform()
  draw(g, { time, ...options })
  assert.deepEqual(g.getTransform(), origin)
  assert.deepEqual(g.getLineDash(), [4, 3])
  for (const box of [
    [0, 0, 512, 16],
    [0, 416, 512, 16],
    [0, 0, 16, 432],
    [496, 0, 16, 432],
  ]) {
    assert.ok(!g.getImageData(...box).data.some(Boolean), `${draw.name} exceeds ${box} at ${time}`)
  }
  return g.getImageData(16, 16, 480, 400).data
}

function changed(a, b) {
  let n = 0
  for (let i = 0; i < a.length; i += 4)
    if (Math.abs(a[i] - b[i]) > 30 || Math.abs(a[i + 3] - b[i + 3]) > 30) n++
  return n
}

const drawings = [drawAutomaton, drawModule, drawNeural]
for (const draw of drawings) {
  test(draw.name + ' 整段动作不越界，可跳播，静帧不随时间或音量改变', () => {
    const start = frame(draw, 0)
    assert.deepEqual(frame(draw, 9.18, { still: true, level: 1 }), start)
    const middle = frame(draw, 1.55)
    assert.ok(changed(start, middle) > 5000)
    for (let i = 0; i < 24; i++) frame(draw, i / 4, { level: 1 })
    assert.deepEqual(frame(draw, 1.55), middle)
  })
}
test('机械臂、插件和模型的主体轮廓不同', () => {
  const portraits = drawings.map((draw) => frame(draw, 0))
  for (let i = 0; i < 3; i++) {
    const a = portraits[i],
      b = portraits[(i + 1) % 3]
    let area = 0
    for (let k = 3; k < a.length; k += 4) if (a[k] > 220 !== b[k] > 220) area++
    assert.ok(area > 24000)
  }
})
test('机械臂空手返程，已交付的包裹留在右侧传送带', () => {
  const pixels = frame(drawAutomaton, 2.38)
  const rgba = (x, y) => Array.from(pixels.slice((y * 480 + x) * 4, (y * 480 + x + 1) * 4))
  const [r, g, b, a] = rgba(403, 282)
  assert.ok(a > 240 && r > g && g > b)
  assert.ok(rgba(340, 282)[3] < 100)
})
