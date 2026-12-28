import assert from 'node:assert/strict'
import test from 'node:test'
import { listening } from '../server/listening.js'

function replay(t, localPreview = true) {
  const queue = []
  const calls = []
  let now = 0
  let cost = 0
  t.mock.method(performance, 'now', () => now)
  const live = listening({
    active: () => true,
    send() {},
    localPreview,
    preview: true,
    enqueue: (task) => queue.push(task),
    run(pcm, mode) {
      assert.equal(mode, 'draft')
      calls.push(pcm.length / 4800)
      now += cost
      return { text: '内容' + calls.length }
    },
  })
  return {
    calls,
    queue,
    live,
    feed(count, voiced = true) {
      for (let i = 0; i < count; i++) live.frame(Buffer.alloc(4800), voiced)
    },
    async decode(ms) {
      assert.equal(queue.length, 1)
      cost = ms
      await queue.shift()()
    },
  }
}

test('快解码在开头两次续写各提早一帧，长句仍按原间隔，新句重新采样', async (t) => {
  const r = replay(t)
  for (const frames of [5, 4, 4, 5, 5]) {
    r.feed(frames - 1)
    assert.equal(r.queue.length, 0)
    r.feed(1)
    await r.decode(300)
  }
  assert.deepEqual(r.calls, [5, 9, 13, 18, 23])
  r.live.commit(Buffer.alloc(23 * 4800), 0, 2.3)
  r.feed(5)
  await r.decode(150)
  r.live.commit(Buffer.alloc(5 * 4800), 2.3, 2.8)
  r.feed(4)
  assert.equal(r.queue.length, 0)
})

test('本机繁忙或遇到静音时不提前解码', async (t) => {
  const r = replay(t)
  r.feed(5)
  await r.decode(301)
  r.feed(4)
  assert.equal(r.queue.length, 0)
  r.feed(1)
  await r.decode(150)
  r.feed(3)
  r.feed(1, false)
  assert.equal(r.queue.length, 0)
  r.feed(1)
  await r.decode(150)
  assert.deepEqual(r.calls, [5, 10, 15])
})

test('云端辅助预览仍按原间隔', async (t) => {
  const r = replay(t, false)
  r.feed(8)
  await r.decode(100)
  r.feed(4)
  assert.equal(r.queue.length, 0)
  r.feed(1)
  await r.decode(100)
  assert.deepEqual(r.calls, [8, 13])
})
