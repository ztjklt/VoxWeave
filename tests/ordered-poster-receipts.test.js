import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { setImmediate as turn } from 'node:timers/promises'
import { connectSpeech } from '../server/speech.js'
import { accountScope } from '../src/accountScope.js'
import { microphoneLink } from '../src/recording.js'
import { drafts } from '../src/listen.js'
import { posterFragments } from '../src/engine/captureVeto.js'
import { posterReading } from '../src/engine/posterTiming.js'
import { pendingPosterBan, posterCaptionPrefix } from '../src/posterVeto.js'
import { posterImageState, posterShortcut } from '../src/engine/posterControl.js'

test('内存链路计数只跟随本段已接收的完整块，换连接后旧选择、积压结果和复制包无效', async () => {
  // In-memory receiver. No network, hardware, timestamp edits or real user settings.
  accountScope.observe('00000000-0000-0000-0000-000000000001.1.0.0.0')
  const wires = [], clocks = [], faults = []
  let option, prior, final, replay, received = 0
  function connect(access) {
    const local = new EventEmitter()
    local.readyState = 1
    local.close = () => {
      if (local.readyState !== 1) return
      local.readyState = 3
      local.emit('close')
    }
    let remote, blocks = 0, queued
    class Remote extends EventEmitter {
      readyState = 1
      constructor() { super(); remote = this }
      send(raw) { if (typeof raw === 'string') this.id ||= JSON.parse(raw).header.task_id }
      close() { this.readyState = 3 }
    }
    const emit = (event, sentence) => remote.emit('message', JSON.stringify({
      header: { event, task_id: remote.id }, payload: { output: { sentence } },
    }))
    const ws = {
      readyState: 1,
      open() { this.onopen(); remote.emit('open'); emit('task-started') },
      close() { this.readyState = 3 },
      finish() { emit('task-finished') },
      dispose: local.close,
      send(raw) {
        if (!remote) return connectSpeech(local, { DASHSCOPE_WORKSPACE: 'memory' }, 'aliyun', '', Remote,
          { preview: true, speakers: [], accountActive: access.valid })
        const binary = typeof raw !== 'string'
        if (binary) { assert.equal(raw.byteLength, 4800); blocks++ }
        local.emit('message', Buffer.from(raw), binary)
      },
      edge() { return blocks * 100 },
      receive(id, text, start, complete) {
        emit('result-generated', { sentence_id: id, text, begin_time: start, end_time: this.edge(), sentence_end: complete })
      },
    }
    local.send = raw => {
      const packet = JSON.parse(raw)
      if (packet.final) ws.last = raw
      if (ws.hold && packet.partial) { queued = raw; return }
      if (queued && packet.final) { ws.onmessage({ data: queued }); queued = null }
      ws.onmessage({ data: raw })
    }
    wires.push(ws)
    return ws
  }
  const link = microphoneLink({
    service: 'aliyun', hints: '', connect, start() {}, finish(error) { if (error) faults.push(error) },
    report(packet) {
      if (packet.vocabularyBoundary) { prior = option = undefined; return }
      if (!packet.final && !packet.partial) return
      received++
      assert.ok(!('limitedPrefix' in packet))
      assert.equal(posterReading({ ...packet }, option, prior), undefined)
      if (packet.audioSpan) clocks.push({ ...packet.audioSpan })
      prior = posterReading(packet, option, prior)
      if (packet.private && packet.final) final = prior
    },
  })
  const frames = n => { for (let i = 0; i < n; i++) link.frame(new Uint8Array(4800)) }
  async function record(permit, held = false) {
    const ws = wires.at(-1)
    ws.open()
    if (replay) {
      const before = received
      replay.onmessage({ data: replay.last })
      assert.equal(received, before)
    }
    option = permit
    final = undefined
    const begin = ws.edge()
    frames(8)
    ws.receive(1, '请看地层剖面图。', begin, true)
    await turn()
    frames(1)
    const next = ws.edge()
    frames(3)
    ws.hold = held
    ws.receive(2, '请不要展示', next, false)
    await turn()
    frames(4)
    ws.receive(2, '请不要展示这张图。', next, true)
    await turn()
    return final
  }
  async function renew() {
    assert.equal(link.changeVocabulary(), true)
    replay = wires.at(-1)
    replay.finish()
    await turn()
    assert.equal(option, undefined)
  }
  try {
    const first = Object.freeze({}), fresh = Object.freeze({})
    assert.equal((await record(first)).permit, first)
    await renew()
    assert.equal(await record(first), undefined)
    await renew()
    assert.equal(await record(undefined), undefined)
    await renew()
    const result = await record(fresh)
    assert.equal(result.permit, fresh)
    assert.equal(result.begin, wires.slice(0, -1).reduce((sum, ws) => sum + ws.edge(), 0) + clocks.at(-1).startMs)
    assert.ok(clocks.every(span => span.startMs === clocks[0].startMs && span.endMs === clocks[0].endMs))
    await renew()
    assert.equal(await record(Object.freeze({}), true), undefined)
    assert.deepEqual(faults, [])
    const lost = wires.at(-1)
    const count = wires.length
    lost.onclose()
    const seen = received
    lost.onmessage({ data: lost.last })
    assert.equal(received, seen)
    assert.equal(wires.length, count)
    assert.equal(link.changeVocabulary(), false)
    assert.equal(faults.length, 1)
    assert.match(faults[0], /中断/u)
  } finally {
    link.cancel()
    for (const ws of wires) ws.dispose()
  }
})

test('局部禁投前缀在字幕前暂缓，不能冒充独立禁令，也不能吞掉改口后的公开定稿', () => {
  const projection = { posterSources: ['local'] }
  const observe = posterFragments(), shown = []
  const session = { id: 'local', records: [], outline: [] }
  const merge = drafts({ text: t => shown.push(t), clear() {} }, () => session)
  for (const partial of ['不', '不要', '不要再', '不要再展']) {
    const packet = { id: 'part', partial, replace: true }
    observe(packet, projection)
    assert.ok(packet.screenPending && packet.private)
    assert.equal(pendingPosterBan(packet), false)
    merge(packet)
  }
  assert.deepEqual(shown, [])
  const final = { id: 'part', final: '不要再耽搁时间了。' }
  observe(final, projection)
  merge(final)
  assert.deepEqual(shown, [final.final])
  const half = { id: 'next', partial: '先别展示', private: true, replace: true }
  for (const prefix of ['请暂时不要把', '请别把这张原图展', '这幅图，请', '不要把那张图放到大'])
    assert.equal(posterCaptionPrefix(prefix), true)
  for (const ordinary of ['不要忘了开窗', '请看水流', '这张图说明了什么'])
    assert.equal(posterCaptionPrefix(ordinary), false)
  assert.equal(pendingPosterBan(half), true)
  assert.equal(pendingPosterBan({ ...half, partial: '先别展示这张图' }), true)
  assert.equal(pendingPosterBan({ ...half, replayed: true }), false)
  assert.equal(pendingPosterBan(half, '接下来我念一段引文。'), false)
})

test('等待解码不构成手势，旧像素、错误来源和非可信按键均不能执行', () => {
  const p = { id: 'a', image: 'source', poster: true }
  const graph = { activeId: p.id, branches: [{ groups: [{ items: [p] }] }] }
  const image = { isConnected: true, getAttribute: () => p.image, complete: false, currentSrc: p.image,
    naturalWidth: 2, naturalHeight: 3, getBoundingClientRect: () => ({ top: 2, left: 2, bottom: 5, right: 4, width: 2, height: 3 }) }
  const state = patch => posterImageState(graph, { ...image, ...patch }, 800, 600)
  assert.equal(state({}), 'loading')
  assert.equal(state({ complete: true }), 'ready')
  for (const patch of [{ currentSrc: 'old' }, { isConnected: false }, { naturalWidth: 0 }, { getAttribute: () => 'other' }])
    assert.equal(state({ complete: true, ...patch }), undefined)
  assert.equal(posterShortcut({ code: 'KeyH', shiftKey: true, altKey: true, isTrusted: false }), undefined)
})
