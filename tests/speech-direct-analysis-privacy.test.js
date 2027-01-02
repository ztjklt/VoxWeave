import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import test from 'node:test'
import { createBackend } from '../server/backend.js'
import { analyzeTopics, fromTranscript, liveDeepOutline } from '../server/providers.js'
import { group2 } from '../src/modelGroup.js'

// Exercise the production route and the serialized request body in one
// process. No listeners, local HTTP calls, credential store, or disk meter.
const flags = [
  { hidden: true }, { visibility: 'private' }, { unverified: true }, { checking: true },
  { review: true }, { gapReview: true }, { captionCheck: true }, { repair: { falseStart: true } },
  { pending: true }, { public: false },
]
const mark = '雾港记录'
const publicLine = '展台分拣顺序已经确定。'
const topic = { id: 't3', label: '展台' }
const source = { ref: 3, text: publicLine }
const title = '分拣安排'
const publicContext = { title, topicIndex: [topic], turns: [source] }
const batch = { provider: 'deepseek', ...publicContext }
const held = { ref: 1, text: mark + '仍在核对。', review: true }
const event = { intent: 'add', concept: '分拣顺序', topicIds: ['t3'], ref: 3, quote: publicLine }

async function fixture(t, reply = { events: [] }) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    // Count the attempt even if its body cannot be parsed.
    const call = {}
    calls.push(call)
    const body = JSON.parse(options.body)
    const content = body.contents?.[0]?.parts?.[0]?.text?.split('\n').at(-1) ??
      (typeof body.input === 'string' ? body.input : body.input?.at(-1)?.content) ??
      body.messages?.at(-1)?.content
    Object.assign(call, { model: body.model, data: JSON.parse(content), body })
    const answer = JSON.stringify(reply)
    return { ok: true, json: async () => ({
      choices: [{ message: { content: answer } }],
      candidates: [{ content: { parts: [{ text: answer }] } }],
      output: [{ content: [{ type: 'output_text', text: answer }] }],
    }) }
  })
  const server = new EventEmitter()
  const base = { DEEPSEEK_API_KEY: true, OPENAI_API_KEY: true, GEMINI_API_KEY: true }
  const handle = await createBackend(server, { base, test: true, lazy: true })
  t.after(() => server.emit('close'))
  const post = async (input, url = '/analyze-topics') => {
    const host = 'localhost:2345'
    const req = Object.assign(Readable.from([JSON.stringify(input)]), {
      method: 'POST', url,
      headers: { host, origin: 'http://' + host, 'content-type': 'application/json' },
    })
    const headers = {}
    const res = Object.assign(new EventEmitter(), {
      setHeader(name, value) { headers[name] = value },
      end(json) { this.body = JSON.parse(json) },
    })
    await handle(req, res)
    assert.equal(headers['Cache-Control'], 'no-store')
    return { status: res.statusCode, ...res.body }
  }
  return { post, calls, base }
}

test('直连深入分析在丢失待核标记前检查原始记录，返回事件只引用原始公开编号', async t => {
  const forged = { ...event, concept: mark, quote: held.text, ref: 1, topicIds: [] }
  const { post, calls } = await fixture(t, { events: [forged, event] })
  const answer = await post({ ...batch, turns: [held, { ...source, heard: mark }], notes: mark })
  assert.equal(answer.status, 200)
  assert.deepEqual(calls.map(x => x.data.turns.map(row => row.ref)), [[3]])
  assert.deepEqual(calls[0].data, publicContext)
  assert.equal(calls[0].model, 'deepseek-v4-pro')
  assert.deepEqual(answer.events.map(x => x.ref), [3])
  assert.ok(!JSON.stringify([answer, calls]).includes(mark))
})

test('直连深入分析逐项检查发言与旧标题的十种限制状态，核对完成后保留原引用', async t => {
  const { post, calls } = await fixture(t)
  const turns = flags.map((flag, ref) => ({ ref, text: mark + ref, ...flag }))
  const topicIndex = flags.map((flag, k) => ({ id: 't' + (10 + k), label: mark + k, ...flag }))
  const confirmed = { ref: 20, text: publicLine }
  const result = await post({ ...batch, turns: [...turns, confirmed], topicIndex: [...topicIndex, topic] })
  assert.equal(result.status, 200)
  assert.deepEqual(calls.map(({ data }) => [data.turns.length, data.topicIndex.length]), [[1, 1]])
  assert.deepEqual(calls[0].data, { ...publicContext, turns: [confirmed] })
  const cleared = await post({ ...batch, turns: [{ ...source, checking: false, pending: false, public: true }] })
  assert.equal(cleared.status, 200)
  assert.deepEqual(calls[1].data, publicContext)
})

test('全部受限的分析请求就地拒绝，合规新请求不复用旧行与备注', async t => {
  const { post, calls } = await fixture(t)
  const blocked = await post({ ...batch, turns: [held] })
  const clean = await post(batch)
  assert.deepEqual([blocked.status, clean.status, calls.length], [400, 200, 1])
  assert.deepEqual(calls[0].data, publicContext)
  assert.ok(!JSON.stringify([blocked, clean, calls]).includes(mark))
})

test('直连保留结构与服务选择校验，隐藏项仍计入数量、原文长度和重复编号', async t => {
  const { post, calls } = await fixture(t)
  const turns = Array.from({ length: 300 }, (_, ref) => ({ ref, text: '分'.repeat(40) }))
  const topicIndex = Array.from({ length: 80 }, (_, k) => ({ id: 't' + k, label: '批次' + k }))
  const bad = [
    { provider: 'openai' }, { title: '仓'.repeat(41) }, { turns: [source, held] },
    { turns: [{ ...held, ref: source.ref }, source] },
    { turns: [...turns, { ...held, ref: 300 }] },
    { turns: [{ ...held, ref: 0, text: '分'.repeat(41) }, ...turns.slice(1)] },
    { topicIndex: [{ ...topic, hidden: true }, topic] },
    { topicIndex: [...topicIndex, { id: 't80', label: '待核', hidden: true }] },
  ]
  for (const patch of bad) assert.equal((await post({ ...batch, ...patch })).status, 400)
  assert.equal(calls.length, 0)
  assert.equal((await post({ ...batch, turns, topicIndex })).status, 200)
  assert.deepEqual([calls[0].data.turns.length, calls[0].data.topicIndex.length], [300, 80])
})

test('直接复用分析函数也不能把原始标记、待核行或讲者备注带入模型请求', async t => {
  const { calls, base } = await fixture(t)
  await analyzeTopics(base, { ...batch, turns: [held, source], notes: mark })
  assert.deepEqual(calls.map(x => x.data), [publicContext])
})

test('整批明示禁止公开的深入分析请求不会因子行干净而放行', async t => {
  const { post, calls } = await fixture(t)
  const statuses = []
  for (const flag of [{ public: false }, { withdrawn: true }, { visibility: 'private' }])
    statuses.push((await post({ ...batch, ...flag })).status)
  assert.deepEqual([statuses, calls.length], [[400, 400, 400], 0])
})

for (const provider of ['deepseek', group2]) {
  test(provider + ' 提纲复用同一来源检查，不能用待核话题或原文重试', async t => {
    const { post, calls } = await fixture(t)
    const request = {
      ...batch, provider, engineVersion: 2, previous: [],
      turns: [held, source], topicIndex: [{ id: 't7', label: mark, pending: true }, topic],
    }
    await post({ ...request, text: held.text + '\n' + publicLine }, '/outline')
    assert.equal(calls.length, 0)
    const result = await post({ ...request, text: publicLine }, '/outline')
    assert.equal(result.status, 200)
    assert.deepEqual(calls.map(x => x.data), [publicContext])
    assert.ok(!JSON.stringify(calls).includes(mark))
  })

  test(provider + ' 结构复核必须先拒绝隐藏或待核的话题，公开复核仍可用', async t => {
    const { post, calls } = await fixture(t, { groups: [] })
    const topics = [{ ...topic, sample: publicLine }, { id: 't4', label: '物料', sample: '仓库物料已经到场。' }]
    const request = { provider, approved: true, topics }
    const reply = await post({ ...request, topics: [{ ...topics[0], hidden: true, sample: mark }, topics[1]] }, '/architecture')
    const allowed = await post(request, '/architecture')
    assert.deepEqual([reply.status, allowed.status, calls.length], [400, 200, 1])
    assert.ok(!JSON.stringify(calls).includes(mark))
    assert.ok(JSON.stringify(calls).includes(publicLine))
  })

  test(provider + ' 关系复核先核对原话和要点两处状态，禁止带出待核证据', async t => {
    const { post, calls } = await fixture(t, { candidates: [] })
    const turns = [{ id: 'u1', text: publicLine, fresh: true }]
    const points = [
      { id: 'p1', owner: 't3', turn: 'u1', label: '展台', text: '展台分拣' },
      { id: 'p2', owner: 't4', turn: 'u1', label: '顺序', text: '分拣顺序已经确定' },
    ]
    const request = { provider, approved: true, points, turns }
    const heldRow = await post({ ...request, turns: [{ ...turns[0], checking: true, text: mark }] }, '/relations')
    const heldPoint = await post({ ...request, points: [{ ...points[0], visibility: 'private', text: mark }, points[1]] }, '/relations')
    const allowed = await post(request, '/relations')
    assert.deepEqual([heldRow.status, heldPoint.status, allowed.status, calls.length], [400, 400, 200, 1])
    assert.ok(!JSON.stringify(calls).includes(mark))
    assert.ok(JSON.stringify(calls).includes(publicLine))
  })
}

test('整段整理和旧版提纲不会在取纯文字时丢失整批限制或待核状态', async t => {
  const { post, calls } = await fixture(t, { title, branches: [{ label: '分拣', points: ['展台分拣顺序已经确定'] }] })
  const failures = []
  for (const provider of ['deepseek', 'openai', 'gemini', group2]) {
    for (const url of ['/transcript', '/outline']) {
      const input = { provider, title, previous: [] }
      const before = calls.length
      await post({ ...input, public: false, text: mark }, url)
      await post({ ...input, turns: [held], topicIndex: [], text: held.text }, url)
      const after = calls.length
      const ok = await post({ ...input, text: publicLine }, url)
      if (after !== before) failures.push([provider, url, after - before])
      assert.equal(ok.status, 200)
      assert.equal(calls.length, after + 1)
      assert.ok(JSON.stringify(calls.at(-1).data).includes(publicLine))
    }
  }
  assert.deepEqual(failures, [])
  assert.ok(!JSON.stringify(calls).includes(mark))
})

test('绕开 HTTP 复用整段整理时仍按公开子集核对，旧版提纲不回填已隐藏的分支', async () => {
  const sent = []
  const request = async (_env, _provider, { data }) => {
    sent.push(data)
    return { title, branches: [{ label: '分拣', points: ['展台分拣顺序已经确定'] }] }
  }
  const mixed = { ...batch, turns: [held, source] }
  await assert.rejects(fromTranscript({}, { ...mixed, text: held.text }, request), /确认原文/)
  await fromTranscript({}, { ...mixed, text: publicLine }, request)
  const previous = [
    { label: '展台', points: ['仓库物料已经到场'] },
    { label: mark, points: [mark], public: false },
  ]
  const legacy = { provider: 'deepseek', previous, title }
  const blocked = await liveDeepOutline({}, { ...legacy, text: mark, hidden: true }, request)
  assert.deepEqual(blocked.outline, [])
  await liveDeepOutline({}, { ...legacy, text: publicLine }, request)
  assert.deepEqual(sent, [
    { title, text: publicLine },
    { 主题: title, 已有话题: ['展台'], 最新发言: publicLine },
  ])
})
