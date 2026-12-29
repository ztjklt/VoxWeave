import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { setTimeout as pause } from 'node:timers/promises'
import observeDisplay from '../desktop/display.cjs'

function fixture() {
  const screen = new EventEmitter()
  const win = new EventEmitter()
  const log = []
  const target = 'http://127.0.0.1:3000/#project-abc'
  let url = target, closed = false
  win.isDestroyed = () => closed
  win.webContents = {
    send: (...args) => log.push(args),
    isDestroyed: () => closed,
    getURL: () => url,
  }
  observeDisplay(win, screen, target)
  return {
    win, screen, log, target,
    navigate(next) { url = next },
    close() { closed = true; win.emit('closed') },
  }
}

test('跨屏通知仅向原窗口发空事件，合并高频事件，销毁时取消尾发', async () => {
  const { screen, win, log, close } = fixture()
  win.emit('move', { x: 17 })
  for (let i = 0; i < 10; i++) screen.emit('display-metrics-changed', {}, { id: i })
  assert.deepEqual(log, [['zhiyu-display-change']])
  await pause(60)
  assert.deepEqual(log, [['zhiyu-display-change'], ['zhiyu-display-change']])
  win.emit('moved')
  close()
  assert.equal(screen.listenerCount('display-metrics-changed'), 0)
  assert.equal(win.listenerCount('move'), 0)
  await pause(60)
  assert.equal(log.length, 2)
})

test('不向其他投影或导航后的页面通知，等候中的尾发也要核验', async () => {
  const { screen, win, log, target, navigate, close } = fixture()
  for (const dest of ['', 'about:blank', target + 'def', target.replace('3000', '3001')]) {
    navigate(dest)
    win.emit('move')
    screen.emit('display-added')
  }
  assert.equal(log.length, 0)
  navigate(target)
  win.emit('move')
  win.emit('moved')
  navigate('about:blank')
  await pause(60)
  assert.deepEqual(log, [['zhiyu-display-change']])
  close()
})

test('两端仅主框可订阅，投影无讲者命令。无标记时无 IPC 订阅', () => {
  for (const audience of [true, false]) for (const main of [true, false]) {
    const src = readFileSync(audience ? 'desktop/display-preload.cjs' : 'desktop/preload.cjs', 'utf8')
    const ipcRenderer = new EventEmitter()
    const log = [], exposed = {}
    const contextBridge = { exposeInMainWorld: (name, value) => { exposed[name] = value } }
    runInNewContext(src, {
      process: { isMainFrame: main, argv: [] },
      require: name => { assert.equal(name, 'electron'); return { ipcRenderer, contextBridge } },
    })
    assert.equal(Boolean(exposed.zhiyu), !audience)
    assert.equal(Boolean(exposed.zhiyuDisplay), main)
    const channel = 'zhiyu-display-change'
    assert.equal(ipcRenderer.listenerCount(channel), 0)
    if (main) {
      assert.deepEqual(Object.keys(exposed.zhiyuDisplay), ['subscribe'])
      assert.equal(exposed.zhiyuDisplay.subscribe(null), undefined)
      const a = exposed.zhiyuDisplay.subscribe((...args) => log.push(args))
      const b = exposed.zhiyuDisplay.subscribe((...args) => log.push(args))
      assert.equal(ipcRenderer.listenerCount(channel), 1)
      ipcRenderer.emit(channel, { sender: 1 }, { x: 31 })
      assert.deepEqual(log, [[], []])
      a(); a()
      assert.equal(ipcRenderer.listenerCount(channel), 1)
      b()
    }
    assert.equal(ipcRenderer.listenerCount(channel), 0)
  }
})
