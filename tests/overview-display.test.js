import test from 'node:test'
import assert from 'node:assert/strict'
import { observeOverview } from '../src/motion/overviewDisplay.js'

function scene(desktop) {
  const resize = new Set(), page = new Set(), observers = new Set(), moves = new Set()
  const timers = new Map(), intervals = new Map()
  let serial = 0
  const events = listeners => ({
    addEventListener: (name, fn) => { assert.equal(name, 'resize'); listeners.add(fn) },
    removeEventListener: (name, fn) => { assert.equal(name, 'resize'); listeners.delete(fn) },
  })
  const host = {
    ...events(resize),
    screenX: 0, screenY: 0, devicePixelRatio: 1,
    visualViewport: { ...events(page), scale: 1 },
    ResizeObserver: class {
      constructor(fn) { this.fn = fn }
      observe(element) { this.element = element; observers.add(this) }
      disconnect() { observers.delete(this) }
    },
    setTimeout(fn, delay) {
      assert.equal(delay, 80)
      timers.set(++serial, fn)
      return serial
    },
    clearTimeout(id) { timers.delete(id) },
    setInterval(fn, delay) {
      assert.equal(delay, 400)
      intervals.set(++serial, fn)
      return serial
    },
    clearInterval(id) { intervals.delete(id) },
    zhiyuDisplay: desktop ? { subscribe(fn) { moves.add(fn); return () => moves.delete(fn) } } : undefined,
  }
  function viewport() {
    return { ownerDocument: { defaultView: host }, isConnected: true, clientWidth: 960, clientHeight: 640 }
  }
  return {
    host, viewport, observers, counts: () => [observers.size, resize.size, page.size, intervals.size, moves.size, timers.size],
    resize() { for (const fn of resize) fn() },
    page() { for (const fn of page) fn() },
    move() { for (const fn of moves) fn() },
    tick() { for (const fn of intervals.values()) fn() },
    flush() {
      for (const [key, fn] of [...timers]) { timers.delete(key); fn() }
    },
  }
}

for (const desktop of [true, false]) {
  for (const count of [1, 2, 80, 495]) {
    test((desktop ? '桌面' : '网页') + '同一视口的 ' + count + ' 个标记只订阅一次，撤下后不再绘制', () => {
      const s = scene(desktop), v = s.viewport(), seen = []
      const stop = Array.from({length: count}, (_, i) => observeOverview(v, () => seen.push(i)))
      const live = [1, 1, 1, Number(!desktop), Number(desktop), 0]
      assert.deepEqual(s.counts(), live)
      if (desktop) s.move()
      else { s.host.screenX += 100; s.tick() }
      s.flush()
      assert.deepEqual(seen, Array.from({length: count}, (_, i) => i))
      seen.length = 0
      for (let i = 0; i < 50; i++) {
        v.clientWidth++
        s.resize()
        s.move()
        s.tick()
      }
      assert.equal(s.counts().at(-1), 1)
      stop[0]()
      const off = observeOverview(v, () => seen.push('new'))
      stop[0]()
      s.flush()
      assert.deepEqual(seen, Array.from({length: count - 1}, (_, i) => i + 1))
      assert.deepEqual(s.counts(), live)
      seen.length = 0
      s.host.visualViewport.scale = 1.2
      s.page()
      off()
      for (const detach of stop) detach()
      assert.deepEqual(s.counts(), [0, 0, 0, 0, 0, 0])
      s.move(); s.tick(); s.flush()
      assert.deepEqual(seen, [])
    })
  }
  test((desktop ? '桌面' : '网页') + '多视口独立，断开、隐藏、零宽和无变化不能误画', () => {
    const s = scene(desktop), a = s.viewport(), b = s.viewport(), seen = []
    const first = observeOverview(a, () => seen.push(1))
    const second = observeOverview(b, () => seen.push(2))
    assert.equal(s.observers.size, 2)
    s.resize(); s.page(); s.tick(); s.flush()
    assert.deepEqual(seen, [])
    a.isConnected = false
    s.host.devicePixelRatio = 1.75
    s.resize(); s.flush()
    assert.deepEqual(seen, [2])
    b.clientWidth = 0
    s.resize(); s.flush()
    assert.deepEqual(seen, [2])
    first()
    assert.equal(s.observers.size, 1)
    b.clientWidth = 1024
    for (const observer of s.observers) observer.fn()
    s.flush()
    assert.deepEqual(seen, [2, 2])
    second()
    assert.deepEqual(s.counts(), [0, 0, 0, 0, 0, 0])
  })
}

test('桌面不读取位置，普通页面的低频探测不反复强制测量布局', () => {
  for (const desktop of [true, false]) {
    const s = scene(desktop), v = s.viewport()
    let reads = 0
    if (desktop) Object.defineProperty(s.host, 'screenX', { get() { throw Error('unexpected position read') } })
    Object.defineProperty(v, 'clientWidth', { get() { reads++; return 1024 } })
    let count = 0
    const off = observeOverview(v, () => { count++ })
    for (let i = 0; i < 100; i++) s.tick()
    assert.equal(reads, 1)
    assert.equal(count, 0)
    if (desktop) s.move()
    else { s.host.devicePixelRatio = 2; s.tick() }
    s.flush()
    assert.equal(count, 1)
    off()
  }
})
