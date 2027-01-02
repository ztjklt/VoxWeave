import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { freezeLandscape } from '../src/inkStageStill.js'
import { createLandscape } from '../src/ridges.js'
import { stages } from '../src/stageMotion.js'
import { decodeForExport } from '../src/artFallback.js'

// Only the landscape is painted, in memory. DOM operations are confined
// to a detached stand-in. No app, font, external resource or file output.
function surface(setting = 'branch', w = 218, h = 86, dpr = 1, fault) {
  let current, size, reads = 0
  const doc = {
    defaultView: { devicePixelRatio: dpr },
    createElement(tag) {
      if (tag === 'img') return Object.assign(new EventTarget(), {
        dataset: {}, getAttribute(name) { return this[name] },
        remove() { if (current === this) current = null },
      })
      if (fault === 'allocation') throw Error('denied')
      let bitmap
      return {
        getContext() {
          if (fault === 'context') return null
          if (fault === 'draw') return {}
          size = [this.width, this.height]
          bitmap = createCanvas(...size)
          const g = bitmap.getContext('2d')
          let calls = 0
          g.isContextLost = () => fault === 'lost' && ++calls > 1
          return g
        },
        toDataURL(type) {
          if (fault === 'encode') throw Error('denied')
          return fault === 'empty' ? 'data:,' : bitmap.toDataURL(type)
        },
      }
    },
  }
  const source = Object.freeze({
    ownerDocument: doc, dataset: Object.freeze({ setting }), clientWidth: w, clientHeight: h,
    width: Math.round(w * dpr), height: Math.round(h * dpr), isConnected: true,
    getContext() { reads++ }, toDataURL() { reads++ },
  })
  const clone = current = {
    isConnected: false, ownerDocument: doc,
    remove() { current = null }, replaceWith(img) { current = img },
  }
  return { source, clone, read: () => ({ current, size, reads }) }
}

test('切片山水使用稳定构图，保留设置、透明图层及各窗口的像素密度', () => {
  const original = structuredClone(stages)
  for (const [setting, w, h, dpr, ratio] of [
    ['detail', 213, 87, 1.25, 1.25], ['branch', 321, 104, 3, 2], ['work', 1600, 92, 2, 2750 / 1600],
  ]) {
    const size = [Math.round(w * ratio), Math.round(h * ratio)]
    const expected = createCanvas(...size)
    const ctx = expected.getContext('2d')
    createLandscape(ctx, w, h, ratio, stages[setting])(0, { x: 0, y: 0, strength: 0 }, [])
    const pixels = ctx.getImageData(0, 0, ...size).data
    assert.ok(pixels.some((v, i) => i % 4 === 3 && v > 0))
    assert.ok(pixels.some((v, i) => i % 4 === 3 && v === 0))
    for (let i = 0; i < 2; i++) {
      const { source, clone, read } = surface(setting, w, h, dpr)
      freezeLandscape(source, clone)
      const { current, size: rendered, reads } = read()
      assert.equal(reads, 0)
      assert.deepEqual(rendered, size)
      assert.equal(current.className, 'ink-stage')
      assert.equal(current.dataset.setting, setting)
      assert.equal(current.alt, '')
      assert.ok(current.src === expected.toDataURL('image/png'))
    }
  }
  assert.deepEqual(stages, original)
})

test('切片拒绝读取现场位图，画布受限、失效或编码失败只去掉装饰层', () => {
  for (const fault of ['allocation', 'context', 'draw', 'lost', 'empty', 'encode']) {
    const { source, clone, read } = surface('branch', 140, 64, 1, fault)
    freezeLandscape(source, clone)
    assert.equal(read().current, null, fault)
    assert.equal(read().reads, 0)
  }
  for (const args of [['constructor'], ['branch', 0, 80], ['focus', 50, 0]]) {
    const { source, clone, read } = surface(...args)
    freezeLandscape(source, clone)
    assert.equal(read().current, null)
    assert.equal(read().size, undefined)
  }
  const { source, clone, read } = surface()
  clone.isConnected = true
  freezeLandscape(source, clone)
  freezeLandscape(source, source)
  assert.equal(read().current, clone)
  assert.equal(read().reads, 0)
})

test('山水图片解码拒绝或迟到错误只作用于独立副本', async () => {
  for (const mode of ['ok', 'reject', 'empty', 'error']) {
    const { source, clone, read } = surface('focus')
    freezeLandscape(source, clone)
    const img = read().current
    Object.assign(img, {
      naturalWidth: mode === 'empty' ? 0 : 218, naturalHeight: 86,
      async decode() {
        if (mode === 'reject') throw Error('decode')
        if (mode === 'error') this.dispatchEvent(new Event('error'))
      },
    })
    await decodeForExport(img)
    img.dispatchEvent(new Event('error'))
    assert.equal(read().current, mode === 'ok' ? img : null)
    assert.equal(read().reads, 0)
  }
})
