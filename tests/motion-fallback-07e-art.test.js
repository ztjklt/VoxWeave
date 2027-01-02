// 合成、非真人。用短字符串和回调验证分支，不读图、不访问设备。
import test from 'node:test'
import assert from 'node:assert/strict'
import { decodeForExport, stillFrame } from '../src/artFallback.js'

function picture(properties = {}) {
  const flags = new Set(['data-brush-print', 'data-brush-wait'])
  const canvas = {
    getContext: () => ({ drawImage() {} }),
    toDataURL: () => 'data:image/png;base64,AA==',
  }
  return {
    flags, canvas, src: 'data:image/gif;base64,AA==', alt: '公开图注',
    naturalWidth: 100, naturalHeight: 80,
    ownerDocument: { createElement: tag => tag === 'canvas' ? canvas : { tag } },
    getAttribute(name) { return this[name] },
    hasAttribute: name => flags.has(name),
    removeAttribute: name => flags.delete(name),
    replaceWith(text) { this.replacement = text },
    remove() { this.removed = true },
    async decode() {},
    ...properties,
  }
}

test('动效素材导出时固定为一张可读静帧。解码拒绝、无像素、无上下文、编码失败只保留图注', async () => {
  const normal = picture()
  await decodeForExport(normal)
  assert.equal(normal.src, 'data:image/png;base64,AA==')
  assert.equal(normal.flags.has('data-brush-wait'), false)
  assert.equal(normal.replacement, undefined)
  for (const failure of ['read', 'width', 'context', 'write', 'second']) {
    const img = picture({ alt: '公开条件 < 8 米' })
    if (failure === 'read') img.decode = async () => { throw Error() }
    if (failure === 'width') img.naturalWidth = 0
    if (failure === 'context') img.canvas.getContext = () => null
    if (failure === 'write') img.canvas.toDataURL = () => 'data:,'
    if (failure === 'second') img.decode = async () => {
      if (img.src.startsWith('data:image/png')) throw Error()
    }
    await decodeForExport(img)
    assert.deepStrictEqual(img.replacement, { tag: 'span', textContent: img.alt })
  }
  const decorative = picture({ naturalHeight: 0, alt: '' })
  await decodeForExport(decorative)
  assert.equal(decorative.removed, true)
})

test('换纸不动正文。导出副本可独立读成或失败，无图不保留旧图署名', async () => {
  for (const ok of [true, false]) {
    let loaded = !ok, removed = false
    const paper = {
      setAttribute(key) { if (key === 'data-loaded') loaded = true },
      removeAttribute(key) { if (key === 'data-loaded') loaded = false },
    }
    const print = { parentElement: paper, remove() { removed = true } }
    const img = picture({
      src: 'data:image/png;base64,AA==', naturalWidth: ok ? 4 : 0,
      closest: selector => selector === '.field-slot-print' ? print : null,
    })
    img.flags.clear()
    await decodeForExport(img)
    assert.equal(loaded, ok)
    assert.equal(removed, !ok)
  }
})

test('关闭动效时冻结失败不回放 GIF。未标为插画的其他资源保留原报错', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'Image')
  try {
    Object.defineProperty(globalThis, 'Image', { configurable: true, value: class {
      constructor() {
        const img = picture()
        img.canvas.getContext = () => null
        return img
      }
    } })
    assert.equal(await stillFrame('/art/synthetic.gif'), undefined)
    await assert.rejects(stillFrame('data:image/gif;base64,AA=='))
    assert.equal(await stillFrame('unchanged.png'), 'unchanged.png')
  } finally {
    if (previous) Object.defineProperty(globalThis, 'Image', previous)
    else delete globalThis.Image
  }
  const other = picture({ src: 'unrelated', async decode() { throw Error('read') } })
  other.flags.clear()
  await assert.rejects(decodeForExport(other), /read/)
  assert.equal(other.replacement, undefined)
  assert.equal(other.removed, undefined)
})
