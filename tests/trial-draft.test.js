import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { createBackend } from '../server/backend.js'
import { draftParts, liveDeepOutline } from '../server/providers.js'
import { timedOutline, outlineFailure } from '../src/liveRecovery.js'
import { createShadow } from '../src/engine/adapters.js'
import { judgeTurn } from '../src/engine/liveTurns.js'
import {
  microphoneBatch, canResumeMicrophone, trialExcerpt, trialReviewSession, privateWithdrawal,
} from '../src/trialDraft.js'
import { mockCredential } from './fixtures/privacy.js'

const providerMarker = mockCredential()

const text = '城南的自行车道年底建成。'
const body = {
  title: '路网', provider: 'deepseek', engineVersion: 2, liveDraft: true,
  turns: [{ ref: 0, text }], topicIndex: [], previous: [], text,
}
const answer = { label: '自行车道', points: [{ ref: 0, quote: text, text: text.slice(0, -1) }] }
const trial = { DEEPSEEK_API_KEY: providerMarker, trialDraft: true }
const hang = () => new Promise(() => {})
const settle = () => new Promise(resolve => setImmediate(resolve))

test('试用版讲者端等待 15 秒，超时释放下一段，无视不响应取消的迟到结果', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const pending = []
  const call = (route, input, signal) => new Promise(resolve => pending.push({ route, input, signal, resolve }))
  const slow = timedOutline(call, body, true, true)
  assert.equal(pending[0].input.singleAttempt, true)
  assert.equal(pending[0].route, 'outline')
  t.mock.timers.tick(14999)
  assert.equal(pending[0].signal.aborted, false)
  t.mock.timers.tick(1)
  await assert.rejects(slow, { name: 'TimeoutError' })
  assert.equal(pending[0].signal.aborted, true)
  const next = timedOutline(call, body, true, true)
  t.mock.timers.tick(11000)
  pending[0].resolve('stale')
  pending[1].resolve('new')
  assert.equal(await next, 'new')
  assert.equal(pending[1].signal.aborted, false)
})

for (const edition of ['trial', 'standard']) test(edition + ' /outline 只信任桌面版本，读取响应体也受限', async t => {
  const api = await createBackend(new EventEmitter(), {
    test: true, base: { DEEPSEEK_API_KEY: providerMarker },
    ...(edition === 'trial' && { trialDir: '/unused-test-profile' }),
  })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let signal
  const send = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    signal = options.signal
    return { ok: true, json: hang }
  })
  const req = Object.assign(Readable.from([JSON.stringify({ ...body, trialDraft: edition !== 'trial' })]), {
    method: 'POST', url: '/outline',
    headers: { host: 'localhost:1234', origin: 'http://localhost:1234', 'content-type': 'application/json' },
  })
  let result
  const res = Object.assign(new EventEmitter(), { setHeader() {}, end(raw) { result = JSON.parse(raw) } })
  const job = api(req, res)
  await settle()
  assert.equal(send.mock.callCount(), 1, JSON.stringify(result))
  t.mock.timers.tick(edition === 'trial' ? 14999 : 5999)
  assert.equal(signal.aborted, false)
  t.mock.timers.tick(1)
  await job
  assert.equal(res.statusCode, 200)
  assert.equal(signal.aborted, true)
  assert.equal(result.draftTimeout, true)
  assert.equal(res.listenerCount('close'), 0)
  assert.equal(send.mock.callCount(), 1)
})

test('实时失败分清额度、余额、限流、未知 429、网络和超时，不转发服务商原文或自动重发', async t => {
  let response
  const send = t.mock.method(globalThis, 'fetch', () => response())
  let count = 0
  for (const [status, code, expected] of [
    [429, 'insufficient_quota', /额度用尽/], [429, 'insufficient_balance', /余额不足/],
    [429, 'rate_limit_exceeded', /已限流/], [429, 'unknown', /核对限流与额度/],
    [401, null, /密钥和权限/], [402, null, /余额不足/], [504, null, /整理超时/],
    [503, null, /暂时不可用/], [0, null, /连接中断/],
  ]) {
    response = () => {
      if (!status) throw new TypeError('internal-only', { cause: Error('private') })
      return Response.json({ error: { code, message: 'internal-only' } }, { status })
    }
    const result = await liveDeepOutline(trial, body)
    assert.equal(send.mock.callCount(), ++count)
    assert.equal(result.writerFallback, true)
    assert.doesNotMatch(JSON.stringify(result), /internal-only|private/)
    assert.equal(JSON.stringify(result).includes(providerMarker), false)
    assert.match(outlineFailure(result.warning, true), expected)
  }
})

test('长定稿分句不拆反转，保留原文、一次调用和原始出处偏移', async () => {
  const longer = text.repeat(5) + '但是南门还在施工。' + text.repeat(6)
  const parts = draftParts(longer)
  assert.ok(parts.length > 1)
  assert.equal(parts.join(''), longer)
  assert.ok(parts.every(part => !part.startsWith('但是')))
  assert.equal(draftParts(text), undefined)
  const segment = { ...body, text: longer, turns: [{ ref: 0, text: longer }] }
  for (const isolated of [true, false]) {
    const requests = []
    const result = await liveDeepOutline({ trialDraft: isolated }, segment, async (_env, _provider, job) => {
      requests.push(job.data.turns)
      return { label: '南门施工', points: [{ ref: 0, quote: '但是南门还在施工。', text: '南门还在施工' }] }
    })
    assert.equal(requests.length, 1)
    assert.equal(requests[0][0].ref, 0)
    if (isolated) assert.deepEqual(requests[0][0].parts, parts)
    else assert.equal(requests[0][0].text, longer)
    assert.equal(result.audit.accepted[0]?.start, longer.indexOf('但是'))
    assert.equal(segment.turns[0].text, longer)
  }
})

function fixture(changes = {}) {
  const records = [{ text, speaker: '', recorded: true, ...changes }]
  const live = { id: 'trial', title: '路网', speech: 'aliyun', writer: 'deepseek', records, outline: [], sources: {} }
  const adapter = createShadow(live.id)
  adapter.sync(records, [])
  return { live, adapter, ticket: adapter.batch([0]) }
}

test('通过原始记录识别收音，不依赖当前视图。导入、手写、其他服务及混合队列不放开重试', () => {
  const { live } = fixture()
  live.records.push({ recorded: true, imported: true, text }, { text })
  assert.equal(microphoneBatch(live, [0]), true)
  assert.equal(canResumeMicrophone(live, [[0]]), true)
  for (const batches of [[], [[]], [[0], [1]], [[2]], [[0, 1]], [[4]]])
    assert.equal(canResumeMicrophone(live, batches), false)
  assert.equal(microphoneBatch({ ...live, writer: 'openai' }, [0]), false)
})

test('私密、撤回、待核、已编辑和过期的原文均不产生临时摘录', () => {
  for (const flag of ['private', 'withdrawn', 'partial', 'speakerReview', 'review', 'imported', 'checking']) {
    const { live, adapter, ticket } = fixture({ [flag]: true })
    assert.equal(trialExcerpt(live, [0], adapter, ticket), undefined, flag)
  }
  const { live, adapter, ticket } = fixture()
  live.records.push({ recorded: true, text: '请撤回上一句。' })
  adapter.sync(live.records, [])
  assert.equal(trialExcerpt(live, [0], adapter, ticket), undefined)
  live.records = [{ recorded: true, text: '更正后保留原话。' }]
  adapter.sync(live.records, [])
  assert.equal(trialExcerpt(live, [0], adapter, ticket), undefined)
  assert.equal(privateWithdrawal({ text: '上一句我收回，请不要公开。' }), true)
  assert.equal(privateWithdrawal({ text: '请撤回上一句。', private: true }), true)
  assert.equal(privateWithdrawal({ text: '他举例说上一句我收回，请不要公开。' }), false)
})

test('预览不改原稿，单段重试只替换未经修改的同源摘录，核验失败仍可继续显示', async () => {
  const { live, adapter, ticket } = fixture()
  const local = trialExcerpt(live, [0], adapter, ticket)
  assert.deepEqual(local.added, [0])
  assert.deepEqual(live.outline, [])
  const card = local.outline[0]
  assert.ok(text.includes(card.points[0]))
  const held = { ...live, outline: local.outline, sources: local.sources }
  const cards = new WeakMap([[live.records[0], card]])
  const reviewed = trialReviewSession(held, 0, cards)
  const request = { live: reviewed, refs: [0], context: body, previous: [], shadow: adapter, ticket }
  const bad = judgeTurn({ ...request, result: { outline: [] } })
  assert.ok(!bad.change)
  assert.equal(held.outline[0], card)
  const result = await liveDeepOutline(trial, body, async () => answer)
  const next = judgeTurn({ ...request, result })
  assert.deepEqual(next.change.outline.map(b => b.label), ['自行车道'])
  assert.deepEqual(next.change.sources, { 自行车道: [0] })
  const edited = { ...held, outline: [{ ...card, points: ['讲者已修改'] }] }
  assert.equal(trialReviewSession(edited, 0, cards), edited)
})
