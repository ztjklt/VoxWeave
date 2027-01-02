import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { connectSpeech } from '../server/speech.js'
import { appendExcerpt } from '../src/corrections.js'
import { clockLabel, drafts } from '../src/listen.js'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { snapshotFor } from '../src/engine/storage.js'
import { canvasData, deskData } from '../src/sessions.js'
import { activePresentation } from '../src/presentation.js'
import { reopenMaterials } from '../src/presentationScope.js'
import { projectStage } from '../src/engine/project.js'
import {
  captureVeto, keepWithdrawnPosters, posterStopOffer, stopPresentedPoster, stopSpokenPoster,
} from '../src/engine/captureVeto.js'

const instruction = '那张照片请不要展示。'
const cards = [{ id: 'river', title: '河岸步道图', src: 'data:image/png;base64,Qg==', visibility: 'auto' }]

async function incoming(line, command = instruction, extra = [], onPacket, introduction) {
  let relay
  class Wire extends EventEmitter {
    readyState = 1
    sent = []
    send(data) { this.sent.push(JSON.parse(data)) }
    close() { if (this.readyState === 1) { this.readyState = 3; this.emit('close') } }
  }
  class Remote extends Wire { constructor() { super(); relay = this } }
  const client = new Wire(), closed = once(client, 'close')
  connectSpeech(client, { DASHSCOPE_WORKSPACE: 'memory' }, 'aliyun', '', Remote, { preview: true })
  const packet = (event, sentence) => relay.emit('message', JSON.stringify({
    header: { event, task_id: relay.sent[0].header.task_id }, payload: { output: { sentence } },
  }))
  relay.emit('open')
  packet('task-started')
  if (introduction) packet('result-generated', {
    sentence_id: 0, begin_time: 0, end_time: 400, text: introduction, sentence_end: true,
  })
  packet('result-generated', { sentence_id: introduction ? 1 : 0, begin_time: introduction ? 500 : 0,
    end_time: 1200, text: line, sentence_end: true })
  for (const [id, text] of extra) packet('result-generated', {
    sentence_id: id, begin_time: 1500, end_time: 1800, text, sentence_end: false,
  })
  packet('result-generated', { sentence_id: 2, begin_time: 1500, end_time: 2700, text: command, sentence_end: true })
  client.emit('message', Buffer.from('stop'), false)
  packet('task-finished')
  await closed
  if (onPacket) for (const item of client.sent) if (item.id === 'ali-2') onPacket(item)
  return client.sent.find(p => p.final === command)
}

async function act(tail, wait = false, command = instruction) {
  const text = '请看河岸步道图' + tail
  const item = await incoming(text, command)
  assert.ok(item.private && item.posterVeto)
  const row = { recorded: true, speaker: '', text }
  const s = { ...appendExcerpt([], {}, row, 0), id: 'path', speech: 'aliyun',
    writer: 'excerpt', records: [row], theme: 'ink', autoArt: true }
  const journal = createShadow(s.id)
  journal.sync(s.records, [], { begin: 0, end: 1.2 })
  const project = (entry, previous) => projectStage(stageView(entry), journal, { presentationCards: cards }, previous)
  const before = project(s)
  assert.deepEqual(before.posterSources, [cards[0].src], text)
  const records = [row, { recorded: true, private: true, speaker: '', text: item.final }]
  journal.sync(records, [], { begin: 1.5, end: 2.7 })
  const args = [s, records, journal, before, cards, item, 0]
  const direct = captureVeto(...args)
  if (wait) await Promise.resolve()
  const manual = posterStopOffer(...args, { projection: before, graph: before.graph })
  const session = { ...s, records, posterHolds: direct }
  const after = project(session, before)
  assert.equal(JSON.stringify(after.graph).includes(command), false)
  const current = [manual, session, journal, after, cards, after.graph]
  assert.equal(stopSpokenPoster({}, ...current), undefined)
  return { direct, asked: stopPresentedPoster(...current), active: after.posterSources.length }
}

test('刚才引出引文或示例的最后一小句要由讲者确认，不能把引语当命令', async () => {
  for (const tail of ['，下面是一段引文。', '。接下来举个例子。', '，下一句是台词。', '，接下来念一段原文。']) {
    assert.deepEqual(await act(tail), { direct: undefined, asked: [['river', 1]], active: 1 })
  }
  assert.deepEqual(await act('，下面是一段引文。', true), { direct: undefined, asked: undefined, active: 1 })
})

test('提及引文、讲完示例和普通说明后仍能直接撤图', async () => {
  for (const tail of ['。', '。这个例子讲完了。', '，请核对这段引文。', '，接下来演示实际步骤。', '，屏幕上的引文已经读完。'])
    assert.deepEqual(await act(tail), { direct: [['river', 1]], asked: undefined, active: 0 }, tail)
})

test('引述和换话题既不能直撤也不能经普通公开行撤图，讲者可决定是否撤下', async () => {
  for (const tail of ['，我来读一段原文。', '。原句如下。', '。主持人当时这么说。', '接下来举个例子。',
    '，下一句只是个例子。', '，接下来换一页。', '，下面换个话题。']) {
    for (const action of [instruction, '请把这张图撤下。'])
      assert.deepEqual(await act(tail, false, action), { direct: undefined, asked: [['river', 1]], active: 1 }, tail)
  }
})

test('只有被引述的看图要求受限，独立的再次点名和普通说明仍可用', async () => {
  const show = '请看河岸步道图。'
  for (const lead of ['下面是一段引文。', '我来读一段原文。', '接下来我念一句台词。', '原句如下。']) {
    const request = await incoming(lead, show)
    assert.equal(request.private, true, lead)
    assert.equal(request.posterVeto, undefined)
  }
  for (const lead of ['这个例子讲完了。', '下面是具体步骤。', '这段话不是引文。', '接下来换一页。'])
    assert.equal((await incoming(lead, show)).private, undefined, lead)
})

test('有冲突的转写不可借无隐私字样的撤下命令穿过公开重算', async () => {
  for (const edits of [[[1, '这张图先别展示']], [[2, '如果我说'], [2, '']], [[2, '请不要撤下这张图']]]) {
    const item = await incoming('请看河岸步道图。', '请把这张图撤下。', edits)
    assert.equal(item.private, true)
    assert.equal(item.posterVeto, undefined)
  }
})

test('口述撤图后，回顾只保留文字，重新点名可展示，重开不回填旧图', async () => {
  const show = '请看河岸步道图。', recall = '刚才谈到河岸步道图。'
  for (const batched of [false, true]) for (const stop of [instruction, '请把这张图撤下。']) {
    const split = batched ? ['请看', '河岸步道图。'] : ['请看河岸', '步道图。']
    let startIndex = 0
    let desk = deskData({ presentation: { version: 2, outline: '', terms: [], sections: [],
      cards: [{ ...cards[0], keywords: '' }] } })
    let s = { id: 'walk', title: '步道', theme: 'ink', writer: 'excerpt', speech: 'aliyun',
      records: [], outline: [], sources: {}, autoArt: true }
    let journal = createShadow(s.id), before
    const originals = () => activePresentation(desk).cards
    const project = () => projectStage(stageView(s), journal, { presentationCards: originals() }, before)
    for (const [text, visible] of [[show, true], [stop, false], [recall, false], ['请再看河岸步道图。', true],
      [stop, false], ['刚才的河岸', false], ['步道图。', false], [split[0], false], [split[1], true], [recall, true]]) {
      const i = s.records.length
      const item = text === stop ? await incoming(s.records.at(-1).text, stop) : { final: text }
      const row = { recorded: true, speaker: '', text, at: clockLabel(i * 2), to: clockLabel(i * 2 + 1),
        ...(item.private && { private: true }) }
      const records = [...s.records, row]
      journal.sync(records, [], { begin: i * 2, end: i * 2 + 1 })
      const args = [s, records, journal, before, originals(), item, startIndex]
      const posterHolds = captureVeto(...args) || keepWithdrawnPosters(...args)
      const excerpt = !item.private && appendExcerpt(s.outline, s.sources, row, i)
      s = { ...s, ...excerpt, records, ...(posterHolds && { posterHolds }) }
      // Two finals can commit before React presents the first result.
      if (batched && text === stop) {
        assert.ok(posterHolds?.some(([id]) => id === cards[0].id))
        continue
      }
      before = project()
      const expected = visible ? [cards[0].src] : []
      assert.deepEqual(before.posterSources, expected, i + ' · ' + text)
      if (text === recall) assert.equal(journal.rows[i].text, text)
      const doc = { ...s, desk }
      const read = canvasData(structuredClone({ ...doc, engineV2: snapshotFor(doc, journal, [], [], before) }))
      assert.ok(read.engineV2 && !read.needsReview)
      const { desk: stored, ...session } = read
      const reopened = reopenMaterials(deskData(stored), session).desk
      const restored = createShadow(session.id)
      restored.sync(session.records, session.outline.map(b => ({ id: b.topicId, label: b.label })),
        { restoring: true, snapshot: session.engineV2 })
      const replay = projectStage(stageView(session), restored, { presentationCards: activePresentation(reopened).cards })
      assert.deepEqual(replay.posterSources, expected, '复开 · ' + i + ' · ' + text)
      // Resume once, after the removal. Never carry the capture across a reopen.
      if (i === (batched ? 2 : 1)) {
        s = session
        desk = reopened
        journal = restored
        before = replay
        startIndex = session.records.length
      }
    }
  }
})

test('显示故障和引语分句不会自动操作，未完禁令不放出接续的图名', async () => {
  const show = '请看河岸步道图。'
  for (const line of ['这张图不显示。', '这张图不播放。', '这幅图不投屏。']) {
    const packet = await incoming(show, line)
    assert.equal(packet.private, true)
    assert.equal(packet.posterVeto, undefined)
  }
  for (const [lead, line] of [['不要显示', '河岸步道图。'], ['现在请听一段引文。', show],
    ['下面是第一项。', '下面我来念一句台词，请看河岸步道图。']])
    assert.equal((await incoming(lead, line)).private, true, line)
})

test('带图名或称呼的禁投只保护本句，描述、引文和下一次清晰点名不受牵连', async () => {
  const show = '请看河岸步道图。'
  for (const line of ['你别把这张图显示出来。', '请你不要显示那张照片。', '河岸步道图不要显示，先等等。',
    '河岸步道图，请不要显示。', '暂时别把河岸步道图显示出来。']) {
    const packet = await incoming(show, line)
    assert.equal(packet.private, true, line)
    assert.equal(packet.posterVeto, undefined)
  }
  for (const line of ['河岸步道图不要显示吗？', '她说河岸步道图不要显示。', '我没说河岸步道图不要显示。',
    '河岸步道图不要显示颜色。', '如果河岸步道图不要显示怎么办？'])
    assert.equal((await incoming(show, line)).private, undefined, line)
  assert.equal((await incoming('不要显示。', '现在请看城市交通图。')).private, undefined)
})

test('图名首字至定稿都不进临时字幕，等到普通定稿可恢复', async () => {
  for (const [lead, first, last, expected] of [
    ['先别展示。', '河岸', '河岸步道图。', []],
    ['原话如下。', '请看河岸', '河岸步道图。', []],
    ['请听一段引文。', '请看河岸', '请看河岸步道图。', []],
    ['接下来是第一步。', '我来念一句台词，请看河岸', '我来念一句台词，请看河岸步道图。', []],
    ['不要显示。', '正在核对', '正在核对时间。', ['正在核对时间。']],
  ]) {
    const published = []
    const session = { id: 'captions', records: [], outline: [] }
    const merge = drafts({ text: text => published.push(text), clear() {} }, () => session)
    const packet = await incoming(lead, last, [[2, first], [2, expected.length ? '正在核对时间' : first + '步道图']], item => merge(item))
    assert.equal(!!packet.private, !expected.length, lead)
    assert.deepEqual(published, expected, lead)
  }
})

test('一句引语被分为引语提示、看图要求和图名，最后一段仍然禁投', async () => {
  for (const [start, end] of [['请看', '河岸步道图。'], ['请看河岸', '步道图。']]) {
    const quoted = await incoming(start, end, [], undefined, '原话如下。')
    assert.equal(quoted.private, true)
    assert.equal(quoted.posterVeto, undefined)
    const live = await incoming(start, end, [], undefined, '现在回到正题。')
    assert.equal(live.private, undefined)
  }
})
