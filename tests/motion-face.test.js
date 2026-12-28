import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { drawFace } from '../src/motion/face.js'

const moods = ['joy', 'surprise', 'worry', 'relief', 'frustration', 'confused', 'pride', 'awkward']

test('头像定格可复现，缩到 56 像素时每种表情仍有各自的眉眼和嘴形', () => {
  const c = createCanvas(56, 56),
    g = c.getContext('2d')
  g.scale(0.35, 0.35)
  const expressions = []
  const frame = (mood, overrides = {}) => {
    g.clearRect(0, 0, 160, 160)
    drawFace(g, { mood, still: true, ...overrides })
    return Buffer.from(c.data())
  }
  for (const mood of moods) {
    const still = frame(mood)
    const face = g.getImageData(15, 25, 26, 16).data
    for (const prior of expressions) {
      let distinct = 0
      for (let i = 1; i < face.length; i += 4) if (Math.abs(face[i] - prior[i]) > 80) distinct++
      assert(distinct > 30, mood + ' ' + distinct)
    }
    expressions.push(face)
    assert(still.some(Boolean))
    assert.equal(still[3], 0)
    assert.deepEqual(still, frame(mood, { age: 0.16, time: 8, level: 1 }))
    assert.notDeepEqual(still, frame(mood, { still: false, age: 0.16, time: 8, level: 1 }))
  }
})
test('反应、眨眼、呼吸和音量峰值时笔触均留在 160 见方的透明区域内', () => {
  const c = createCanvas(200, 200),
    g = c.getContext('2d')
  g.translate(20, 20)
  g.fillStyle = '#123456'
  g.globalAlpha = 0.75
  g.lineWidth = 8
  for (const mood of moods) {
    g.clearRect(-20, -20, 200, 200)
    for (let i = 0; i < 60; i++) {
      const age = [0.16, 0.39, 1.95, 8][i % 4]
      drawFace(g, { mood, age, time: i * 0.251, level: 1 })
    }
    assert.equal(g.fillStyle, '#123456')
    assert.equal(g.lineWidth, 8)
    assert.equal(g.getTransform().e, 20)
    assert(Math.abs(g.globalAlpha - 0.75) < 0.01)
    const b = c.data()
    let minX = 200,
      minY = 200,
      maxX = 0,
      maxY = 0
    for (let y = 0; y < 200; y++)
      for (let x = 0; x < 200; x++)
        if (b[(y * 200 + x) * 4 + 3]) {
          minX = Math.min(x, minX)
          minY = Math.min(y, minY)
          maxX = Math.max(x, maxX)
          maxY = Math.max(y, maxY)
        }
    assert(minX >= 20 && minY >= 20 && maxX < 180 && maxY < 180, [mood, minX, minY, maxX, maxY].join(' '))
  }
})
