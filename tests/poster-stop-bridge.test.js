import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { setImmediate as turn } from 'node:timers/promises'
import { connectSpeech } from '../server/speech.js'
import { publicRow } from '../server/asrContext.js'
import { accountScope } from '../src/accountScope.js'
import { microphoneLink } from '../src/recording.js'
import { drafts } from '../src/listen.js'
import { appendExcerpt } from '../src/corrections.js'
import { createShadow } from '../src/engine/adapters.js'
import { stageView } from '../src/editorial.js'
import { projectStage } from '../src/engine/project.js'
import { askAboutPoster, withdrawLastPoster } from '../src/posterVeto.js'
import { withholdScreen } from '../src/withdrawal.js'
import {
  captureVeto, posterFragments, posterStopOffer, posterStopStatus, stopPresentedPoster, stopSpokenPoster,
} from '../src/engine/captureVeto.js'

const show = '请看岩层走向图。'
const prefix = '请先别显示'
const stop = '请先别显示这张截图！'

// Feed the provider's sentence protocol, not pre-authorised final packets.
// The in-memory wire passes only byte counts. No microphone, audio or network.
async function listen(history, final, options = {}) {
  const cards = [{ id: 'ridge', title: '岩层走向图', visibility: 'auto', src: 'data:image/png;base64,UQ==' }]
  const shadow = createShadow('ridge')
  const observe = posterFragments(), permit = Object.freeze({})
  const captions = [], sent = []
  let peer, remote, projection, result, clock = 0
  let session = { id: 'ridge', records: [], outline: [], sceneMode: 'talk', speech: 'aliyun',
    writer: 'excerpt', autoArt: true, theme: 'ink' }
  const merge = drafts({ text: value => captions.push(value), clear() {} }, () => session)
  const project = () => projectStage(stageView(session), shadow, { presentationCards: cards }, projection)
  const local = new EventEmitter()
  local.readyState = 1
  local.close = () => { if (local.readyState === 1) { local.readyState = 3; local.emit('close') } }
  local.send = data => peer.onmessage({ data })
  class Remote extends EventEmitter {
    readyState = 1
    constructor() { super(); remote = this }
    send(body) { if (typeof body === 'string') this.id ||= JSON.parse(body).header.task_id }
    close() { this.readyState = 3 }
  }
  accountScope.observe('00000000-0000-0000-0000-000000000001.1.0.0.0')
  const link = microphoneLink({
    service: 'aliyun', animation: true, hints: '', start() {}, finish(error) { assert.ifError(error) },
    connect(access) {
      peer = { readyState: 1, close() { this.readyState = 3 }, send(body) {
        if (!remote) return connectSpeech(local, { DASHSCOPE_WORKSPACE: 'memory' }, 'aliyun', '', Remote,
          { preview: true, animation: true, waitAfterMs: 0, speakers: [], accountActive: access.valid,
            disambiguate: async (_, text) => { sent.push(text) }, planAnimation: async (_, text) => { sent.push(text) } })
        if (typeof body === 'string') return local.emit('message', body, false)
        local.emit('message', { length: body.byteLength, byteLength: body.byteLength }, true)
      } }
      return peer
    },
    report(item) {
      if (item.meta) session.sessionMeta = item.meta
      if (!('partial' in item || 'final' in item)) return
      assert.ok(!('limitedPrefix' in item))
      const owner = options.off ? undefined : options.changed && item.private && item.final ? {} : permit
      observe(item, projection, owner)
      merge(item, false, () => { item = { ...item, private: true } })
      if (!item.final) {
        assert.equal(item.posterVeto, undefined)
        assert.deepEqual(projection.posterSources, [cards[0].src])
        return
      }
      const row = { recorded: true, text: item.final, speaker: '', ...(item.private && { private: true }) }
      const records = [...session.records, row]
      shadow.sync(records, [], { begin: item.at, end: item.to })
      if (!projection) {
        session = { ...session, ...appendExcerpt([], {}, row, 0), records }
        projection = project()
        assert.deepEqual(projection.posterSources, [cards[0].src])
        return
      }
      assert.equal(item.private, true, item.final)
      assert.equal(publicRow(row), false)
      assert.equal(shadow.rows.at(-1).text, '')
      assert.equal(item.posterVeto, undefined)
      const args = [session, records, shadow, projection, cards, item, 0]
      assert.equal(captureVeto(...args), undefined)
      const ticket = posterStopOffer(...args, { projection, graph: projection.graph })
      session = { ...session, records }
      projection = project()
      assert.deepEqual(projection.posterSources, [cards[0].src])
      const current = [ticket, session, shadow, projection, cards, projection.graph]
      if (ticket) assert.equal(posterStopStatus(...current), 'ready')
      const automatic = stopSpokenPoster(owner, ...current)
      const holds = automatic || stopPresentedPoster(...current)
      if (holds) {
        assert.deepEqual(holds, [['ridge', 1]])
        assert.equal(stopPresentedPoster(...current), undefined)
        session = { ...session, posterHolds: holds }
        assert.deepEqual(project().posterSources, [])
      }
      result = automatic ? 'solo' : holds ? 'manual' : 'none'
    },
  })
  const reply = (event, sentence) => remote.emit('message', JSON.stringify({
    header: { event, task_id: remote.id }, payload: { output: { sentence } },
  }))
  const marker = new ArrayBuffer(4800)
  const first = options.show || show
  try {
    peer.onopen()
    remote.emit('open')
    reply('task-started')
    const sequence = [[1, first, 0, 1000, true],
      ...history.map((text, i) => [2, text, 1200, 1500 + i * 200, false]),
      [options.id || 2, final, 1200, options.end || 2400, true]]
    for (const [sentence_id, text, begin_time, end_time, sentence_end] of sequence) {
      const through = options.buffered || (options.stalled && text === final) ? 2400 : end_time
      while (clock < through) { link.frame(marker); clock += 100 }
      reply('result-generated', { sentence_id, text, begin_time, end_time, sentence_end })
      await turn()
    }
    link.stop()
    reply('task-finished')
    await turn()
  } finally { link.cancel(); local.close() }
  assert.deepEqual(captions, [first])
  assert.deepEqual(sent, [first])
  return result
}

test('独讲已授权且时钟继续前进，带句末标点的逐字相同草稿仍须等到定稿', async () => {
  assert.equal(await listen([prefix], stop), 'solo')
  assert.equal(await listen([prefix, stop], stop), 'solo')
  const other = '麻烦不要再展示那幅原图。'
  assert.equal(await listen(['麻烦不要再展示那幅', other], other), 'solo')
})

test('封口后改字、换轮、换选择、积压或没有新增时间都不能取得自动撤图权', async () => {
  for (const options of [{ off: true }, { changed: true }, { buffered: true }, { end: 1700 }, { stalled: true }])
    assert.equal(await listen([prefix, stop], stop, options), 'manual')
  assert.equal(await listen([prefix, stop], stop, { id: 3 }), 'none')
  assert.equal(await listen([prefix, stop], '请先别显示那张图片！'), 'none')
  assert.equal(await listen([prefix, stop], '请先别显示这张截图。'), 'none')
  assert.equal(await listen([prefix, stop], stop + '这是别人说的。'), 'none')
})

test('上句引出原话后预览一直隐藏，明确的完整禁投仍可由讲者一次确认', async () => {
  const quote = { show: show + '下面我读一段原话。' }
  assert.equal(await listen([prefix], stop, quote), 'manual')
  assert.equal(await listen(['请', prefix, stop], stop, quote), 'manual')
  assert.equal(await listen(['请', prefix], stop, { ...quote, id: 3 }), 'none')
  assert.equal(await listen(['请', '请先别', '请', prefix], stop, quote), 'none')
})

test('把字句中状语落在图片之后，完整禁发句先隐藏，只保留手动确认', async () => {
  for (const text of ['请不要把这张照片继续展示。', '别将那幅原图再放出来！', '禁止把这张截图直接投到屏幕上。']) {
    assert.equal(await listen([], text), 'manual')
    assert.equal(withholdScreen(text), true)
    assert.equal(withdrawLastPoster(text), false)
    assert.equal(askAboutPoster(text), true)
  }
  for (const text of ['请把这张照片继续展示。', '她说别将那幅原图再放出来。', '如果不要把这张照片继续展示呢？',
    '请不要把这张照片继续展示吗？', '不要把这张照片再展示给谁？', '别把这张照片再次打印。', '别把这张投票单再投进去。']) {
    assert.equal(askAboutPoster(text), false)
    assert.equal(withdrawLastPoster(text), false)
  }
})

test('补充原因和收看对象仅封住本句，不产生对上一张图的操作', async () => {
  for (const text of ['请不要把这张照片继续展示，授权还在核对。', '先别把这张图片再放出来，内容要复核。',
    '请你不要将那幅原图直接给大家展示。', '禁止把比例分布图继续显示出来。']) {
    assert.equal(await listen([], text), 'none')
    assert.equal(withholdScreen(text), true)
    assert.equal(askAboutPoster(text), false)
    assert.equal(withdrawLastPoster(text), false)
  }
  for (const text of ['她说别把这张照片继续展示。', '如果不要把这幅图再放出来呢？', '别把这张照片继续展示吗？',
    '请把这张截图继续显示出来。', '请不要把这张照片继续打印。'])
    assert.equal(withholdScreen(text), false, text)
})

test('首个替换草稿已越过图片对象时暂缓字幕，不能用字幕暂缓代替服务端回执', async () => {
  for (const [part, text] of [['请不要把这张照片继', '请不要把这张照片继续展示。'],
    ['别将那幅原图再放出', '别将那幅原图再放出来！'],
    ['禁止把这张截图直接投到屏', '禁止把这张截图直接投到屏幕上。']])
    assert.equal(await listen([part], text), 'manual')
})
