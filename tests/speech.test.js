import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { segmenter, connectSpeech, transcriptionSettings } from '../server/speech.js'
import { wav, services, cover, summarize } from '../server/providers.js'
import { makeMeter } from '../server/usage.js'
const speech = Buffer.alloc(4800, 9),
  quiet = Buffer.alloc(4800)
class Socket extends EventEmitter {
  readyState = 1
  messages = []
  send(msg) {
    this.messages.push(JSON.parse(msg))
  }
  event(item) {
    this.emit('message', JSON.stringify(item))
  }
  close() {
    if (this.readyState === 1) {
      this.readyState = 3
      this.emit('close')
    }
  }
}
test('Silence is not sent alone. Preserve pre-roll, stop on silence and cap long turns', () => {
  let n = 0,
    turns = []
  const input = segmenter(
    () => n++,
    () => {
      turns.push(n)
      n = 0
    },
  )
  const play = (buf, n) => {
    for (let i = 0; i < n; i++) input.frame(buf)
  }
  play(quiet, 15)
  assert.equal(n, 0)
  play(speech, 2)
  play(quiet, 6)
  play(speech, 127)
  input.finish()
  assert.deepEqual(turns, [11, 125, 2])
  assert.equal(wav(speech).readUInt32LE(24), 24000)
  assert.equal(wav(speech).readUInt32LE(40), 4800)
})
test('No keys by default. Mixed-language context and Chinese keyword spelling', () => {
  assert.deepEqual(services({}), { openai: false, gemini: false })
  const settings = transcriptionSettings('林知夏、Forma，<GPT>；ASR')
  assert.equal(settings.model, 'gpt-live-transcribe')
  assert.deepEqual(transcriptionSettings('产品\r名称').keywords, ['产品', '名称'])
  assert.deepEqual(settings.languages, ['zh-cn', 'en'])
  assert.deepEqual(settings.keywords, ['林知夏', 'Forma', 'GPT', 'ASR'])
})
test('Mock realtime socket delivers partials but commits final turns in audio order', () => {
  const client = new Socket()
  let remote
  class Mock extends Socket {
    constructor() {
      super()
      remote = this
    }
  }
  const meter = makeMeter(null)
  connectSpeech(client, { meter }, 'openai', '中文', Mock)
  remote.emit('open')
  assert.equal(remote.messages[0].session.type, 'transcription')
  remote.event({ type: 'session.updated' })
  for (const id of ['a', 'b']) {
    client.emit('message', speech, true)
    for (let i = 0; i < 6; i++) client.emit('message', quiet, true)
    remote.event({ type: 'input_audio_buffer.committed', item_id: id })
  }
  client.emit('message', Buffer.from('stop'), false)
  remote.event({ type: 'conversation.item.input_audio_transcription.delta', item_id: 'b', delta: '未完' })
  remote.event({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'b',
    transcript: '第二句',
    usage: { type: 'duration', seconds: 1 },
  })
  assert.equal(client.messages.find((m) => m.partial)?.partial, '未完')
  assert.ok(!client.messages.some((m) => m.final))
  remote.event({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'a',
    transcript: '第一句',
    usage: { type: 'tokens', input_tokens: 8, output_tokens: 2, total_tokens: 10 },
  })
  assert.deepEqual(client.messages.filter((m) => m.final || m.end), [
    { final: '第一句', id: 'a', at: 0, speakerNote: '未区分发言人' },
    { final: '第二句', id: 'b', at: 0.7, speakerNote: '未区分发言人' },
    { end: true },
  ])
  const stats = meter.report().providers.openai
  assert.equal(stats.calls, 2)
  assert.equal(stats.tokens, 10)
  assert.equal(stats.seconds, 1.7)
})
test('Gemini final segment drains on stop with WAV and transcription context', async (t) => {
  let body
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    body = JSON.parse(options.body)
    return Response.json({ candidates: [{ content: { parts: [{ text: '湖面上只有一叶小舟。' }] } }] })
  })
  const client = new Socket()
  const closed = new Promise((resolve) => client.on('close', resolve))
  connectSpeech(client, {}, 'gemini', '一叶小舟')
  client.emit('message', speech, true)
  client.emit('message', Buffer.from('stop'), false)
  await closed
  const parts = body.contents[0].parts
  assert.equal(Buffer.from(parts[1].inlineData.data, 'base64').subarray(0, 4).toString(), 'RIFF')
  assert.match(parts[0].text, /一叶小舟/)
  assert.equal(client.messages.find((m) => m.final)?.final, '湖面上只有一叶小舟。')
})
for (const provider of ['gemini', 'openai']) {
  test('Mock ' + provider + ' outline and cover preserve order and reject unsupported numbers', async (t) => {
    const first = { label: '行程', points: ['坐船游湖'] }
    const second = { label: '路费', points: ['单程 20 元'] }
    const reply = { branches: [second, first] }
    t.mock.method(globalThis, 'fetch', async (_url, opts) => {
      const body = JSON.parse(opts.body)
      const text = JSON.stringify(reply)
      const image = body.n || body.generationConfig?.responseModalities
      return Response.json(
        provider === 'gemini'
          ? {
              candidates: [
                {
                  content: {
                    parts: [image ? { inlineData: { mimeType: 'image/png', data: 'iVBORw==' } } : { text }],
                  },
                },
              ],
            }
          : image
            ? { data: [{ b64_json: 'iVBORw==' }] }
            : { output: [{ content: [{ type: 'output_text', text }] }] },
      )
    })
    const args = { title: '湖边', text: '单程 20 元', previous: [first] }
    assert.deepEqual(await summarize({}, provider, args), [first, second])
    assert.match(await cover({}, provider, args), /^data:image\/png/)
    await assert.rejects(() => summarize({}, provider, { ...args, text: '单程 40 元' }), /原文没有/)
    reply.branches = [second]
    await assert.rejects(() => summarize({}, provider, args), /变化较大/)
  })
}

test('导入录音无本机 Whisper 时可回退 Fun-ASR：pace 回 more 并按序下发定稿', () => {
  const client = new Socket()
  let remote
  class Mock extends Socket {
    constructor() {
      super()
      remote = this
    }
  }
  connectSpeech(
    client,
    { DASHSCOPE_API_KEY: 'test-key', DASHSCOPE_WORKSPACE: 'ws-test', meter: makeMeter(null) },
    'aliyun',
    '中文',
    Mock,
    { preview: false, animation: false },
  )
  remote.emit('open')
  const task_id = remote.messages[0].header.task_id
  remote.event({ header: { task_id, event: 'task-started' } })
  assert.ok(client.messages.some((m) => m.ready))
  client.emit('message', Buffer.from('pace'), false)
  assert.ok(client.messages.some((m) => m.more), '导入回退仍按 pace 控制送帧节奏')
  remote.event({
    header: { task_id, event: 'result-generated' },
    payload: {
      output: {
        sentence: {
          sentence_id: 1,
          sentence_end: true,
          begin_time: 0,
          end_time: 1200,
          text: '读者从南门入场。',
        },
      },
    },
  })
  assert.ok(client.messages.some((m) => m.final === '读者从南门入场。'))
  client.emit('message', Buffer.from('stop'), false)
  remote.event({ header: { task_id, event: 'task-finished' } })
  assert.ok(client.messages.some((m) => m.end))
})

test('本机听写实时推 partial 与每三句一次 progress，且不影响 final 顺序', async () => {
  const client = new Socket()
  let finals = 0
  const worker = (hints, group, ready) => {
    ready()
    return {
      setContext() {},
      stop() {},
      run: async (_pcm, mode) => ({
        text: mode === 'draft' ? '正在听写' : '第' + ++finals + '句。',
      }),
    }
  }
  connectSpeech(client, {}, 'whisper', '', undefined, {
    preview: true,
    animation: false,
    waitAfterMs: 0,
    worker,
  })
  // Pace frames as the browser does (100 ms apart) so speculative drafts can
  // finish before the phrase boundary invalidates them.
  for (let i = 0; i < 36; i++) {
    client.emit('message', i % 12 < 4 ? speech : quiet, true)
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  await new Promise((resolve) => setTimeout(resolve, 30))
  const partials = client.messages.filter((m) => m.partial)
  assert.ok(partials.length, '现场收音应持续推送未定稿 partial')
  assert.ok(partials.every((m) => m.replace && Number.isFinite(m.at)))
  assert.deepEqual(
    client.messages.filter((m) => m.final).map((m) => m.final),
    ['第1句。', '第2句。', '第3句。'],
  )
  const progress = client.messages.filter((m) => m.progress)
  assert.equal(progress.length, 1)
  assert.equal(progress[0].progress.finals, 3)
  assert.equal(progress[0].progress.at, 3.6)
  assert.ok(Number.isInteger(progress[0].progress.pending))
})

test('口误随 final 下发 repair 标记，原文不改写且不为口误排动画', async () => {
  const client = new Socket()
  const lines = ['美方敦促中方', '中方敦促美方', '双方同意继续磋商']
  let n = 0
  let planned = 0
  const worker = (hints, group, ready) => {
    ready()
    return {
      setContext() {},
      stop() {},
      run: async (_pcm, mode) => ({ text: mode === 'draft' ? '' : lines[Math.min(n++, lines.length - 1)] }),
    }
  }
  connectSpeech(client, {}, 'whisper', '', undefined, {
    preview: true,
    animation: true,
    waitAfterMs: 0,
    async disambiguate() {
      await new Promise((resolve) => setTimeout(resolve, 60))
      return null
    },
    worker,
    planAnimation: async () => {
      planned++
      return { animation: { scene: 'concept', motion: 'emerge', subjects: ['磋商'], duration: 2 } }
    },
  })
  for (let i = 0; i < 36; i++) {
    client.emit('message', i % 12 < 4 ? speech : quiet, true)
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  // The last phrase includes a homophone (磋商 / 搓商). Completion is the
  // protocol's end event, independent of the speed of a local model.
  const closed = new Promise((resolve) => client.once('close', resolve))
  client.emit('message', Buffer.from('stop'), false)
  await closed
  assert.equal(client.messages.at(-1).end, true)
  const finals = client.messages.filter((m) => m.final)
  assert.deepEqual(
    finals.map((m) => m.final),
    lines,
    '原文逐字保留，不因口误改写或删除',
  )
  assert.equal(finals[0].repair, undefined)
  assert.equal(finals[1].repair.selfCorrection, true)
  assert.equal(planned, 2, '仅对两句有效发言排动画')
})

test('会话建立下发 meta，未启用分人时显式标注发言人状态', async () => {
  const client = new Socket()
  const worker = (hints, group, ready) => {
    ready()
    return { setContext() {}, stop() {}, run: async () => ({ text: '读者从南门入场' }) }
  }
  connectSpeech(client, {}, 'whisper', '', undefined, {
    preview: true,
    animation: false,
    worker,
    title: '春日书展',
    speakers: ['林知夏'],
  })
  const meta = client.messages.find((m) => m.meta)?.meta
  assert.equal(meta.title, '春日书展')
  assert.equal(meta.speakerMode, 'not-separated')
  assert.equal(meta.speakerNote, '未区分发言人')
  assert.deepEqual(meta.speakers, ['林知夏'])
  assert.ok(!Number.isNaN(Date.parse(meta.startedAt)))
  for (let i = 0; i < 12; i++) client.emit('message', i < 4 ? speech : quiet, true)
  await new Promise((resolve) => setTimeout(resolve, 20))
  const final = client.messages.find((m) => m.final)
  assert.equal(final.speaker, undefined, '未分人时不伪造发言人身份')
  assert.equal(final.speakerNote, '未区分发言人')
})
