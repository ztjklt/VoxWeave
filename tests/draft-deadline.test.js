import test from 'node:test'
import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import { liveDeepOutline } from '../server/providers.js'
import { makeMeter } from '../server/usage.js'
import { withinDeadline, timedOutline, draftRecovery } from '../src/liveRecovery.js'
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
