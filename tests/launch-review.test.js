import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { launchChanges, termPreview, liveTermState } from '../src/launchReview.js'
import { presentationHintList } from '../src/presentationMaterials.js'
import { buildAsrContext } from '../server/asrContext.js'
import { connectSpeech, transcriptionSettings } from '../server/speech.js'
import { microphoneLink } from '../src/recording.js'

test('a missing credential cannot silently redirect speech or writing', () => {
  const available = { whisper: true, openai: true, deepseek: false, aliyun: false }
  const actual = { speech: 'whisper', writer: 'openai' }
  const saved = { speech: 'aliyun', writer: 'deepseek' }
  const both = launchChanges(available, 'voice', actual, {}, saved)
  assert.deepEqual(both.map(d => d.task), ['speech', 'writer'])
  assert.deepEqual(launchChanges(available, 'voice', actual, actual, saved), [])
  assert.deepEqual(launchChanges(available, 'text', actual, {}, saved).map(d => d.task), ['writer'])
  assert.equal(launchChanges(available, 'file', actual, { fileSpeech: 'aliyun' }, saved).length, 2)
  assert.equal(launchChanges(available, 'voice', actual, {}, {}).length, 0)
  assert.deepEqual(launchChanges({ ...available, waiting: true }, 'voice', actual, {}, saved), [])
})

class Connection extends EventEmitter {
  data = []
  readyState = 1
  send(message) { this.data.push(JSON.parse(message)) }
  event(message) { this.emit('message', JSON.stringify(message)) }
  context(frame) { this.emit('message', Buffer.from('context:' + JSON.stringify(frame)), false) }
  close() { if (this.readyState === 1) { this.readyState = 3; this.emit('close') } }
}
function session(hints) {
  const local = new Connection()
  let remote
  class Mock extends Connection {
    constructor() { super(); remote = this }
  }
  connectSpeech(local, { DASHSCOPE_WORKSPACE: 'sandbox' }, 'aliyun', hints, Mock, { title: '受控' })
  remote.emit('open')
  const cmd = remote.data[0]
  function start() {
    remote.event({ header: { event: 'task-started', task_id: cmd.header.task_id }, payload: {} })
    return local.data.find(d => d.meta)?.meta.decoding
  }
  return { local, remote, start, cmd }
}
function matchSent(hints, exceeded) {
  const preview = termPreview(hints, exceeded)
  const { start, cmd, local } = session(hints)
  try {
    const state = start()
    const expected = buildAsrContext({ hints })
    assert.deepEqual(Object.keys(cmd.payload.parameters.hotwords || {}), preview.hotwords)
    assert.deepEqual(state.hotwords, preview.hotwords)
    assert.deepEqual(state.terms, preview.terms)
    assert.deepEqual(expected.terms, preview.terms)
    if (preview.terms.length)
      assert.equal(cmd.payload.input.context[0].content[0].text, expected.funContext)
    return preview
  } finally { local.close() }
}
for (const count of [23, 24, 25]) {
  test('hotword preview follows run-task, manual first, count ' + count, () => {
    const names = Array.from({ length: count - 1 }, (_, i) => '词组' + i)
    const doc = { terms: names.map(name => ({ name, selected: true, quickGranted: true })) }
    const { hints, exceeded } = presentationHintList(doc, '手填词')
    const { hotwords, excluded } = matchSent(hints, exceeded)
    assert.deepEqual(hotwords, ['手填词', ...names].slice(0, 24))
    assert.equal(excluded.length, Math.max(0, count - 24))
  })
}
for (const count of [159, 160, 161]) {
  test('aggregate ' + count + ' characters', () => {
    const words = [...Array.from({ length: 15 }, (_, i) => '词'.repeat(8) + String(i).padStart(2, '0')), '界'.repeat(count - 150)]
    const result = matchSent(words.join('，'))
    assert.equal(result.hotwords.length, count > 160 ? 15 : 16)
    if (count > 160) assert.match(result.excluded[0].reason, /160/)
  })
}
for (const n of [14, 15, 16]) {
  test('term length ' + n + ', aliases are never hotwords', () => {
    const name = '海'.repeat(n)
    const result = matchSent(name + '=其他叫法')
    assert.deepEqual(result.terms, [name])
    assert.deepEqual(result.textOnly, n === 16 ? [name] : [])
    assert.equal(result.hotwords.length, +(n <= 15))
  })
}
for (const length of [599, 600, 601]) {
  test('do not split name at input length ' + length, () => {
    const value = '词条=' + '写'.repeat(length - 7) + ',新名称'
    assert.equal(value.length, length)
    const list = presentationHintList({ terms: [{ name: '新名称', selected: true }] }, value.slice(0, -4))
    const preview = matchSent(list.hints, list.exceeded)
    assert.deepEqual(preview.terms, length > 600 ? ['词条'] : ['词条', '新名称'])
    if (length > 600) assert.match(preview.excluded[0].reason, /600/)
  })
}
test('10 replacement, withdrawal and restart cycles use only active names', () => {
  for (let i = 0; i < 10; i++) {
    const before = '旧物' + i, after = '新物' + i
    const { local, remote, start } = session(before)
    try {
      const run = start()
      local.context({ hints: after, recent: [], outline: [] })
      const update = remote.data.at(-1)
      assert.equal(update.header.action, 'continue-task')
      assert.ok(!JSON.stringify(update).includes(before))
      assert.ok(JSON.stringify(update).includes(after))
      assert.equal(update.payload.parameters?.hotwords, undefined)
      run.sentTerms = local.data.at(-1).hintsSent
      const viewed = liveTermState(after, run)
      assert.deepEqual(viewed.active, [])
      assert.equal(viewed.removed, 1)
      assert.deepEqual(viewed.pending, [after])
      assert.deepEqual(viewed.textOnly, [after])
      assert.ok(!JSON.stringify(viewed).includes(before))
      local.context({ hints: '' })
      assert.deepEqual(local.data.at(-1).hintsSent, [])
      assert.doesNotMatch(JSON.stringify(remote.data.at(-1)), /旧物|新物/)
      assert.deepEqual(liveTermState(after, { ...run, hotwords: matchSent(after).hotwords }).pending, [])
    } finally { local.close() }
  }
})
test('context arriving before ready does not rewrite the task-level hotword receipt', () => {
  const { local, start } = session('先前名称')
  try {
    local.context({ hints: '其他名称' })
    assert.deepEqual(start().hotwords, ['先前名称'])
    local.context({ hints: '其他名称' })
    assert.deepEqual(local.data.at(-1).hintsSent, ['其他名称'])
  } finally { local.close() }
})
test('empty context update cannot inherit removed OpenAI keywords', () => {
  const data = transcriptionSettings('旧词=其他写法', buildAsrContext({ hints: '' }))
  assert.deepEqual(data.keywords, [])
  assert.doesNotMatch(JSON.stringify(data), /旧词|其他写法/)
})

function capture(service = 'aliyun', rehearsal = false) {
  const sockets = [], records = [], ends = []
  let starts = 0
  const stream = microphoneLink({
    service, rehearsal, hints: '初始词', review: false, report: item => records.push(item),
    start: () => starts++, finish: why => ends.push(why),
    connect: () => {
      const socket = {
        packets: [], readyState: 1,
        send(data) { this.packets.push(data) },
        receive(item) { this.onmessage({ data: JSON.stringify(item) }) },
        close() { this.readyState = 3; this.onclose() },
      }
      sockets.push(socket)
      return socket
    },
  })
  const ready = () => {
    const ws = sockets.at(-1)
    ws.onopen()
    ws.receive({ ready: true })
  }
  ready()
  return { stream, sockets, ready, records, ends, starts: () => starts }
}
test('10 explicit paid switches serialize segments, keep sub-frame timestamps and send each block once', () => {
  const { stream, sockets, ready, records, ends, starts } = capture()
  let serial = 0
  const push = count => { for (let i = 0; i < count; i++) stream.frame(++serial) }
  try {
    for (let i = 1; i <= 10; i++) {
      const old = sockets.at(-1)
      const word = i % 2 === 0 ? '' : '备选名' + i
      push(15)
      const boundary = serial
      stream.updateContext({ hints: word, recent: [{ text: '不应缓存' }] })
      assert.equal(stream.changeVocabulary(), true)
      assert.equal(stream.changeVocabulary(), false)
      assert.equal(old.packets.at(-1), 'stop')
      push(5)
      old.receive({ final: '句末', id: 'shared', at: .2, to: 1.1 })
      old.receive({ end: true })
      const ws = sockets.at(-1)
      assert.notEqual(ws, old)
      push(3)
      assert.equal(ws.packets.length, 0)
      ready()
      assert.equal(ws.packets[0], word || ' ')
      assert.equal(JSON.stringify(ws.packets).includes('不应缓存'), false)
      assert.deepEqual(ws.packets.filter(Number.isInteger), Array.from({ length: 8 }, (_, j) => boundary + j + 1))
      old.receive({ final: '旧回调' })
      ws.receive({ final: '新段', id: 'new', at: .157, to: .759 })
      assert.equal(records.at(-1).at, (boundary * 100 + 157) / 1000)
      assert.equal(records.at(-1).to, (boundary * 100 + 759) / 1000)
    }
    assert.deepEqual(sockets.flatMap(s => s.packets.filter(Number.isInteger)), Array.from({ length: serial }, (_, i) => i + 1))
    assert.equal(starts(), 1)
    assert.equal(records.filter(x => x.changedVocabulary).length, 10)
    assert.equal(records.filter(x => x.final === '旧回调').length, 0)
    assert.equal(new Set(records.filter(x => x.final === '新段').map(x => x.id)).size, 10)
    assert.equal(ends.length, 0)
    stream.stop()
    sockets.at(-1).receive({ end: true })
    assert.equal(ends.length, 1)
  } finally { stream.cancel() }
})
test('a lost/failed/cancelled cloud task cannot be resumed implicitly', () => {
  for (const failure of ['lost', 'service', 'cancel', 'overflow']) {
    const { stream, sockets, ends } = capture()
    stream.frame(1)
    stream.changeVocabulary()
    stream.frame(2)
    if (failure === 'cancel') stream.cancel()
    else if (failure === 'lost') sockets[0].onclose()
    else if (failure === 'service') sockets[0].receive({ error: '余额不足' })
    else for (let i = 0; i <= 200; i++) stream.frame(i + 3)
    sockets[0].receive({ end: true })
    assert.equal(sockets.length, 1)
    assert.deepEqual(sockets[0].packets.filter(Number.isInteger), [1])
    if (failure !== 'cancel') assert.match(ends[0], /缺失/)
    else assert.equal(ends.length, 0)
  }
})
test('stopping during boundary drains pending frames with the last selection and no stale context', () => {
  const { stream, sockets, ready, ends } = capture()
  stream.frame(1)
  stream.changeVocabulary()
  stream.updateContext({ hints: '' })
  stream.frame(2)
  stream.stop()
  sockets[0].receive({ end: true })
  ready()
  assert.deepEqual(sockets[1].packets, [' ', 'animation:0', 2, 'stop'])
  sockets[1].receive({ end: true })
  assert.equal(ends.length, 1)
  assert.equal(ends[0], undefined)
})
test('local, other providers and rehearsals cannot initiate a paid task switch', () => {
  for (const [provider, rehearsal] of [['whisper', false], ['gemini', false], ['openai', false], ['aliyun', true]]) {
    const { stream } = capture(provider, rehearsal)
    assert.equal(stream.changeVocabulary(), false)
    stream.cancel()
  }
})
