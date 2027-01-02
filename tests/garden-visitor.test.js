import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { drawGardenPicture } from '../src/motion/gardenPicture.js'

function frame(options) {
  const g = createCanvas(480, 400).getContext('2d')
  drawGardenPicture(g, options)
  return Buffer.from(g.getImageData(0, 0, 480, 400).data.buffer)
}

test('a garden defaults to its butterfly and can leave the flowers unvisited', () => {
  for (const options of [{ time: 0 }, { time: 4.1, level: 0.7 }, { still: true }]) {
    const original = frame(options)
    assert.ok(original.equals(frame({ ...options, visitor: 'butterfly' })))
    assert.ok(!original.equals(frame({ ...options, visitor: 'none' })))
  }
})

test('the bee stays beside the main stamens without a second flying visitor', () => {
  const heights = []
  for (const time of [0, 1.5, 3.5, 6.7, 9.2]) {
    const options = { time, level: 0.6 }
    const flower = frame({ ...options, visitor: 'none' })
    const bee = frame({ ...options, visitor: 'bee' })
    let changed = 0, outside = 0, sumY = 0
    for (let i = 0; i < flower.length; i += 4) {
      if (flower.readUInt32LE(i) === bee.readUInt32LE(i)) continue
      const x = (i / 4) % 480, y = Math.floor(i / 4 / 480)
      changed++
      sumY += y
      if (x < 195 || x > 320 || y < 78 || y > 190) outside++
    }
    assert.ok(changed > 200, 'missing visitor')
    assert.equal(outside, 0, 'paint outside the upper petal')
    heights.push(sumY / changed)
  }
  assert.ok(heights[2] < heights[0], 'bee rises with the opening flower')
})

// A still picture should retain the visitor even with no live input.
test('a still bee ignores time and sound, and a moving bee loops after ten seconds', () => {
  const still = { visitor: 'bee', still: true }
  const fixed = frame(still)
  assert.ok(!fixed.equals(frame({ still: true, visitor: 'none' })))
  assert.ok(fixed.equals(frame({ ...still, time: 8, level: 1 })))
  assert.ok(frame({ visitor: 'bee' }).equals(frame({ visitor: 'bee', time: 10 })))
})
