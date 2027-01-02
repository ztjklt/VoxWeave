import test from 'node:test'
import assert from 'node:assert/strict'
import { observeArchive } from '../src/archivePublication.js'
import { archiveChanged, watchArchive } from '../src/archiveSignal.js'

const pending = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const next = () => new Promise(resolve => setImmediate(resolve))

test('已有存档首次核对和投影重连之前只允许黑屏，只有新连接可恢复', async t => {
  const owner = { id: 'a', observed: {} }
  const reasons = []
  let gate = pending()
  const monitor = observeArchive(owner, () => owner, value => reasons.push(value), () => gate.promise)
  t.after(() => monitor.close())
  assert.equal(monitor.blocked(), true)
  gate.resolve('')
  assert.equal(await monitor.ready, true)
  assert.equal(monitor.blocked(), false)
  gate = pending()
  const old = monitor.reconnect()
  const current = monitor.reconnect()
  assert.equal(monitor.blocked(), true)
  gate.resolve('')
  assert.equal(await old, false)
  assert.equal(await current, true)
  assert.equal(monitor.blocked(), false)
  assert.deepEqual(reasons, [''])
})

test('普通写入保持直播，核对期间的后续撤回不会被慢查询掩盖', async t => {
  const owner = { id: 'a', observed: null }
  const reasons = []
  let gate = pending(), count = 0
  const monitor = observeArchive(owner, () => owner, value => reasons.push(value), () => {
    count++
    return gate.promise
  })
  t.after(() => monitor.close())
  assert.equal(await monitor.ready, true)
  assert.equal(count, 0)
  owner.observed = {}
  archiveChanged('a', owner)
  await next()
  assert.equal(count, 0)
  archiveChanged('a')
  await next()
  assert.equal(count, 1)
  assert.equal(monitor.blocked(), false)
  archiveChanged('a')
  gate.resolve('')
  gate = pending()
  await next()
  assert.equal(count, 2)
  gate.resolve('restricted')
  await next()
  assert.equal(monitor.blocked(), true)
  assert.deepEqual(reasons, ['', 'restricted'])
  owner.id = 'copy'
  gate = pending()
  gate.resolve('')
  assert.equal(await monitor.reconnect(), false)
  assert.equal(monitor.blocked(), true)
})

test('本机先提交成功，迟到的旧查询与异常均不能盖掉当前同场新稿', async t => {
  for (const fail of [false, true]) {
    const owner = { id: 'a', observed: {} }
    const reasons = []
    const gate = pending()
    let calls = 0
    const monitor = observeArchive(owner, () => owner, value => reasons.push(value), () =>
      ++calls === 1 ? gate.promise : '')
    t.after(() => monitor.close())
    await next()
    owner.observed = {}
    if (fail) gate.reject(Error('old'))
    else gate.resolve('restricted')
    assert.equal(await monitor.ready, true)
    assert.equal(calls, 2)
    assert.deepEqual(reasons, [''])
    assert.equal(monitor.blocked(), false)
    monitor.close()
  }
})

test('返回首页后再次打开同 ID 也有独立核对，旧读取和旧广播失效', async () => {
  const first = { id: 'a', observed: {} }
  let current = first
  const previous = [], gate = pending()
  const old = observeArchive(first, () => current, value => previous.push(value), () => gate.promise)
  await next()
  old.close()
  current = { id: 'a', observed: {} }
  const reasons = []
  let issue = 'deleted'
  const now = observeArchive(current, () => current, value => reasons.push(value), () => issue)
  assert.equal(await now.ready, false)
  gate.resolve('')
  assert.equal(await old.ready, false)
  assert.deepEqual(previous, [])
  issue = ''
  archiveChanged('a', first)
  assert.equal(await now.reconnect(), false)
  assert.deepEqual(reasons, ['deleted'])
  now.close()
})

test('存档暂时不可访问可再次核对，撤权后不允许旧页面主动重连', async t => {
  const owner = { id: 'a', observed: {} }, reasons = []
  let read = () => { throw Error('busy') }
  const monitor = observeArchive(owner, () => owner, value => reasons.push(value), () => read())
  t.after(() => monitor.close())
  assert.equal(await monitor.ready, false)
  assert.equal(monitor.blocked(), true)
  read = () => ''
  assert.equal(await monitor.verify(), true)
  read = () => 'incomplete'
  assert.equal(await monitor.verify(), false)
  read = () => ''
  assert.equal(await monitor.reconnect(), false)
  assert.deepEqual(reasons, ['unavailable', '', 'incomplete'])
})

test('仅用无内容的提示唤醒同一存档，未核对的消息无权改写或发布', () => {
  const win = new EventTarget()
  const sent = [], owner = { id: 'fresh' }
  let checks = 0, active
  win.document = new EventTarget()
  win.BroadcastChannel = class {
    constructor() { active = this }
    postMessage(data) { sent.push(data) }
    close() {}
  }
  const stop = watchArchive(owner, () => checks++, win)
  try {
    archiveChanged(owner.id, owner, win)
    assert.deepEqual(sent, ['check'])
    assert.equal(checks, 0)
    active.onmessage({ data: { action: 'release', id: owner.id } })
    assert.equal(checks, 0)
    active.onmessage({ data: 'check' })
    assert.equal(checks, 1)
    archiveChanged('old', null, win)
    assert.equal(checks, 1)
    win.document.dispatchEvent(new Event('resume'))
    assert.equal(checks, 2)
  } finally {
    stop()
  }
  win.dispatchEvent(new Event('focus'))
  assert.equal(checks, 2)
})
