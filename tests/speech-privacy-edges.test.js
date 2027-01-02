import assert from 'node:assert/strict'
import { channel } from 'node:diagnostics_channel'
import { EventEmitter, once } from 'node:events'
import { setImmediate as tick } from 'node:timers/promises'
import test from 'node:test'
import { connectSpeech } from '../server/speech.js'
import { aliasSource, createWorker, localReading } from '../server/local.js'
import { contextPayload } from '../src/asrSession.js'
import { glossary } from '../src/terms.js'

// No devices, services, filesystem fixtures or credentials. Observe the actual
// provider request bodies, not the in-process ASR decoder's richer snapshot.
const say = '本轮会务交给蓝桥小组。'
const publicLine = '开放时段已确认。'
const marker = ['雾砂正文', '银穗专名', '莲浦章节', '墨芽备注', '绮云原图']
const manual = '手选霜竹'
const granted = '推荐青舟'
const frame = Buffer.alloc(4800, 9)
const quiet = Buffer.alloc(4800)
const sentenceEvent = 'conversation.item.input_audio_transcription.'
function gate() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

class Wire extends EventEmitter {
  readyState = 1
  sent = []
  send(raw) { this.sent.push(Buffer.isBuffer(raw) ? raw.length : JSON.parse(raw)) }
  close() {
    if (this.readyState !== 1) return
    this.readyState = 3
    this.emit('close')
  }
  event(data) { this.emit('message', JSON.stringify(data)) }
  command(text) { this.emit('message', Buffer.from(text), false) }
  context(value) { this.command('context:' + JSON.stringify(value)) }
  play(n, buf = frame) { for (let i = 0; i < n; i++) this.emit('message', buf, true) }
  phrase() { this.play(8); this.play(11, quiet) }
  finals() { return this.sent.filter(item => 'final' in item) }
}

function transport(t, audio = async () => say, reply = async () => ({})) {
  const requests = [], audioRequests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/api/tags')) return { json: async () => ({ models: [] }) }
    const body = JSON.parse(options.body)
    const parts = body.contents?.[0]?.parts
    if (parts?.[1]?.inlineData?.mimeType === 'audio/wav') {
      audioRequests.push(parts[0].text)
      const text = await audio(audioRequests.length)
      return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) }
    }
    const data = JSON.parse(parts ? parts[0].text.split('\n').at(-1) : body.input ?? body.messages[1].content)
    const provider = parts ? 'gemini' : body.input ? 'openai' : 'deepseek'
    requests.push({ provider, data, body })
    const text = JSON.stringify(await reply(data))
    const out = parts ? { candidates: [{ content: { parts: [{ text }] } }] }
      : body.input ? { output: [{ content: [{ type: 'output_text', text }] }] }
        : { choices: [{ message: { content: text } }] }
    return { ok: true, json: async () => out }
  })
  return { requests, audioRequests }
}

function stream(t, provider, {
  hints = '', read = mode => ({ text: mode === 'final' ? say : '' }),
  route = 'deepseek', preview = true, ai = true, animate = true, ...options
} = {}) {
  const client = new Wire()
  const closed = once(client, 'close')
  const usage = [], workers = []
  let remote, task_id, id = 0, unlocks = 0
  class Remote extends Wire {
    constructor() { super(); remote = this }
  }
  const env = {
    ZHIYU_ASR_AI: ai ? '1' : '0', ZHIYU_ANIMATION_AI: animate ? '1' : '0',
    DASHSCOPE_WORKSPACE: 'in-memory', [route.toUpperCase() + '_API_KEY']: true,
    meter: { add: value => usage.push(value) },
  }
  t.after(() => client.close())
  connectSpeech(client, env, provider, hints, Remote, {
    preview, animation: animate, waitAfterMs: 0, unlockPlanner() { unlocks++ },
    worker(input, _group, ready) {
      let current = glossary(input)
      workers.push(current.prompt)
      ready()
      return {
        stop() {}, setContext(next) { current = next; workers.push(current.prompt) },
        run: (_pcm, mode, previous, hint, gap, ctx, permitted) =>
          read(mode, permitted || ctx || current, previous, hint, gap),
      }
    }, ...options,
  })
  const aliyun = provider === 'aliyun'
  const ali = (event, sentence) => remote.event({ header: { event, task_id }, payload: { output: { sentence } } })
  function open() {
    remote?.emit('open')
    if (aliyun) {
      task_id = remote.sent[0].header.task_id
      ali('task-started')
    } else if (remote) remote.event({ type: 'session.updated' })
  }
  function sentence(text = say, partials = []) {
    client.phrase()
    if (aliyun) {
      const span = { sentence_id: id, begin_time: id * 1900, end_time: id * 1900 + 800 }
      for (const partial of partials) ali('result-generated', { ...span, text: partial })
      ali('result-generated', { ...span, text, sentence_end: true })
    } else if (remote) {
      const item_id = 'part' + id
      remote.event({ type: 'input_audio_buffer.committed', item_id })
      for (const delta of partials) remote.event({ type: sentenceEvent + 'delta', item_id, delta })
      remote.event({ type: sentenceEvent + 'completed', item_id, transcript: text })
    }
    id++
  }
  async function stop() {
    client.command('stop')
    if (aliyun) ali('task-finished')
    await closed
    assert.ok(client.sent.at(-1).end)
  }
  return { client, remote, workers, usage, open, sentence, stop, unlocks: () => unlocks }
}

const services = ['whisper', 'whisper-speakers', 'aliyun', 'openai', 'gemini']
for (const [i, provider] of services.entries()) {
  test(provider + ' 入站五类未授权字段、语音专用词、公开句与两种可选云请求分离', async t => {
    const diagnostics = []
    const timing = channel('zhiyu.speech.decode')
    const observe = value => diagnostics.push(value)
    timing.subscribe(observe)
    t.after(() => timing.unsubscribe(observe))
    const { requests, audioRequests } = transport(t)
    const route = ['gemini', 'openai', 'deepseek'][i % 3]
    const s = stream(t, provider, { hints: manual, route })
    s.open()
    const payload = contextPayload({
      records: [{ text: marker[0], private: true }, { text: publicLine }],
      outline: [], desk: { notes: marker[3], cards: [{ title: marker[4] }] },
    }, manual + ',' + granted + '=青昼,私人' + marker[1])
    payload.recent.push({ text: marker[0], withdrawn: true }, { text: marker[3], checking: true })
    payload.outline.push({ label: marker[2], hidden: true, points: [marker[4]] })
    s.client.context({ ...payload, notes: marker[3], image: marker[4] })
    s.sentence()
    await s.stop()
    const decoder = JSON.stringify([s.workers, s.remote?.sent, audioRequests])
    for (const term of [manual, granted]) assert.ok(decoder.includes(term))
    assert.equal(s.client.finals()[0].final, say)
    assert.deepEqual(requests.map(r => r.provider), [route, route])
    assert.equal(requests[0].data.context, publicLine)
    assert.ok(requests[0].data.candidates && requests[1].data.theme)
    for (const r of requests) assert.equal(r.data.sentence, say)
    if (provider.startsWith('whisper')) assert.ok(diagnostics.some(entry => entry.mode === 'final'))
    const logs = JSON.stringify([s.usage, diagnostics])
    for (const value of [...marker, '青昼']) assert.ok(!JSON.stringify([decoder, requests, logs]).includes(value))
    for (const value of [manual, granted, say, publicLine]) assert.ok(!logs.includes(value))
    for (const name of [manual, granted]) assert.ok(!JSON.stringify(requests).includes(name))
  })
}

test('排队中的 Gemini 音频保留手选词，不带已撤销的提示、前文或后来才新增的词', async t => {
  const hold = gate()
  const { audioRequests } = transport(t, n => n === 1 ? hold.promise : '下一组照常进行。')
  const s = stream(t, 'gemini', { ai: false, animate: false })
  s.client.context({ hints: manual + ',' + granted, recent: [{ text: marker[0] }] })
  s.sentence()
  await tick()
  s.sentence()
  await tick()
  assert.equal(audioRequests.length, 1)
  s.client.context({ hints: manual + ',新增雾台', recent: [{ text: '后来讨论的安排。' }] })
  hold.resolve('首轮结束。')
  await s.stop()
  assert.deepEqual(s.client.finals().map(x => x.final), ['首轮结束。', '下一组照常进行。'])
  assert.equal(audioRequests.length, 2)
  assert.ok(audioRequests[0].includes(granted) && audioRequests[0].includes(marker[0]))
  assert.ok(audioRequests[1].includes(manual))
  for (const name of [granted, marker[0], '新增雾台', '后来讨论']) assert.ok(!audioRequests[1].includes(name), name)
})

test('云编排等待中更新授权，撤掉的上一句不再随下一条送出', async t => {
  const { requests } = transport(t)
  const hold = gate()
  const s = stream(t, 'whisper', { ai: false, read: () => ({ text: '正在介绍蓝桥小组。' }), unlockPlanner: () => hold.promise })
  s.client.context({ hints: manual, recent: [{ text: marker[0] }] })
  s.sentence()
  await tick()
  assert.equal(s.client.finals().length, 1)
  s.client.context({ hints: manual, recent: [] })
  hold.resolve()
  await s.stop()
  assert.ok(!JSON.stringify(requests).includes(marker[0]))
  assert.ok(s.client.sent.some(m => m.animation && m.text === '正在介绍蓝桥小组。'))
})

test('语音初始与更新的明确禁止外传词不应作为解码提示，普通词和别名继续工作', async t => {
  const { audioRequests } = transport(t)
  const initial = contextPayload({}, manual + ',不外传' + marker[1]).hints
  const updated = contextPayload({}, manual + ',请勿公开' + marker[3] + ',禁止分享' + marker[4] + ',' + granted + '=晴舟')
  const failed = []
  for (const service of services) {
    const s = stream(t, service, { hints: initial, ai: false, animate: false, read: (_, ctx) => ({ text: ctx.correct('晴舟') }) })
    s.open()
    s.client.context(updated)
    s.sentence('展示完成。')
    await s.stop()
    const sent = JSON.stringify([s.workers, s.remote?.sent, service === 'gemini' && audioRequests])
    assert.ok(sent.includes(manual) && sent.includes(granted))
    if (service.startsWith('whisper')) assert.equal(s.client.finals()[0].final, granted)
    if ([marker[1], marker[3], marker[4]].some(m => sent.includes(m))) failed.push(service)
  }
  assert.deepEqual(failed, [])
})

test('同一句出现重复起句，纠错前即按待核处理，下一条公开发言仍可纠错', async t => {
  const { requests } = transport(t)
  const held = '今天会务今天会务安排如下。'
  const s = stream(t, 'aliyun')
  s.open()
  s.sentence(held)
  s.sentence(say)
  await s.stop()
  assert.ok(s.client.finals()[0].repair?.falseStart)
  assert.deepEqual(requests.map(r => r.data.sentence), [say, say])
})

test('本机草稿校音前的禁记提示即使被别名改写，仍约束同一段定稿', async t => {
  const { requests } = transport(t)
  const s = stream(t, 'whisper', {
    read: mode => mode === 'draft' ? { text: say, heard: '不要记录' + say } : { text: say },
  })
  s.client.play(6)
  await tick()
  s.client.play(9, quiet)
  await s.stop()
  assert.deepEqual([requests.length, s.unlocks()], [0, 0])
  assert.ok(s.client.finals()[0].private && !s.client.finals()[0].final)
  assert.ok(!s.client.sent.some(m => m.partial && !m.private))
})

for (const provider of ['gemini', 'openai']) {
  test(provider + ' 先收到本机长段复听、再到云端禁记定稿，复听不得进入可恢复的讲者记录', async t => {
    const hold = gate()
    transport(t, () => hold.promise)
    const s = stream(t, provider, { review: true, ai: false, animate: false,
      read: mode => ({ text: mode === 'review' ? marker[0] : '' }) })
    s.open()
    s.client.phrase()
    if (s.remote) s.remote.event({ type: 'input_audio_buffer.committed', item_id: 'z' })
    const end = s.stop()
    await tick()
    const final = '这段不要记录。'
    if (s.remote) s.remote.event({ type: sentenceEvent + 'completed', item_id: 'z', transcript: final })
    else hold.resolve(final)
    await end
    assert.equal(s.client.finals()[0].final, '')
    assert.ok(!JSON.stringify(s.client.sent).includes(marker[0]))
    assert.ok(s.client.sent.some(item => item.warning?.includes('禁记')))
  })
}

test('百炼可选本机复核单独听到禁记提示，同段不再送纠错与编排', async t => {
  const { requests } = transport(t)
  const s = stream(t, 'aliyun', { review: true, read: () => ({ text: '请勿记录' + say }) })
  s.open()
  s.sentence()
  await s.stop()
  assert.deepEqual([requests.length, s.unlocks()], [0, 0])
  assert.equal(s.client.finals()[0].final, '')
})

test('百炼短句复核不通过独立核算字段送回禁记词句', async t => {
  transport(t)
  const s = stream(t, 'aliyun', { review: true, clauses: true, ai: false, animate: false,
    read: () => ({ text: '这段不要记录' + marker[3] }) })
  s.open()
  s.sentence('这里把除法写成公式。')
  await s.stop()
  assert.equal(s.client.finals()[0].final, '这里把除法写成公式。')
  assert.ok(!JSON.stringify(s.client.sent).includes(marker[3]))
})

test('本机已确认撤回，下一句在讲者刷新前到达，不得把旧前文交给纠错或编排', async t => {
  const { requests } = transport(t)
  const lines = ['撤回上一句。', say]
  const s = stream(t, 'whisper-speakers', { read: () => ({ text: lines.shift() }) })
  s.client.context({ hints: manual, recent: [{ text: marker[0] }] })
  s.sentence()
  await tick()
  s.sentence()
  await s.stop()
  assert.deepEqual(requests.map(r => r.data.sentence), [say, say])
  assert.ok(!JSON.stringify(requests).includes(marker[0]))
})

test('Gemini 可选草稿在场中撤词后晚到，不应带旧名回到讲者记录，当前复听仍可用', async t => {
  const hold = gate()
  transport(t, async () => '公开段落继续。')
  const s = stream(t, 'gemini', { review: true, ai: false, animate: false,
    hints: granted, read: mode => mode === 'draft' ? hold.promise : { text: '重听已核对。' } })
  s.client.play(9)
  await tick()
  s.client.context({ hints: manual })
  hold.resolve({ text: granted })
  await tick()
  await s.stop()
  assert.ok(!JSON.stringify(s.client.sent).includes(granted))
  assert.equal(s.client.finals()[0].final, '公开段落继续。')
  assert.equal(s.client.sent.find(x => x.review)?.review, '重听已核对。')
})

test('已取消的账号不会在等待解锁之后发起编排', async t => {
  const { requests } = transport(t)
  let active = true
  const s = stream(t, 'whisper', { ai: false, accountActive: () => active,
    unlockPlanner: async () => { active = false } })
  s.sentence()
  await tick()
  s.client.close()
  assert.equal(requests.length, 0)
})

test('两种云识别均保留禁记草稿约束和普通相邻句，结束后新连接不用旧词', async t => {
  const { requests } = transport(t)
  for (const provider of ['openai', 'aliyun']) {
    const s = stream(t, provider, { hints: granted })
    s.open()
    s.sentence(marker[0] + '会务已定。', provider === 'openai' ? ['这段不要', '记录'] : ['这段不要记录'])
    s.sentence()
    await s.stop()
    assert.deepEqual(s.client.finals().map(row => row.final), ['', say])
    const next = stream(t, provider, { hints: manual })
    next.open()
    next.sentence('今天记录两项指标。')
    await next.stop()
    assert.ok(!JSON.stringify(next.remote.sent).includes(granted))
    assert.ok(JSON.stringify(next.remote.sent).includes(manual))
  }
  assert.equal(requests.filter(r => r.data.candidates).length, 2)
  assert.equal(requests.filter(r => r.data.theme).length, 4)
  assert.ok(!JSON.stringify(requests).includes(marker[0]))
})

test('切换别名前封口的本机解码保留原音读法，不能把已撤销的替换结果当作新发言', async t => {
  const hold = gate()
  const { requests } = transport(t)
  const original = '现场已布置晴舟和松竹。'
  const s = stream(t, 'whisper', {
    hints: manual + '=松竹,' + granted + '=晴舟',
    read: async (_mode, ctx) => {
      await hold.promise
      return localReading({ text: original }, ctx.correct)
    },
  })
  s.sentence()
  await tick()
  s.client.context({ hints: manual + '=松竹' })
  s.client.context({ hints: manual + '=松竹,' + granted + '=晴舟' })
  hold.resolve()
  await s.stop()
  assert.equal(s.client.finals()[0].final, '现场已布置晴舟和' + manual + '。')
  assert.ok(!JSON.stringify([requests, s.client.sent]).includes(granted))
})

test('校音不覆盖禁记原文，即使更早的复听原稿也存在，公开别名仍可用', () => {
  const correct = glossary('季鹿=记录').correct
  const raw = { text: '这句不要记录。', heard: '第一遍未听完整。' }
  assert.equal(correct(raw.text), '这句不要季鹿。')
  assert.deepEqual(localReading(raw, correct), raw)
  const fixed = localReading({ text: '欢迎记录。' }, correct)
  assert.deepEqual(fixed, { text: '欢迎季鹿。', heard: '欢迎记录。' })
  assert.equal(aliasSource(fixed), '欢迎记录。')
})

test('本机千问只复核已公开完整句，不收语音提示、原件、待核行和禁止分享的前文', async t => {
  const sent = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/tags')) return { json: async () => ({ models: [{ name: 'qwen3:4b', details: { format: 'gguf' } }] }) }
    sent.push(JSON.parse(options.body))
    return { json: async () => ({ message: { content: '{"choice":""}' } }) }
  })
  const s = stream(t, 'whisper', { ai: false, animate: false })
  s.client.context({ hints: granted, recent: [
    { text: publicLine }, { text: marker[0], review: true }, { text: '禁止分享' + marker[2] },
  ], notes: marker[3], image: marker[4] })
  s.sentence()
  await s.stop()
  assert.equal(s.unlocks(), 0)
  assert.equal(sent.length, 1)
  const data = JSON.parse(sent[0].messages[1].content)
  assert.equal(data.sentence, say)
  assert.equal(data.context, publicLine)
  for (const term of [...marker, granted]) assert.ok(!JSON.stringify(sent).includes(term))
})

test('撤词、恢复同名词和收尾不让待发 Gemini 音频重新携带旧授权', async t => {
  const hold = gate()
  const { audioRequests } = transport(t, n => n === 1 ? hold.promise : '第二批公开发言。')
  const s = stream(t, 'gemini', { hints: manual + ',' + granted, ai: false, animate: false })
  s.sentence()
  s.sentence()
  await tick()
  const end = s.stop()
  s.client.context({ hints: manual })
  s.client.context({ hints: manual + ',' + granted })
  hold.resolve(publicLine)
  await end
  assert.equal(audioRequests.length, 2)
  assert.ok(audioRequests[0].includes(granted) && !audioRequests[1].includes(granted))
  assert.ok(audioRequests[1].includes(manual))
})

test('本机复听先于云端到达的公开内容不丢不重，撤销期间的旧复听不能回流', async t => {
  for (const update of ['none', 'add', 'revoke']) {
    const hold = gate()
    transport(t, () => hold.promise)
    const s = stream(t, 'gemini', { hints: granted, review: true, ai: false, animate: false,
      read: mode => ({ text: mode === 'review' ? granted : '' }) })
    s.sentence()
    const end = s.stop()
    await tick()
    assert.equal(s.client.sent.some(m => m.review), false)
    if (update === 'add') s.client.context({ hints: granted + ',' + manual })
    if (update === 'revoke') s.client.context({ hints: manual })
    hold.resolve(publicLine)
    await end
    assert.deepEqual(s.client.sent.filter(m => m.review).map(m => m.review), update === 'revoke' ? [] : [granted])
    assert.equal(s.client.finals()[0].final, publicLine)
  }
})

test('撤回与禁记同句出现时，原文清空仍应一并清掉先前授权的上下文', async t => {
  const { requests } = transport(t)
  const lines = ['撤回上一句，请不要记录。', say]
  const s = stream(t, 'whisper-speakers', { read: () => ({ text: lines.shift() }) })
  s.client.context({ hints: manual, recent: [{ text: marker[0] }] })
  s.sentence()
  await tick()
  s.sentence()
  await s.stop()
  assert.equal(s.client.finals()[0].final, '')
  assert.deepEqual(requests.map(r => r.data.sentence), [say, say])
  assert.ok(!JSON.stringify(requests).includes(marker[0]))
})

test('已封口的本机定稿晚到，千问纠错不能用已经撤回的前文', async t => {
  const hold = gate()
  const sent = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/tags')) return { json: async () => ({ models: [{ name: 'qwen3:4b', details: { format: 'gguf' } }] }) }
    sent.push(JSON.parse(JSON.parse(options.body).messages[1].content))
    return { json: async () => ({ message: { content: '{"choice":""}' } }) }
  })
  const s = stream(t, 'whisper', { ai: false, animate: false, read: () => hold.promise })
  s.client.context({ hints: granted, recent: [{ text: marker[0] }] })
  s.sentence()
  await tick()
  s.client.context({ hints: manual })
  hold.resolve({ text: say })
  await s.stop()
  assert.deepEqual(sent.map(r => [r.sentence, r.context]), [[say, '']])
})

test('本机别名定稿后云编排尚在排队，撤词时不再转发由该别名改写的句子', async t => {
  const { requests } = transport(t)
  const hold = gate()
  const s = stream(t, 'whisper', {
    ai: false, hints: manual + '=松竹,' + granted + '=晴舟',
    read: (_mode, ctx) => localReading({ text: '现场已布置晴舟。' }, ctx.correct),
    unlockPlanner: () => hold.promise,
  })
  s.sentence()
  await tick()
  assert.ok(s.client.finals()[0].final.includes(granted))
  s.client.context({ hints: manual + '=松竹' })
  hold.resolve()
  await s.stop()
  assert.ok(!JSON.stringify(requests).includes(granted))
  assert.ok(!s.client.sent.some(m => m.animation && m.text?.includes(granted)))
})

for (const provider of ['whisper', 'whisper-speakers']) {
  test(provider + ' 尚未送入本机的定稿不用撤回词和旧草稿，保留手选校音与段序', async t => {
    const hold = gate(), seen = []
    transport(t)
    const s = stream(t, provider, {
      hints: manual + '=松竹,' + granted + '=晴舟', ai: false, animate: false,
      read: (mode, ctx, previous, _hint, gap) => {
        if (mode !== 'final') return { text: '' }
        seen.push({ prompt: ctx.prompt, alias: ctx.correct('松竹和晴舟'), previous, gap })
        return seen.length === 1 ? hold.promise : localReading({ text: '松竹和晴舟均已到场。' }, ctx.correct)
      },
    })
    s.sentence()
    await tick()
    s.sentence()
    s.client.context({ hints: manual + '=松竹,新研讨组' })
    s.client.context({ hints: manual + '=松竹,' + granted + '=晴舟' })
    hold.resolve({ text: '入场完毕。' })
    await s.stop()
    assert.equal(seen.length, 2)
    assert.ok(seen[0].prompt.includes(granted))
    assert.ok(!JSON.stringify(seen[1]).includes(granted))
    assert.ok(!seen[1].prompt.includes('新研讨组'))
    assert.ok(seen[1].prompt.includes(manual))
    assert.equal(seen[1].alias, manual + '和晴舟')
    assert.deepEqual(s.client.finals().map(m => m.final), ['入场完毕。', manual + '和晴舟均已到场。'])
  })
}

test('百炼建立连接前已撤词，首次任务与讲者确认均应只含当前许可', async t => {
  transport(t)
  const s = stream(t, 'aliyun', { hints: manual + ',' + granted, ai: false, animate: false, title: '会场安排' })
  s.client.context({ hints: manual })
  s.open()
  s.sentence('本次安排已说明。')
  await s.stop()
  const task = s.remote.sent[0].payload
  assert.deepEqual(Object.keys(task.parameters.hotwords), [manual])
  assert.ok(!JSON.stringify(task).includes(granted))
  assert.deepEqual(s.client.sent.find(m => m.meta).meta.decoding.hotwords, [manual])
})

for (const provider of ['gemini', 'openai']) {
  test(provider + ' 单句复听先识别禁记，稍后到的同段定稿不能交给可选云服务', async t => {
    const hold = gate()
    const { requests } = transport(t, () => hold.promise)
    const s = stream(t, provider, { review: true, read: mode => ({ text: mode === 'review' ? '不要记录' + say : '' }) })
    s.open()
    s.client.phrase()
    if (s.remote) s.remote.event({ type: 'input_audio_buffer.committed', item_id: 'late' })
    const end = s.stop()
    await tick()
    assert.ok(s.client.sent.some(item => item.warning?.includes('禁记')))
    if (s.remote) s.remote.event({ type: sentenceEvent + 'completed', item_id: 'late', transcript: say })
    else hold.resolve(say)
    await end
    assert.deepEqual([requests.length, s.unlocks()], [0, 0])
    assert.deepEqual(s.client.finals().map(m => m.final), [''])
  })
}

test('五路语音各中断一次并切换服务，旧编排晚到不触发请求，新连接首包至收尾无旧词', async t => {
  let line
  const { requests, audioRequests } = transport(t, () => line)
  for (const [i, service] of services.entries()) {
    const hold = gate()
    line = '现在介绍' + marker[0] + '小组。'
    const old = stream(t, service, {
      hints: granted, ai: false, unlockPlanner: () => hold.promise, read: () => ({ text: line }),
    })
    old.open()
    old.client.context({ hints: granted, recent: [{ text: marker[2] }] })
    old.sentence(line)
    await tick()
    assert.equal(old.client.finals()[0].final, line)
    old.client.close()
    const offset = audioRequests.length
    line = publicLine
    const next = stream(t, services[(i + 1) % services.length], {
      hints: manual, ai: false, read: () => ({ text: line }),
    })
    next.open()
    hold.resolve()
    next.sentence(line)
    await next.stop()
    const packets = JSON.stringify([requests, audioRequests.slice(offset), next.client.sent, next.remote?.sent, next.workers])
    for (const word of [granted, marker[0], marker[2]]) assert.ok(!packets.includes(word))
    assert.ok(packets.includes(manual))
    assert.deepEqual(next.client.finals().map(m => m.final), [publicLine])
  }
  assert.deepEqual(requests.map(r => r.data.sentence), services.map(() => publicLine))
})

test('本机封口词表作为来源保留，实际解码进程仅收到当下仍获准的提示与校音', async t => {
  const { default: children } = await import('node:child_process')
  const { syncBuiltinESMExports } = await import('node:module')
  const { PassThrough } = await import('node:stream')
  const transport = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(), stdout: new PassThrough(), kill: () => transport.stdout.end(),
  })
  const stub = t.mock.method(children, 'spawn', () => transport)
  syncBuiltinESMExports()
  t.after(() => { stub.mock.restore(); syncBuiltinESMExports() })
  const written = []
  transport.stdin.on('data', chunk => written.push(JSON.parse(chunk)))
  const worker = createWorker('', false, () => {}, assert.fail)
  t.after(() => worker.stop())
  transport.stdout.write('{"ready":true}\n')
  const sealed = glossary(manual + '=松竹,' + granted + '=晴舟')
  const permitted = glossary(manual + '=松竹')
  const job = worker.run(Buffer.from([9]), 'final', '', '', undefined, sealed, permitted)
  transport.stdout.write('{"text":"松竹和晴舟已入场。"}\n')
  const result = await job
  assert.ok(sealed.prompt.includes(granted))
  assert.equal(written.length, 1)
  assert.equal(written[0].hints, manual)
  assert.equal(result.text, manual + '和晴舟已入场。')
  assert.ok(!JSON.stringify([written, result]).includes(granted))
})

test('更早原稿要求不公开时，迟到的分歧复听也必须在撤词后重新核对别名', async t => {
  const hold = gate()
  const { requests } = transport(t)
  const s = stream(t, 'whisper', {
    hints: granted + '=晴舟',
    read: async (_mode, ctx) => {
      await hold.promise
      return localReading({ text: '晴舟已经到场。', heard: '这里不外传。' }, ctx.correct)
    },
  })
  s.sentence()
  await tick()
  s.client.context({ hints: manual })
  hold.resolve()
  await s.stop()
  assert.equal(requests.length, 0)
  assert.ok(!JSON.stringify(s.client.sent).includes(granted))
  assert.deepEqual(s.client.sent.filter(m => m.gapReview).map(m => m.review), ['晴舟已经到场。'])
})
