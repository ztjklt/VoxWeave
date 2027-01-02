import assert from 'node:assert/strict'
import test from 'node:test'
import { picturePlates, releasePicturePlates } from '../src/motion/picturePlates.js'
import { drawRiverPicture } from '../src/motion/riverPicture.js'
import { drawWorkshopPicture } from '../src/motion/workshopPicture.js'

// The fallback constructor simulates a recorder in memory. These tests check
// plate identity, sizes and drawing calls, not native pixel appearance or RSS.
class CanvasElement {
  constructor(width, height) {
    this.width = width
    this.height = height
    this.calls = 0
    this.frames = []
  }
  getContext() {
    const event = () => { this.calls++ }
    const gradient = () => ({ addColorStop: event })
    const g = { canvas: this, globalAlpha: 1, createLinearGradient: gradient, createRadialGradient: gradient,
      drawImage: (layer, ...coords) => this.frames.push([layer.width, layer.height, layer.calls, ...coords]) }
    return new Proxy(g, { get: (obj, key) => obj[key] ?? event })
  }
}

function render() {
  const page = new CanvasElement(480, 400)
  const g = page.getContext()
  drawRiverPicture(g, { time: 1.25 })
  drawWorkshopPicture(g, { time: 2.4 })
  return page
}

test('切换卡片与重画仍复用两类底纹，退出清空，下一场能按相同位置完整重绘', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'OffscreenCanvas')
  Object.defineProperty(globalThis, 'OffscreenCanvas', { value: CanvasElement, configurable: true })
  t.after(() => {
    releasePicturePlates(CanvasElement)
    if (original) Object.defineProperty(globalThis, 'OffscreenCanvas', original)
    else delete globalThis.OffscreenCanvas
  })
  const first = render()
  const cache = picturePlates(CanvasElement)
  const layers = () => [...cache.river.values(), ...cache.workshop.values()]
  assert.ok(cache.river.size && cache.workshop.size && first.frames.length)
  const saved = layers()
  assert.ok(saved.every(p => p.width * p.height > 0 && p.calls > 0))
  assert.deepEqual(render().frames, first.frames)
  assert.ok(layers().every((v, i) => v === saved[i]))
  releasePicturePlates()
  assert.equal(first.width * first.height, 480 * 400)
  assert.ok(saved.every(p => p.width === 0 && p.height === 0))
  assert.equal(layers().length, 0)
  releasePicturePlates()
  const second = render()
  assert.notEqual(picturePlates(CanvasElement), cache)
  assert.deepEqual(second.frames, first.frames)
})

test('一个渲染环境里的失效底纹不影响其他底纹清理，也不影响另一个窗口', () => {
  class Other {}
  const valid = { width: 40, height: 24 }, second = { width: 20, height: 30 }
  const cache = picturePlates(CanvasElement)
  cache.river.set('lost', Object.freeze({ width: 50, height: 60 }))
  cache.workshop.set('live', valid)
  picturePlates(Other).river.set('live', second)
  releasePicturePlates(CanvasElement)
  assert.equal(valid.width + valid.height, 0)
  assert.deepEqual(second, { width: 20, height: 30 })
  assert.equal(cache.river.size + cache.workshop.size, 0)
  releasePicturePlates(Other)
})
