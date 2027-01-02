import test from 'node:test'
import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import { liveDeepOutline } from '../server/providers.js'
import { makeMeter } from '../server/usage.js'
import { withinDeadline, timedOutline, draftRecovery, checkDraftDelivery, recoveryNotice, outlineFailure } from '../src/liveRecovery.js'
import { mockCredential } from './fixtures/privacy.js'

const text = '城南的自行车道年底建成。'
const input = {
  title: '路网', text, turns: [{ ref: 0, text }], topicIndex: [], engineVersion: 2,
  provider: 'deepseek', liveDraft: true, singleAttempt: true, previous: [],
}
const ignored = () => new Promise(() => {})

for (const phase of ['fetch', 'body']) test(phase + ' ignoring abort cannot hold the next draft or settle twice', async t => {
  const meter = makeMeter(null)
  const env = { DEEPSEEK_API_KEY: mockCredential(), textTimeoutMs: 25, meter }
  let dispatches = 0, aborts = 0, release
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    ++dispatches
    options.signal.addEventListener('abort', () => ++aborts)
    assert.doesNotMatch(options.body, /singleAttempt|liveDraft|draftSignal/)
    if (dispatches > 1) return Response.json({
      choices: [{ message: { content: JSON.stringify({ label: '车道', points: [text] }) } }],
      usage: { prompt_tokens: 50, completion_tokens: 10 },
    })
    const late = new Promise(resolve => { release = resolve })
    return phase === 'fetch' ? late : { ok: true, json: () => late }
  })
  const old = await liveDeepOutline(env, input)
  assert.equal(old.writerFallback, true)
  assert.equal(old.draftTimeout, true)
  assert.match(old.warning, /超时/)
  assert.equal(dispatches, 1)
  assert.equal(aborts, 1)
  const newer = await liveDeepOutline(env, input)
  assert.equal(newer.draftTimeout, undefined)
  assert.equal(dispatches, 2)
  assert.equal(aborts, 1)
  release(Response.json({}))
  await new Promise(resolve => setImmediate(resolve))
  const state = meter.report().providers.deepseek
  assert.deepEqual([state.calls, state.failed, state.missing, state.unpriced, state.tokens], [2, 1, 1, 1, 60])
})

test('cancellation before dispatch never consumes an attempt', async t => {
  const vault = new AbortController()
  vault.abort()
  const meter = makeMeter(null)
  const send = t.mock.method(globalThis, 'fetch', ignored)
  await assert.rejects(liveDeepOutline({
    draftSignal: vault.signal, DEEPSEEK_API_KEY: mockCredential(), meter,
  }, input), { name: 'AbortError' })
  assert.equal(send.mock.callCount(), 0)
  assert.equal(meter.report().providers.deepseek.calls, 0)
})

test('disconnect during body read unblocks, ignores late rejection and removes listeners', async () => {
  const parent = new AbortController()
  let child, late
  const job = withinDeadline(1500, signal => {
    child = signal
    return new Promise((_, reject) => { late = reject })
  }, parent.signal)
  parent.abort()
  await assert.rejects(job, { name: 'AbortError' })
  late(Error('already obsolete'))
  assert.equal(child.aborted, true)
  assert.equal(getEventListeners(parent.signal, 'abort').length, 0)
  assert.equal(await withinDeadline(10, () => 7), 7)
  await assert.rejects(withinDeadline(20, () => { throw Error('input') }), /input/)
})

test('the local request including credential lookup has an independent deadline', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const sent = []
  const slow = timedOutline((...args) => { sent.push(args); return ignored() }, { provider: 'deepseek' }, true)
  assert.equal(sent.length, 1)
  const [method, body, signal] = sent[0]
  assert.equal(method, 'outline')
  assert.deepEqual(body, { provider: 'deepseek', singleAttempt: true, liveDraft: true })
  t.mock.timers.tick(7499)
  assert.equal(signal.aborted, false)
  t.mock.timers.tick(1)
  await assert.rejects(slow, { name: 'TimeoutError' })
  assert.equal(signal.aborted, true)
  for (const [provider, live] of [['deepseek', false], ['qwen', true], ['openai', true]]) {
    const result = await timedOutline((...args) => args, { provider }, live)
    assert.deepEqual(result, ['outline', { provider }])
  }
})

test('temporary local mode requires two timeouts, is scoped, expires and resets', () => {
  let now = 0
  const lane = draftRecovery(() => now)
  assert.equal(lane.timeout('one'), false)
  lane.reset()
  assert.equal(lane.timeout('one'), false)
  assert.equal(lane.timeout('two'), false)
  assert.equal(lane.timeout('two'), true)
  assert.equal(lane.active('one'), false)
  now = 11999
  assert.equal(lane.active('two'), true)
  now++
  assert.equal(lane.active('two'), false)
  lane.timeout('two')
  lane.reset()
  assert.equal(lane.active('two'), false)
})

test('连续服务异常只影响当前场，临时摘录不发定时探测，成功后重算', () => {
  let time = 0
  const lane = draftRecovery(() => time)
  assert.equal(lane.fail('a', Error('陈旧回复 429')), undefined)
  assert.equal(lane.fail('a', { status: 502 }), undefined)
  assert.equal(lane.fail('b', { status: 502 }), undefined)
  assert.deepEqual(lane.fail('b', { name: 'TimeoutError' }), { seconds: 12 })
  assert.equal(lane.active('a'), false)
  time = 11999
  assert.ok(lane.active('b'))
  time++
  assert.equal(lane.active('b'), false)
  for (const delay of [24, 48, 60, 60]) {
    assert.deepEqual(lane.fail('b', new TypeError('Failed to fetch')), { seconds: delay })
    time += delay * 1000
  }
  lane.reset()
  assert.equal(lane.fail('b', { status: 503 }), undefined)
  assert.equal(lane.active('b'), false)
})

test('收到限流遵从服务端较长等待，过长等待和授权问题应暂停至手动确认', () => {
  let time = 0
  const lane = draftRecovery(() => time)
  const rate = { status: 429, retryAfterMs: 17777 }
  assert.deepEqual(lane.fail('a', rate, true), { seconds: 18 })
  time = 17776
  assert.ok(lane.active('a'))
  time++
  assert.equal(lane.active('a'), false)
  for (const issue of [
    { status: 429, retryAfterMs: 120001 }, { status: 401 }, { status: 403 }, { status: 402 },
    { obstacle: 'unknown-limit' }, { obstacle: 'funds' }, { obstacle: 'access' },
  ]) assert.deepEqual(lane.fail('a', issue, true), { pause: true })
  for (const invalid of [undefined, NaN, Infinity, -4, '105000']) {
    lane.reset()
    assert.deepEqual(lane.fail('a', { ...rate, retryAfterMs: invalid }, true), { seconds: 12 })
  }
})

test('两种桌面版本的实时提炼故障都只调用一次，拒绝详情不会进入通知', async t => {
  let refusal
  const send = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.doesNotMatch(options.body, /liveDraft|draftObstacle|singleAttempt/)
    return Response.json({ error: { code: refusal.code, message: 'internal-only' } }, {
      status: refusal.status, ...(refusal.headers && { headers: refusal.headers }),
    })
  })
  let count = 0
  for (const trialDraft of [false, true]) for (const [status, code, expected, waiting] of [
    [429, 'insufficient_quota', 'funds'], [429, 'unknown', 'unknown-limit'],
    [429, 'rate_limit_exceeded', 'rate', true], [401, '', 'access'], [402, '', 'funds'],
    [403, '', 'access'], [503, '', 'outage'], [504, '', 'timeout'],
  ]) {
    refusal = { status, code, ...(waiting && { headers: { 'retry-after': '32' } }) }
    const result = await liveDeepOutline({ DEEPSEEK_API_KEY: mockCredential(), trialDraft }, input)
    assert.equal(send.mock.callCount(), ++count)
    assert.equal(result.writerFallback, true)
    assert.equal(result.draftObstacle, expected)
    assert.equal(result.retryAfterMs, waiting ? 32000 : undefined)
    assert.doesNotMatch(JSON.stringify(result), /internal-only|organization_usage_limit_exceeded/)
    assert.throws(() => checkDraftDelivery(result), error => {
      const why = outlineFailure(error.message, true)
      const action = draftRecovery().fail('a', error, true)
      const detail = recoveryNotice(why, action, true)
      assert.doesNotMatch(detail, /internal-only|organization_usage_limit_exceeded/)
      if (waiting) assert.match(detail, /32 秒/)
      if (['access', 'funds', 'unknown-limit'].includes(expected))
        assert.match(detail, /手动恢复/)
      return true
    })
  }
  assert.equal(checkDraftDelivery({ warning: '不完整', outline: [] }), undefined)
})

test('限流指定的等待在同一场仍可查询，未到期的单条重试与手动恢复共用剩余时间', () => {
  let time = 123
  const lane = draftRecovery(() => time)
  for (const seconds of [17, 150]) {
    const action = lane.fail('live', { status: 429, retryAfterMs: seconds * 1000 }, true)
    assert.deepEqual(action, seconds === 17 ? { seconds } : { pause: true })
    assert.equal(lane.retryDelay('live'), seconds)
    assert.equal(lane.retryDelay('other'), 0)
    time += seconds * 1000 - 1
    assert.equal(lane.retryDelay('live'), 1)
    time++
    assert.equal(lane.retryDelay('live'), 0)
  }
})

test('非整毫秒开计仍准确提示限流秒数，最后不足一秒不提前放行', () => {
  for (const start of [1250.01, 1371.005, 7835.226, 0.371]) {
    let time = start
    const lane = draftRecovery(() => time)
    assert.deepEqual(lane.fail('live', { status: 429, retryAfterMs: 32000 }, true), { seconds: 32 })
    assert.equal(lane.retryDelay('live'), 32)
    time = start + 31999.999
    assert.equal(lane.retryDelay('live'), 1)
    assert.equal(lane.active('live'), true)
    time = start + 32000
    assert.equal(lane.retryDelay('live'), 0)
    assert.equal(lane.active('live'), false)
  }
})
