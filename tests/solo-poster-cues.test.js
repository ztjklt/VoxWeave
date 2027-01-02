import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { setImmediate as tick } from 'node:timers/promises'
import { connectSpeech } from '../server/speech.js'
import { accountScope } from '../src/accountScope.js'
import { microphoneLink } from '../src/recording.js'
import { appendExcerpt } from '../src/corrections.js'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import {
  captureVeto, posterFragments, posterStopOffer, posterStopStatus, stopPresentedPoster, stopSpokenPoster,
} from '../src/engine/captureVeto.js'
import { askAboutPoster, withdrawLastPoster } from '../src/posterVeto.js'
import { withholdScreen } from '../src/withdrawal.js'

const cards = [{ id: 'loom', title: '织机结构图', src: 'data:image/png;base64,QQ==', visibility: 'auto' }]
const first = '请看织机结构图。'
const draft = '请不要再展示'
const last = '请不要再展示这张原图。'

// The actual microphone link, provider parser and relay exchange synthetic
// events in memory. Zero frames only advance both transport counters.
async function listen(options = {}) {
  const sessionId = 'weaving'
  const owner = options.off ? undefined : Object.freeze({})
  const observe = posterFragments()
  const shadow = createShadow(sessionId)
  const row = { recorded: true, text: options.first || first, speaker: '' }
  const session = { ...appendExcerpt([], {}, row, 0), id: sessionId, writer: 'excerpt', speech: 'aliyun',
    sceneMode: 'talk', records: [row], theme: 'ink', autoArt: true }
  shadow.sync(session.records, [], { begin: 0, end: 1 })
  const project = (entry, previous) => projectStage(stageView(entry), shadow, { presentationCards: cards }, previous)
  const before = project(session)
  assert.deepEqual(before.posterSources, [cards[0].src])

  let peer, remote, item, clock = 0
  const local = new EventEmitter()
  local.readyState = 1
  local.send = data => peer.onmessage({ data })
  local.close = () => { if (local.readyState === 1) { local.readyState = 3; local.emit('close') } }
  class Remote extends EventEmitter {
    readyState = 1
    constructor() { super(); remote = this }
    send(body) { if (typeof body === 'string') this.id ||= JSON.parse(body).header.task_id }
    close() { this.readyState = 3 }
  }
  accountScope.observe('00000000-0000-0000-0000-000000000001.1.0.0.0')
  const link = microphoneLink({
    service: 'aliyun', hints: '', start() {}, finish(error) { assert.ok(!error) },
    connect(access) {
      peer = { readyState: 1, close() { this.readyState = 3 }, send(body) {
        if (remote) return local.emit('message', Buffer.from(body), typeof body !== 'string')
        connectSpeech(local, { DASHSCOPE_WORKSPACE: 'memory' }, 'aliyun', '', Remote,
          { preview: true, speakers: [], accountActive: options.noScope ? undefined : access.valid })
      } }
      return peer
    },
    report(packet) {
      if (packet.meta) session.sessionMeta = packet.meta
      if (!('partial' in packet || 'final' in packet)) return
      assert.equal('limitedPrefix' in packet, false)
      observe(packet, before, packet.partial && options.changed ? {} : owner)
      if (packet.final) item = packet
    },
  })
  const reply = (event, sentence) => remote.emit('message', JSON.stringify({
    header: { event, task_id: remote.id }, payload: { output: { sentence } },
  }))
  try {
    peer.onopen()
    remote.emit('open')
    reply('task-started')
    const sequence = [
      [1, row.text, 0, 1000, true],
      ...(options.noDraft ? [] : [[2, options.draft || draft, 1200, 'end' in options ? options.end : 1800, false]]),
      [options.id || 2, options.last || last, 1200, 2400, true],
    ]
    for (const [sentence_id, text, begin_time, end_time, sentence_end] of sequence) {
      while (clock < (options.buffered ? 2400 : end_time)) { link.frame(new Uint8Array(4800)); clock += 100 }
      reply('result-generated', { sentence_id, text, begin_time, end_time, sentence_end })
      await tick()
    }
    link.stop()
    reply('task-finished')
    await tick()
  } finally { link.cancel(); local.close() }
  assert.equal(item.private, true)
  assert.equal(item.posterVeto, undefined)
  const records = [row, { recorded: true, private: true, speaker: '', text: item.final }]
  shadow.sync(records, [], { begin: 1.2, end: 2.4 })
  const args = [session, records, shadow, before, cards, item, 0]
  assert.equal(captureVeto(...args), undefined)
  const ticket = posterStopOffer(...args, { projection: before, graph: before.graph })
  const current = { ...session, records, ...options.change }
  const projection = project(current, before)
  assert.equal(shadow.rows[1].text, '')
  assert.equal(JSON.stringify(projection.graph).includes(item.final), false)
  return { owner, target: [ticket, current, shadow, projection, cards, projection.graph] }
}

test('独讲补说须经实时双方实际前进的同一话轮及讲者先前选择，撤下只生效一次', async () => {
  const { owner, target } = await listen()
  assert.equal(posterStopStatus(...target), 'ready')
  assert.equal(stopSpokenPoster({}, ...target), undefined)
  assert.deepEqual(stopSpokenPoster(owner, ...target), [[cards[0].id, 1]])
  assert.equal(stopSpokenPoster(owner, ...target), undefined)
  assert.equal(stopPresentedPoster(...target), undefined)
})

test('未选、换选、换人、缺少权限、重复时钟或积压回执都只能由讲者确认', async () => {
  for (const options of [
    { off: true }, { changed: true }, { noScope: true }, { end: 2400 }, { end: null },
    { buffered: true }, { change: { sceneMode: 'auto' } }, { change: { speakerHighWater: 1 } },
    { change: { speakers: ['甲', '乙'] } },
    { first: '请看织机结构图，下面是一段引文。' }, { first: '请看织机结构图。接下来举个例子。' },
  ]) {
    const { owner, target } = await listen(options)
    assert.equal(stopSpokenPoster(owner, ...target), undefined)
    assert.deepEqual(stopPresentedPoster(...target), [[cards[0].id, 1]])
  }
})

test('另一编号未收束的私密片段不能借整句授权，错峰和改口不得提示跨句操作', async () => {
  for (const options of [{ id: 3 }, { draft: '不要公开姓名' }]) {
    const { owner, target } = await listen(options)
    assert.equal(target[0], undefined)
    assert.equal(stopSpokenPoster(owner, ...target), undefined)
  }
})

test('只在近指展示动作时建议手动撤下，代词和停顿绝不自动跨句', async () => {
  for (const text of ['别再展示它。', '这张先不要显示。', '投影幕上的这张图别再展示了。', '不要展示，这张图。']) {
    assert.equal(withdrawLastPoster(text), false)
    assert.equal(askAboutPoster(text), true)
    const { owner, target } = await listen({ last: text, noDraft: true })
    assert.equal(stopSpokenPoster(owner, ...target), undefined)
    assert.deepEqual(stopPresentedPoster(...target), [[cards[0].id, 1]])
  }
  for (const text of ['请不要展示。', '请别再展示它们', '她说别再展示它。', '不要展示这一张吗？',
    '不要展示，下一张。', '别再展示他。', '别投它一票。', '别展示那张的价格。', '别展示#。'])
    assert.equal(askAboutPoster(text), false)
  for (const text of ['这一张先不要显示吗？', '下一张先不要显示。', '纸质版先不要显示颜色。', '这张纸不要显示。',
    '我说的是“这张先不要显示”。', '张先不要显示。', '别显示它们。', '别再播放它。', '这张显示效果真好。']) {
    assert.equal(askAboutPoster(text), false)
    assert.equal(withholdScreen(text), false)
  }
})

test('后补说明的禁显句保持私密，不能用它自动撤前图或把下一句扩大到多句', async () => {
  for (const line of ['这张图稍后再说，先不要显示这张图。', '请不要把这幅原图显示出来。', '这张图不必展示了。',
    '不要显示这张图，仍在核对。', '这张图请不要显示给观众。', '请不要显示织机结构图，编号还在核对。',
    '请不要把织机结构图显示出来。', '下一句先不要显示。', '这句话不要显示，先确认内容。']) {
    assert.equal(withholdScreen(line), true, line)
    assert.equal(withdrawLastPoster(line), false, line)
    assert.equal(askAboutPoster(line), false, line)
  }
  for (const line of ['她问这张图能不能显示。','不是说不要显示这张图。','别的纸张显示更清楚。',
    '我说的是“这张先不要显示”。', '这一张先不要显示吗？', '这张纸不要显示。'])
    assert.equal(withholdScreen(line), false, line)
})

test('展示后改动原始控制句、回执状态或两行任一录制标记，旧提示不能再执行', async () => {
  for (const change of [
    ([a, b]) => { b.text = '请不要再展示那张照片。' },
    ([a, b]) => { b.recorded = false },
    ([a]) => { a.recorded = false },
    ([a]) => { a.replayed = true },
    ([a]) => { a.gapRestored = true },
    ([a, b]) => { b.screenNext = false },
  ]) {
    const { owner, target } = await listen()
    change(target[1].records)
    assert.equal(stopSpokenPoster(owner, ...target), undefined, String(change))
    assert.equal(stopPresentedPoster(...target), undefined, String(change))
  }
})
