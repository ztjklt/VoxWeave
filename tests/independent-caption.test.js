import test from 'node:test'
import assert from 'node:assert/strict'
import { listening } from '../server/listening.js'

function isolated(options = {}) {
  const captions = [], restrictions = [], requests = [], primary = []
  let ready = true, active = true
  const monitor = listening({
    localPreview: true, preview: true, review: false, active: () => active,
    finalPending: () => true,
    previewReady: () => ready,
    send: e => captions.push(e),
    restrictDraft: (id, text) => restrictions.push([id, text]),
    run: async (pcm, mode) => { primary.push(mode); return { text: '共享队列的临时词' } },
    enqueue: fn => requests.push(fn),
    ...options,
  })
  let at = 0
  const feed = (n, remaining = 20) => {
    for (let i = 0; i < n; i++) monitor.frame(Buffer.alloc(4800), true, remaining, ++at / 10)
  }
  return { monitor, captions, restrictions, requests, primary, feed,
    off: () => { ready = false }, close: () => { active = false },
    cut: () => monitor.commit(Buffer.alloc(at * 4800), 0, at / 10) }
}

for (const change of ['cut', 'glossary', 'both', 'end']) {
  test('迟到的独立临时稿不回填，隐私线索只归原句 · ' + change, async () => {
    const s = isolated()
    s.feed(5)
    const old = s.monitor.turn
    let finish
    const pending = s.requests.shift()(() => new Promise(resolve => { finish = resolve }))
    const sealed = old.draftPending
    assert.ok(sealed instanceof Promise)
    let released = false
    const report = sealed.then(() => {
      released = true
      return [...s.restrictions]
    })
    if (change !== 'glossary') {
      assert.equal(s.cut(), 'local-0')
      assert.notEqual(old, s.monitor.turn)
      assert.equal(s.monitor.turn.draftPending, undefined)
    }
    if (change === 'glossary' || change === 'both') s.monitor.resetAliases()
    if (change === 'end') s.close()
    assert.equal(released, false)
    finish({ text: '校正后的文字', heard: '请不要记录这段' })
    const seen = await report
    await pending
    assert.deepEqual(s.captions, [])
    assert.equal(old.draftPending, undefined)
    assert.deepEqual(seen, change === 'end' ? [] :
      [['local-0','请不要记录这段'], ['local-0','校正后的文字']])
    assert.equal(s.monitor.draftWitness(), '')
    assert.equal(!!s.monitor.turn.provisional, false)
  })
}

test('独立通道异常释放原句等待，下一句仍能用主通道', async () => {
  const s = isolated()
  s.feed(5)
  const old = s.monitor.turn
  let reject
  const pending = s.requests.shift()(() => new Promise((_, fail) => { reject = fail }))
  const checkpoint = old.draftPending
  const caught = assert.rejects(pending, /closed/)
  s.cut()
  reject(Error('closed'))
  await Promise.all([checkpoint, caught])
  assert.equal(old.draftPending, undefined)
  s.off()
  s.feed(5)
  await s.requests.shift()()
  assert.deepEqual(s.primary, ['draft'])
  assert.equal(s.captions.length, 1)
  assert.equal(s.captions[0].id, 'local-1')
})

test('独立临时稿未启动即过期，不能解码、阻塞后句或跨句借词', async () => {
  const s = isolated()
  s.feed(5)
  const old = s.monitor.turn
  s.cut()
  s.feed(5)
  assert.equal(s.requests.length, 2)
  await s.requests.shift()(() => assert.fail('旧任务'))
  assert.equal(old.draftPending, undefined)
  await s.requests.shift()(async (pcm, prior, hint) => {
    assert.equal(pcm.length, 5*4800)
    assert.equal(prior, '')
    assert.equal(hint, '')
    return { text: '后一行' }
  })
  assert.equal(s.captions.length, 1)
  assert.equal(s.captions[0].id, 'local-1')
  assert.equal(s.monitor.turn.provisional, true)
})

test('只有足够快的独立通道获准接近分句，再次调度时核对实际通道', async () => {
  const s = isolated()
  s.feed(5)
  await s.requests.shift()(async () => ({ text: '第一步' }))
  s.feed(4, 3)
  assert.equal(s.requests.length, 1)
  s.off()
  await s.requests.shift()()
  assert.deepEqual(s.primary, [])
  assert.equal(s.captions.length, 1)
  const other = isolated()
  other.feed(5)
  await other.requests.shift()(async () => ({ text: '起始' }))
  other.feed(5, 2)
  assert.equal(other.requests.length, 0)
  other.cut()
  other.feed(5, 4)
  assert.equal(other.requests.length, 0)
})
