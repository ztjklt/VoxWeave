import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { EventEmitter } from 'node:events'
import { captionTiming } from '../src/captionTiming.js'
import { captionChannel } from '../src/fieldVoice.js'
import { drafts } from '../src/listen.js'
import { publicationRights, revoked } from '../src/engine/publication.js'
import { connectFun } from '../server/funAsr.js'

test('测量默认关闭，按本窗口采样时钟记录可见版本，不携带文字、回传 ID 或真实发言人', () => {
  const seen = [], sent = [], remote = [], local = [], receiver = captionChannel(undefined, () => 0)
  receiver.observeTiming((e) => remote.push(e))
  const voice = captionChannel((e) => {
    sent.push(e)
    receiver.receive(e)
  }, () => 0)
  assert.equal(voice.timing.attach(() => 0), undefined)
  const off = voice.observeTiming((e) => local.push(e))
  const listen = drafts(voice, () => ({ outline: [], records: [] }))
  voice.subscribe((e) => seen.push(e))
  voice.configure('s', true)
  voice.connect(true)
  const clock = voice.timing.attach(() => 9012)
  clock.sample(9000 * 24, 1200)
  const id = 'private-source-handle', speaker = '本机发言人'
  listen({ id, speaker, partial: '今日', replace: true, audioSpan: { startMs: 0, endMs: 35 } })
  assert.equal(local[0].audioMs, 62)
  assert.equal(local[0].speakerAssigned, true)
  assert.equal(local[0].startMs, 0)
  assert.equal(local[0].endMs, 35)
  const first = voice.timing.ticket(seen[0])
  listen({ id, speaker, partial: '今日天气', replace: true })
  const ticket = voice.timing.ticket(seen[1])
  assert.equal(ticket.version, 2)
  voice.timing.frame(first, 'afterFrame', true) // superseded before paint
  voice.timing.frame(ticket, 'frame', false, { from: 0, until: 3, stable: 2, raw: '不记录' })
  voice.level(0.37)
  voice.timing.meterFrame(voice.timing.ticket(seen.at(-1)), true)
  listen({ id, speaker, at: 0.01, to: 0.05, final: '今日天气。' })
  assert.equal(local.at(-1).startMs, 10)
  assert.equal(local.at(-1).endMs, 50)
  assert.equal(local.at(-1).version, 3)
  voice.clear('revoked')
  assert.equal(local.at(-1).reason, 'revoked')
  assert.equal(remote.at(-1).reason, 'explicit')
  assert.deepEqual(local.map((r) => r.kind), ['packet', 'packet', 'frame', 'meter', 'meterFrame', 'packet', 'clear'])
  assert.deepEqual(remote.map((r) => r.kind), ['packet', 'packet', 'meter', 'packet', 'clear'])
  assert.deepEqual(local.filter((e) => e.kind === 'packet').map((e) => e.version), [1, 2, 3])
  assert.equal(local.find((e) => e.kind === 'meter').sampleMs, 50)
  assert.equal(local.find((e) => e.kind === 'meter').skewMs, 0)
  assert.doesNotMatch(JSON.stringify({ local, remote }), /今日|天气|本机发言人|不记录|private-source-handle/u)
  assert.doesNotMatch(JSON.stringify(sent), /startMs|endMs|skewMs|audioMs|atMs|speaker|source|version|revoked/u)
  off()
  clock.detach()
  listen({ id: 'next', final: '另一句话。' })
  assert.equal(local.length, 7)
})

test('未授权的整句话及随后改写不得留下包，诊断回调异常不影响正常显示', () => {
  const records = [], visible = []
  const ch = captionChannel()
  ch.observeTiming(() => { throw Error('sink stopped') })
  ch.observeTiming((r) => records.push(r))
  ch.subscribe((e) => visible.push(e))
  const merge = drafts(ch, () => ({ records: [], outline: [] }))
  merge({ id: 'a', partial: '关闭期间已开始' })
  ch.configure('s', true)
  merge({ id: 'a', final: '关闭期间已开始。' })
  merge({ id: 'b', partial: '内容', private: true })
  merge({ id: 'b', final: '公开的样子。' })
  assert.deepEqual(records, [])
  merge({ id: 'c', partial: '天气转晴' })
  merge({ id: 'c', final: '' })
  assert.equal(visible.length, 2)
  assert.equal(records.at(-1).reason, 'emptyFinal')
  ch.text('下一句', false, {})
  ch.clear('不可记录这条输入')
  assert.equal(records.at(-1).reason, 'explicit')
})

test('采样计数与实际输入间隙保留，分离停收和下一场时钟', () => {
  const rows = []
  const probe = captionTiming(() => 100)
  probe.observe((r) => rows.push(r))
  const mic = probe.attach(() => 819)
  mic.sample(18000, 1200)
  probe.incoming({ serial: 1, text: '现场' }, { startMs: 15, endMs: 12 })
  mic.sample(19536, 2400)
  probe.incoming({ level: 0.2 })
  assert.equal(rows[0].endMs, undefined)
  assert.equal(rows[1].skewMs, 14)
  assert.equal(rows[1].audioMs, 119)
  assert.equal(rows[1].sampleMs, 100)
  const second = probe.attach(() => 350)
  mic.detach()
  second.sample(8400, 1200)
  probe.incoming({ serial: 2, text: '下场' })
  assert.equal(rows.at(-1).audioMs, 50)
  second.detach()
  probe.incoming({ serial: 3, text: '无音频' })
  assert.equal(rows.at(-1).audioMs, undefined)
})

test('普通重排和新增不清空字幕，真正撤回后丢弃旧尾句，下一整句可继续', () => {
  const records = [], shown = []
  const voice = captionChannel()
  voice.observeTiming((e) => records.push(e))
  voice.subscribe((e) => shown.push(e))
  voice.configure('s', true)
  const live = { id: 's', outline: [], records: [] }
  const merge = drafts(voice, () => live)
  let rights
  const update = (rows) => {
    const next = publicationRights(live, { blocked: new Set() }, rows, false)
    if (revoked(rights, next)) voice.clear('revoked')
    rights = next
    voice.configure('s', true)
  }
  const a = { sourceId: 'a', text: '首条', revision: 1 }
  const b = { sourceId: 'b', text: '下一条', revision: 1 }
  update([a])
  merge({ id: 'one', partial: '第一句' })
  for (let i = 0; i < 40; i++) update(i % 2 ? [a, b] : [b, a])
  merge({ id: 'one', partial: '继续补充' })
  assert.equal(shown.at(-1).text, '第一句继续补充')
  assert.equal(records.filter((r) => r.kind === 'clear').length, 0)
  update([{ ...a, revision: 2 }, b])
  merge({ id: 'one', final: '第一句结束。' })
  assert.deepEqual(shown.at(-1), { clear: true })
  assert.equal(records.at(-1).reason, 'revoked')
  merge({ id: 'two', partial: '新的完整话轮' })
  assert.equal(shown.at(-1).text, '新的完整话轮')
  assert.equal(records.filter((r) => r.kind === 'clear').length, 1)
})

test('时钟断开或诊断脚本改写测量标记，不阻塞字幕，不生成虚构音频时刻', () => {
  const seen = [], shown = []
  const voice = captionChannel()
  voice.configure('s', true)
  voice.subscribe((e) => shown.push(e))
  const off = voice.observeTiming((e) => seen.push(e))
  const clock = voice.timing.attach(() => { throw Error('closed') })
  clock.sample(1200, 1200)
  voice.text('当下', false, {})
  const ticket = voice.timing.ticket(shown.at(-1))
  assert.ok(Object.isFrozen(ticket) && Object.isFrozen(seen[0]))
  assert.equal(seen[0].audioMs, undefined)
  assert.throws(() => { ticket.secret = '不应出现' }, TypeError)
  voice.timing.frame(ticket, 'commit', true)
  assert.equal(seen.length, 2)
  assert.equal(shown.length, 1)
  off()
  voice.timing.frame(ticket, 'afterFrame', true)
  assert.equal(seen.length, 2)
})

test('50 毫秒工作线程计数精确到样本，语音包逐字节保持原样', () => {
  const messages = []
  let mic
  const runtime = {
    currentFrame: 0,
    AudioWorkletProcessor: class {
      port = { postMessage: (m, transfer) => messages.push(structuredClone(m, { transfer })) }
    },
    registerProcessor(_, Worklet) {
      mic = new Worklet({ processorOptions: { meter: true, clock: true } })
    },
  }
  runInNewContext(readFileSync(new URL('../src/pcm.js', import.meta.url), 'utf8'), runtime)
  const input = Float32Array.from({ length: 4800 }, (_, i) => Math.cos(i / 30) * 0.8)
  for (let i = 0; i < input.length; i += 128) {
    runtime.currentFrame = 8192 + i
    mic.process([[input.subarray(i, i + 128)]])
  }
  const meters = messages.filter((m) => 'rms' in m)
  assert.deepEqual(meters.map((m) => m.samples), [1200, 2400, 3600, 4800])
  assert.ok(meters.every((m) => m.frame - m.samples === 8192))
  const frames = messages.filter((m) => m.byteLength === 4800)
  assert.equal(frames.length, 2)
  assert.deepEqual(frames.flatMap((m) => [...new Int16Array(m)]), Array.from(input, (x) => Math.round(32767 * x)))
})

test('实时识别仅透传服务实际给出的子句区间，不把未定稿当作会话时长', () => {
  let socket, task
  const output = []
  class Fake extends EventEmitter {
    constructor() {
      super()
      socket = this
    }
    send(message) { task = JSON.parse(message).header.task_id }
    close() {}
  }
  const link = connectFun({ DASHSCOPE_WORKSPACE: 'offline-fixture' }, '', {
    liveCanvas: true, send: (item) => output.push(item),
  }, Fake)
  socket.emit('open')
  for (const end_time of [undefined, 0, 30, 100]) {
    socket.emit('message', JSON.stringify({
      header: { event: 'result-generated', task_id: task },
      payload: { output: { sentence: { sentence_id: 9, text: '片段', begin_time: 40, end_time } } },
    }))
  }
  assert.ok(output.slice(0, 3).every((i) => !i.audioSpan))
  assert.deepEqual(output[3].audioSpan, { startMs: 40, endMs: 100 })
  assert.ok(output.every((i) => !('to' in i) && !('at' in i) && !('final' in i)))
  link.close()
})
