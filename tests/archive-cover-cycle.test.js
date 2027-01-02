import test from 'node:test'
import assert from 'node:assert/strict'
import { coverForWrite } from '../src/archiveCurtain.js'

function clock() {
  let id = 0
  const pending = new Map()
  return {
    requestAnimationFrame(f) { pending.set(++id, f); return id },
    cancelAnimationFrame(id) { pending.delete(id) },
    step() {
      for (const [key, f] of [...pending]) {
        pending.delete(key)
        f()
      }
    },
    count: () => pending.size,
  }
}

test('撤权 · 双窗确认后到达下一次绘制机会才释放写权限', async () => {
  const win = clock(), gate = new AbortController()
  const log = []
  let confirm
  const receipt = new Promise(done => { confirm = done })
  const job = coverForWrite(async (mask, signal) => {
    mask()
    assert.equal(signal, gate.signal)
    await receipt
    log.push('confirmed')
    return true
  }, () => log.push('hidden'), gate.signal, win).then(() => log.push('commit'))
  win.step()
  assert.deepEqual(log, ['hidden'])
  confirm()
  await new Promise(done => setImmediate(done))
  win.step()
  await new Promise(done => setImmediate(done))
  assert.deepEqual(log, ['hidden', 'confirmed'])
  win.step()
  await job
  assert.deepEqual(log, ['hidden', 'confirmed', 'commit'])
  assert.equal(win.count(), 0)
})

test('撤权 · 接收确认后关闭仍会中止，未展示的普通存档无绘制等待', async () => {
  const win = clock(), gate = new AbortController()
  await coverForWrite(() => false, () => {}, gate.signal, win)
  assert.equal(win.count(), 0)
  const job = coverForWrite(() => true, () => {}, gate.signal, win)
  await new Promise(done => setImmediate(done))
  assert.equal(win.count(), 1)
  gate.abort()
  await assert.rejects(job, { name: 'AbortError' })
  assert.equal(win.count(), 0)
})
