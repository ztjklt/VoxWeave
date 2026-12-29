import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { buildAsrContext, parseContextFrame, publicRow } from '../server/asrContext.js'
import { disambiguate } from '../server/disambiguate.js'
import { connectSpeech } from '../server/speech.js'
import { privateTerm, publicHints } from '../src/terms.js'

const valid = ['标准版本采用 HTTP 2。', '确认采购型号 RTX 4090。', '本批定金为 38.75 元。', '当前库存为 2048 件。']
const withheld = [
  '配送定金为 38572 元。', '本次会务接待 ９３８５６ 人。', '设备部署数量是 12 538 台。',
  '该账目的核对码为 29「8」17。', '会务通知写着 76“8 52”。', '账号属于会务组。', '会务邮箱另发。',
]

test('短型号、小数和普通口述仍被接受，拆开的长数不能混入热词或语音上下文', () => {
  for (const text of valid) assert.ok(publicRow({ text }) && !privateTerm(text))
  for (const text of withheld) {
    assert.equal(publicRow({ text }), false)
    assert.equal(privateTerm(text), true)
    const data = { hints: text, recent: [{ text }], outline: [{ label: text, points: [text] }] }
    const frame = parseContextFrame('context:' + JSON.stringify(data))
    assert.deepEqual([frame.recent, frame.outline], [[], []])
    const context = buildAsrContext(data)
    assert.equal(context.terms.length, 0)
    assert.ok(!context.prompt.includes(text))
  }
  const terms = ['Open Space', 'HTTP 2', '安卓 14', '无人车', 'RTX 4090']
  assert.equal(publicHints(terms.join(',')), terms.join(','))
  assert.deepEqual(publicHints(['无人车', '货号13 297', 'RTX 4090'].join(',')).split(','), ['无人车', 'RTX 4090'])
})

test('同音选择只收完整公开句，不复用解码提示、别名、热词或待核上下文', async () => {
  for (const local of [false, true]) {
    const hints = '碧树天窗=碧树添窗'
    const recent = [{ text: '普通货物分批入库。' }, { text: '尚未确认的仓库。', review: true }]
    const context = buildAsrContext({ hints, recent }, { local })
    assert.ok(context.prompt.includes('碧树天窗'))
    const requests = []
    const ask = async (_env, _route, body) => { requests.push(body.data); return { choice: '' } }
    const synthetic = { DEEPSEEK_API_KEY: true, ZHIYU_ASR_AI: '1' }
    for (const text of withheld) await disambiguate(synthetic, text, context, ask)
    assert.equal(requests.length, 0)
    await disambiguate(synthetic, '设备部署完成。', context, ask)
    await disambiguate(synthetic, '本批定金为 38.75 元。', { prompt: hints, recent }, ask)
    assert.equal(requests.length, 2)
    for (const data of requests) {
      assert.equal(data.context, recent[0].text)
      assert.doesNotMatch(JSON.stringify(data), /碧树|尚未确认/u)
    }
    const full = '剧场现有两种布景'.repeat(20) + '，本次只演其中一种。'
    const clipped = buildAsrContext({ recent: [{ text: full }] }, { local })
    await disambiguate(synthetic, '本次会务开始。', clipped, ask)
    assert.equal(requests[2].context, '')
  }
})

// The mock supplies a final in memory. No device, service or real account.
async function capture(text, { cloud = true, changed = false, late = false, rehearse = false } = {}) {
  const bus = new EventEmitter()
  bus.readyState = 1
  const packets = [], calls = []
  let unlocks = 0
  bus.send = data => packets.push(JSON.parse(data))
  bus.close = () => {
    if (bus.readyState === 3) return
    bus.readyState = 3
    bus.emit('close')
  }
  const closed = once(bus, 'close')
  const push = value => bus.emit('message', Buffer.from(value), false)
  const env = { ZHIYU_ASR_AI: cloud ? '1' : '0', DEEPSEEK_API_KEY: true }
  connectSpeech(bus, env, 'whisper', '', undefined, {
    preview: true, animation: false, waitAfterMs: 0, rehearsal: rehearse,
    worker(_hints, _group, ready) {
      ready()
      return { setContext() {}, stop() {}, run: async (_pcm, mode) => mode === 'final' ? { text } : { text: '' } }
    },
    unlockPlanner() {
      unlocks++
      if (changed) push('context:' + JSON.stringify({ hints: '', recent: [] }))
    },
    async disambiguate(model, sentence, snapshot) {
      calls.push({ cloud: !!model.DEEPSEEK_API_KEY, sentence, snapshot })
      if (late) {
        push('context:' + JSON.stringify({ hints: '', recent: [] }))
        return { text: '本次会晤照常进行。', audit: { heard: '会务' } }
      }
      return null
    },
  })
  push('context:' + JSON.stringify({ hints: '青瓦天窗', recent: [{ text: '议程由主任公布。' }] }))
  for (let i = 0; i < 16; i++) bus.emit('message', Buffer.alloc(4800, i < 8 ? 9 : 0), true)
  push('stop')
  await closed
  assert.deepEqual(packets.filter(p => p.final).map(p => p.final), [text])
  assert.ok(packets.at(-1).end)
  return { calls, unlocks }
}

test('受保护的定稿原样保留，不解锁或排队调用可选纠错', async () => {
  for (const text of withheld) assert.deepEqual(await capture(text), { calls: [], unlocks: 0 })
  const clear = '本次会务照常进行。'
  const active = await capture(clear)
  assert.equal(active.unlocks, 1)
  assert.deepEqual(active.calls, [{ cloud: true, sentence: clear, snapshot: { recent: [{ text: '议程由主任公布。' }] } }])
  const local = await capture(clear, { cloud: false })
  assert.equal(local.unlocks, 0)
  assert.equal(local.calls[0].cloud, false)
  assert.deepEqual(await capture(clear, { rehearse: true }), { calls: [], unlocks: 0 })
  assert.deepEqual(await capture(clear, { changed: true }), { calls: [], unlocks: 1 })
  const late = await capture(clear, { late: true })
  assert.equal(late.calls.length, 1)
})

test('相同语音专名不会因嵌套或混合输入获得额外发送范围', async () => {
  for (const local of [true, false]) {
    const visible = '发货单由库房收存。'
    const frame = {
      hints: 'Qwen 3,云杉账簿,货号８２ １９６',
      recent: [
        { text: visible, paths: [{ text: '未公开文档' }] },
        { text: '内部复盘。', visibility: 'private' },
        { text: '另一行待核。', checking: true },
        { text: '换算成本16「4」08元。' },
      ],
      outline: [{ label: '现场物流', points: [{ text: '嵌套项未核', unverified: true }, '货件过磅'] }],
    }
    const context = buildAsrContext(frame, { local })
    assert.ok(context.terms.includes('云杉账簿'))
    assert.ok(!context.prompt.includes('嵌套项') && !context.prompt.includes('货号'))
    let actual
    await disambiguate({ GEMINI_API_KEY: true, ZHIYU_ASR_AI: '1' }, '本次会务时间未变。', context,
      async (_env, _route, body) => { actual = body.data; return { choice: '' } })
    assert.equal(actual.context, visible)
    assert.doesNotMatch(JSON.stringify(actual), /Qwen|云杉|货号|内部|待核|成本|物流|未公开/u)
  }
})
