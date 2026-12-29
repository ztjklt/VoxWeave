import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { createBackend } from '../server/backend.js'
import { createGroup2 } from '../server/visualStrategy.js'
import { accountHeader } from '../src/accountScope.js'
import { group2 } from '../src/modelGroup.js'

const base = { OPENAI_API_KEY: 'test', GEMINI_API_KEY: 'test', DEEPSEEK_API_KEY: 'test' }
const luna = 'gpt-6-luna'
const sol = 'gpt-6.2-sol'
const text = '展馆增加42本画册'
const source = {
  provider: group2, engineVersion: 2, liveReview: true, motionDirection: true,
  sessionId: 'room-4', title: '进度', previous: [], topicIndex: [], text, turns: [{ ref: 3, text }],
}
const answer = {
  label: '馆藏',
  points: [{ ref: 3, text, quote: text, visual: { word: '画册', picture: 'book', layout: 'right' } }],
}
const completed = () => Response.json({
  output: [{ content: [{ type: 'output_text', text: JSON.stringify(answer) }] }],
})
const busy = (retry) => new Response('test-upstream-detail', {
  status: 429, headers: retry ? { 'retry-after': retry } : {},
})
const origin = Date.UTC(2026, 1, 1)

for (const [parallel, header, duration] of [
  [true, '24', 24000],
  [false, new Date(origin + 37000).toUTCString(), 37000],
  [true, '', 60000],
]) {
  test('Sol HTTP 429 仅等待一次，再按期限恢复复核 ' + duration, async (t) => {
    let now = origin
    t.mock.method(Date, 'now', () => now)
    const sent = [], metered = []
    t.mock.method(globalThis, 'fetch', async (_, init) => {
      const { model } = JSON.parse(init.body)
      sent.push(model)
      return model === sol && sent.length === 2 ? busy(header) : completed()
    })
    const group = createGroup2({ ...base, meter: { add: event => metered.push(event) } })
    const input = { ...source, motionDirection: parallel }
    for (now of [origin, origin + duration - 1]) {
      const result = await group.outline(input)
      assert.equal(result.writerModel, luna)
      assert.match(result.warning, /Sol.*429/)
      assert.doesNotMatch(JSON.stringify(result), /test-upstream-detail|retryAfterMs/)
      assert.equal(result.audit.accepted.length, 1)
      if (parallel) assert.equal(result.visualCues[0].picture, 'book')
    }
    now++
    assert.equal((await group.outline(input)).writerModel, sol)
    assert.deepEqual(sent, [luna, sol, luna, luna, sol])
    assert.deepEqual(metered.filter(e => e.failed).map(e => e.model), [sol])
    assert.equal(metered.length, sent.length)
  })
}

test('并发复核成功仍可用，较短的限流响应不能覆盖较长等待', async (t) => {
  let now = origin
  t.mock.method(Date, 'now', () => now)
  const waits = []
  const group = createGroup2(base, async (_, p, { model }) => {
    if (model !== sol || waits.length >= 3) return answer
    const pending = Promise.withResolvers()
    waits.push(pending)
    return pending.promise
  })
  const jobs = [1, 2, 3].map(() => group.outline(source))
  waits[1].reject(Object.assign(Error('internal'), { rateLimited: true, retryAfterMs: 42000 }))
  assert.match((await jobs[1]).warning, /429/)
  waits[0].resolve(answer)
  assert.equal((await jobs[0]).writerModel, sol)
  now += 2000
  waits[2].reject(Object.assign(Error('internal'), { status: 429, retryAfterMs: 10000 }))
  assert.match((await jobs[2]).warning, /429/)
  now = origin + 41999
  assert.match((await group.outline(source)).warning, /429/)
  now++
  assert.equal((await group.outline(source)).writerModel, sol)
})

test('首轮限流、复核服务故障都不能错误暂停 Sol，原始错误不回传', async () => {
  let drafts = 0, reviews = 0
  const group = createGroup2(base, async (_, p, { model }) => {
    if (model === luna && drafts++ === 0) throw Object.assign(Error('test-upstream-detail'), { status: 429 })
    if (model === sol && reviews++ === 0)
      throw Object.assign(Error('test-upstream-detail'), { status: 503, transient: true })
    return answer
  })
  const input = { ...source, motionDirection: false }
  const first = await group.outline(input)
  assert.equal(first.writerFallback, true)
  assert.match(first.warning, /429/)
  assert.doesNotMatch(first.warning, /Sol|test-upstream-detail/)
  const next = await group.outline(input)
  assert.equal(next.writerModel, luna)
  assert.match(next.warning, /复核未完成/)
  assert.doesNotMatch(JSON.stringify(next), /429|test-upstream-detail/)
  assert.equal((await group.outline(input)).writerModel, sol)
  assert.equal(reviews, 2)
})

// Exercise the real protocol, including version checks and a temporary
// replacement, with an in-memory request stream and no listening socket.
test('换号隔离既有限流与迟到响应，旧版本不可发出复核或重置等待', async (t) => {
  const server = new EventEmitter()
  const handler = await createBackend(server, { base, test: true })
  t.after(() => server.emit('close'))
  const entered = Promise.withResolvers(), delayed = Promise.withResolvers()
  const sent = []
  let reviews = 0
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === 'http://127.0.0.1:11434/api/tags') return Response.json({ models: [] })
    const { model } = JSON.parse(init.body)
    sent.push(model)
    if (model === sol) {
      if (++reviews === 1) return busy('300')
      if (reviews === 2) {
        entered.resolve()
        return delayed.promise
      }
    }
    return completed()
  })
  async function post(path, input, version) {
    const host = '127.0.0.1:35000'
    const req = Object.assign(Readable.from([JSON.stringify(input)]), {
      method: 'POST', url: '/' + path,
      headers: { host, origin: 'http://' + host, 'content-type': 'application/json', [accountHeader]: version },
    })
    let body
    const res = { setHeader() {}, end(raw) { body = JSON.parse(raw) } }
    await handler(req, res)
    return { status: res.statusCode, body }
  }
  const save = (provider, secret) => post('credentials', { provider, action: 'save', secret, persist: false })
  assert.match((await post('outline', source)).body.warning, /429/)
  assert.equal((await post('resetReviewLimit', source)).status, 400)
  assert.equal((await save('openai', 'bad')).status, 400)
  const other = (await save('gemini', 'temporary-other')).body.accountVersion
  assert.match((await post('outline', source, other)).body.warning, /429/)
  assert.deepEqual(sent, [luna, sol, luna])
  const second = (await save('openai', 'temporary-next')).body.accountVersion
  assert.equal((await post('outline', source, other)).status, 409)
  const pending = post('outline', source, second)
  const started = await Promise.race([entered.promise.then(() => true), pending.then(() => false)])
  assert.equal(started, true, '新账号没有独立请求')
  const third = (await post('credentials', { action: 'remove', provider: 'openai' })).body.accountVersion
  delayed.resolve(busy('40'))
  const stale = await pending
  assert.equal(stale.status, 409)
  assert.equal(stale.body.outline, undefined)
  const current = await post('outline', source, third)
  assert.equal(current.status, 200)
  assert.equal(current.body.writerModel, sol)
  assert.deepEqual(sent, [luna, sol, luna, luna, sol, luna, sol])
})
