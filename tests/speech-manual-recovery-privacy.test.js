import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeTopics, liveDeepOutline, publicTopicContext, qwenOutline, summarize } from '../server/providers.js'
import { topicContext } from '../server/topicEvents.js'
import { modelSource } from '../src/legacyPublication.js'
import { analysisInput } from '../src/meetingGraph.js'
import { timedOutline } from '../src/liveRecovery.js'

const text = '本轮分拣已经完成。'
const mark = '灰松备忘'
const batch = {
  title: '仓库调整', provider: 'deepseek', previous: [], engineVersion: 2,
  text, turns: [{ ref: 0, text }], topicIndex: [],
}
const held = [
  { hidden: true }, { visibility: 'private' }, { unverified: true }, { checking: true },
  { review: true }, { gapReview: true }, { captionCheck: true }, { repair: { falseStart: true } },
]

test('按当前记录手动恢复，模型只收公开定稿，拒收旧稿和待核发言', async () => {
  const records = [{ recorded: true, text, heard: mark }, ...held.map(flag => ({ recorded: true, text: mark, ...flag }))]
  const source = modelSource({ ...batch, records, outline: [], desk: { notes: mark } })
  const refs = records.map((_, i) => i).filter(i => source.available(i))
  assert.deepEqual(refs, [0])
  const sent = []
  const send = async (env, route, body) => {
    assert.equal(env.retryDraft, false)
    sent.push(body.data)
    return {}
  }
  const call = (_route, body) => liveDeepOutline({}, body, send)
  await timedOutline(call, { ...batch, ...analysisInput(source, refs) }, true, true)
  await timedOutline(call, { ...batch, turns: [{ ref: 0, text: mark }] }, true, true)
  assert.deepEqual(sent, [{ title: batch.title, turns: batch.turns, topicIndex: [] }])
})

// A restored batch can still reach the /outline service. Recheck explicit
// flags there before converting records into plain strings.
test('恢复请求带待核状态时，不能仅凭文字相同放行，手动核对后的新请求仍可用', async () => {
  const sent = []
  const send = async (_env, _route, body) => { sent.push(body.data); return {} }
  for (const flag of held) {
    await liveDeepOutline({}, { ...batch, liveDraft: true, turns: [{ ref: 0, text, ...flag }] }, send)
  }
  const after = sent.length
  await liveDeepOutline({}, { ...batch, liveDraft: true, turns: [{ ref: 0, text, checking: false }] }, send)
  assert.deepEqual([after, sent.length], [0, 1])
})

test('同一批恢复的已撤销或隐藏标题不进入话题索引，公开标题继续工作', async () => {
  let sent
  const topicIndex = [
    { id: 't1', label: '发货' }, { id: 't2', label: mark, withdrawn: true }, { id: 't3', label: mark, hidden: true },
  ]
  await liveDeepOutline({}, { ...batch, topicIndex, liveDraft: true },
    async (_env, _route, body) => { sent = body.data; return {} })
  assert.deepEqual(sent.topicIndex, [topicIndex[0]])
})

for (const provider of ['gemini', 'openai']) test(provider + ' 恢复携带的原话明示撤回时不允许绕过检查', async t => {
  const outgoing = []
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    outgoing.push(options.body)
    const answer = JSON.stringify({ branches: [{ label: '分拣', points: ['本轮分拣已经完成'] }] })
    return { ok: true, json: async () => ({
      candidates: [{ content: { parts: [{ text: answer }] } }],
      output: [{ content: [{ type: 'output_text', text: answer }] }],
    }) }
  })
  const input = { ...batch, provider, turns: [{ ref: 0, text: mark, withdrawn: true }], text: mark }
  await summarize({}, provider, input).catch(() => {})
  await summarize({}, provider, { ...batch, provider })
  assert.equal(outgoing.length, 1)
  assert.ok(outgoing[0].includes(text) && !outgoing[0].includes(mark))
})

test('只恢复公开子集时仍按原编号整理，不能用隐藏标题抵消数量限制或编号冲突', async () => {
  const sent = []
  const send = async (_env, _route, body) => { sent.push(body.data); return {} }
  const turns = [{ ref: 1, text: mark, review: true }, { ref: 9, text }]
  await liveDeepOutline({}, { ...batch, turns }, send)
  const many = Array.from({ length: 81 }, (_, i) => ({ id: 't' + i, label: '库存', hidden: true }))
  await liveDeepOutline({}, { ...batch, topicIndex: many }, send)
  await liveDeepOutline({}, { ...batch, topicIndex: [many[0], { id: 't0', label: '发货' }] }, send)
  assert.deepEqual(sent, [{ title: batch.title, turns: [turns[1]], topicIndex: [] }])
})

test('本机千问手动恢复也遵守待核标记，已核文字可继续整理', async t => {
  const sent = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/tags')) return { json: async () => ({ models: [{ name: 'qwen3:4b', details: { format: 'gguf' } }] }) }
    sent.push(JSON.parse(JSON.parse(options.body).messages[1].content))
    return { ok: true, json: async () => ({ message: { content: '{"branches":[]}' } }) }
  })
  await qwenOutline({ ...batch, text: mark, turns: [{ ref: 0, text: mark, checking: true }] }).catch(() => {})
  await qwenOutline(batch)
  assert.deepEqual(sent.map(r => r.原话), [text])
})

test('手动恢复走旧版提纲时仍排除明示撤回的标题和要点，保留正常上一页', async t => {
  const sent = []
  const previous = [{ label: '分拣', points: ['今天完成分拣'] }, { label: mark, withdrawn: true, points: [mark] }]
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    sent.push(JSON.parse(JSON.parse(options.body).input))
    const answer = JSON.stringify({ branches: previous.slice(0, 1) })
    return { ok: true, json: async () => ({ output: [{ content: [{ type: 'output_text', text: answer }] }] }) }
  })
  await summarize({}, 'openai', { title: batch.title, text, previous }).catch(() => {})
  await liveDeepOutline({}, { title: batch.title, text, previous }, async (_env, _route, body) => {
    sent.push(body.data)
    return {}
  })
  assert.equal(sent.length, 2)
  for (const req of sent) {
    assert.ok(JSON.stringify(req).includes('分拣'))
    assert.ok(!JSON.stringify(req).includes(mark))
  }
})

test('讲者主动分析走现行公开视图，直接请求也可在丢掉标记前复用同一检查', async t => {
  const sent = []
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    sent.push(JSON.parse(JSON.parse(options.body).messages[1].content))
    return { ok: true, json: async () => ({ choices: [{ message: { content: '{"events":[]}' } }] }) }
  })
  const records = [{ recorded: true, text }, ...held.map(flag => ({ recorded: true, text: mark, ...flag }))]
  const source = modelSource({ ...batch, outline: [], records, desk: { notes: mark } })
  const intended = topicContext({ ...analysisInput(source), title: source.title })
  const raw = { ...batch, turns: records.map((row, ref) => ({ ...row, ref })) }
  // The backend must use publicTopicContext on raw input. Once a row
  // becomes {ref, text}, there is no way to recover its original flags.
  const checked = publicTopicContext(raw)
  for (const context of [intended, checked]) await analyzeTopics({ DEEPSEEK_API_KEY: true }, context)
  assert.deepEqual(sent.map(input => input.turns), [batch.turns, batch.turns])
  assert.ok(!JSON.stringify(sent).includes(mark))
})
