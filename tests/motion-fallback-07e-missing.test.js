// 非真人，纯 Node 资源回调契约。只替代事件目标，不加载文件、图片或渲染器。
import test from 'node:test'
import assert from 'node:assert/strict'

const { brushArrival, paintArtwork } = await import('../src/brushArt.js')

test('无像素、加载失败、撤场后迟到和减少动态都不能留下遮罩等待', async () => {
  const originals = new Map()
  function install(name, value) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name))
    Object.defineProperty(globalThis, name, { configurable: true, value })
  }
  const doc = Object.assign(new EventTarget(), { hidden: false })
  const reduced = Object.assign(new EventTarget(), { matches: false })
  let attempts = 0
  function image(complete = false, naturalWidth = 0) {
    return Object.assign(new EventTarget(), {
      complete, naturalWidth, dataset: { target: 'keep' },
      closest: selector => selector.includes('.viewport') ? {} : null,
      hasAttribute: () => false,
    })
  }
  const clean = img => assert.deepStrictEqual(img.dataset, { target: 'keep' })
  const disposers = []
  function start(img) {
    const dispose = brushArrival(img)
    assert.equal(typeof dispose, 'function')
    disposers.push(dispose)
    return dispose
  }
  try {
    install('document', doc)
    install('matchMedia', () => reduced)
    install('CSS', { supports: () => { attempts++; return false } })

    const broken = image(true)
    assert.equal(paintArtwork(broken), undefined)
    start(broken)
    await Promise.resolve()
    clean(broken)

    for (const reason of ['error', 'zero-width', 'unmount', 'reduce', 'hidden']) {
      const img = image()
      const stop = start(img)
      assert.equal(img.dataset.brushWait, '')
      if (reason === 'error') img.dispatchEvent(new Event('error'))
      if (reason === 'zero-width') img.dispatchEvent(new Event('load'))
      if (reason === 'unmount') stop()
      if (reason === 'reduce') {
        reduced.matches = true
        reduced.dispatchEvent(new Event('change'))
        reduced.matches = false
      }
      if (reason === 'hidden') {
        doc.hidden = true
        doc.dispatchEvent(new Event('visibilitychange'))
        doc.hidden = false
      }
      clean(img)
      img.naturalWidth = 9
      img.dispatchEvent(new Event('load'))
      clean(img)
      assert.equal(attempts, 0, reason + ' 后迟到的 load 不得尝试重新上色')
      stop()
    }
    const cached = image(true, 9)
    start(cached)()
    await Promise.resolve()
    assert.equal(attempts, 0, '缓存命中与卸载在同一任务内')
    clean(cached)
    reduced.matches = true
    const quiet = image()
    assert.equal(brushArrival(quiet), undefined)
    clean(quiet)
    reduced.matches = false
    const unsupported = image(true, 9)
    assert.equal(paintArtwork(unsupported), undefined)
    assert.equal(attempts, 1, '有效图像确实到达不支持遮罩的分支')
    clean(unsupported)
  } finally {
    for (const dispose of disposers) dispose()
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else delete globalThis[name]
    }
  }
})
