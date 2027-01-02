import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { revealSlot } from '../src/fieldSlotReveal.js'

function fixture() {
  const doc = new EventTarget(), win = new EventTarget(), media = new EventTarget()
  const root = { dataset: { motion: 'true' } }
  const out = { starts: 0, cancelled: 0, released: 0 }
  const effect = Object.assign(new EventTarget(), { cancel: () => ++out.cancelled })
  Object.assign(doc, { defaultView: win, visibilityState: 'visible' })
  media.matches = true
  Object.assign(win, {
    navigator: { onLine: true }, matchMedia: () => media,
    MutationObserver: class {
      constructor(fn) { out.interrupt = fn }
      observe() {}
      disconnect() { out.released++ }
    },
  })
  const wash = {
    isConnected: true, ownerDocument: doc,
    parentElement: {
      closest: s => s === '.field-root' ? root : s.includes('[hidden]') && out.blocked,
      checkVisibility: () => !out.invisible,
    },
    animate(frames, options) {
      out.starts++
      assert.deepEqual(frames, [{ opacity: 0.94 }, { opacity: 0 }])
      assert.equal(options.iterations, 1)
      assert.equal(options.duration, 180)
      return effect
    },
  }
  return { doc, win, root, media, wash, effect, out }
}

test('静态、断连、隐藏、遮挡、减弱动态和无动画接口均直接显示终态', () => {
  for (const quiet of [
    f => { f.root.dataset.motion = 'false' }, f => { f.wash.isConnected = false },
    f => { f.doc.hidden = true }, f => { f.doc.visibilityState = 'prerender' },
    f => { f.win.navigator.onLine = false }, f => { f.media.matches = false },
    f => { f.out.invisible = true }, f => { f.out.blocked = true },
    f => { f.wash.animate = undefined },
  ]) {
    const f = fixture()
    quiet(f)
    assert.equal(revealSlot(f.wash), undefined)
    assert.equal(f.out.starts, 0)
  }
})

test('只动纹样一次，结束、撤下或中断均释放监听，再次可见不补放', () => {
  for (const [target, event] of [['doc', 'visibilitychange'], ['win', 'pagehide'], ['win', 'offline'],
    ['media', 'change'], ['effect', 'cancel'], ['effect', 'finish'], ['root'], ['unmount']]) {
    const f = fixture()
    const stop = revealSlot(f.wash)
    if (event) f[target].dispatchEvent(new Event(event))
    else if (target === 'root') f.out.interrupt()
    else stop()
    assert.equal(f.out.released, 1)
    f.doc.dispatchEvent(new Event('visibilitychange'))
    stop()
    assert.equal(f.out.cancelled, 1)
    assert.equal(f.out.starts, 1)
  }
})

test('槽位尺寸和读回结构保留，图、署名无渐隐，等待不画具象物或进度', () => {
  const read = f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8')
  const css = read('fieldArtSlot.css'), jsx = read('FieldArtSlot.jsx')
  assert.match(css, /flex: 0 0 208px;[\s\S]*?height: 170px;/u)
  assert.match(css, /object-fit: contain;/u)
  assert.match(css, /field-slot-paper\[data-loaded\] \.field-slot-wash\s*\{\s*opacity: 0/u)
  assert.doesNotMatch(css, /transition:|animation:|transform:|line-clamp|object-fit: cover/u)
  assert.match(jsx, /className="field-slot-print"[\s\S]*?<img[\s\S]*?title=\{credit\}/u)
  assert.match(jsx, /hasPixels\(e\.currentTarget\)/u)
  assert.doesNotMatch(jsx, /<circle|<animate|spinner|progressbar|匹配实景|绘制中|实景照片/u)
})
