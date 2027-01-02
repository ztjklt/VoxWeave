import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { setImmediate as tick } from 'node:timers/promises'
import { connectSpeech, phraseWindow } from '../server/speech.js'
import { publicRow } from '../server/asrContext.js'
import { analysisInput } from '../src/meetingGraph.js'
import { modelSource } from '../src/legacyPublication.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { captureVeto, posterFragments, posterStopOffer, posterStopStatus, stopPresentedPoster } from '../src/engine/captureVeto.js'
import { publicationRights } from '../src/engine/publication.js'
import { snapshotFor } from '../src/engine/storage.js'
import { appendExcerpt } from '../src/corrections.js'
import { stageView } from '../src/editorial.js'
import { canvasData, deskData } from '../src/sessions.js'
import { activePresentation, withdrawLastPoster } from '../src/presentation.js'
import { reopenMaterials } from '../src/presentationScope.js'
import { drafts } from '../src/listen.js'
import { appendCaptured } from '../src/nextScreen.js'
import { changedVeto, disputedPosters } from '../src/archiveSafety.js'

const card = { id: 'p', title: '庭院全景图', keywords: '', src: 'data:image/png;base64,QQ==', visibility: 'auto' }
const show = '请看庭院全景图。'
const stop = '那张图先不要展示。'
const keep = '后面讨论怎样轮班。'

// These in-memory packets go through the production relay. The socket,
// recognizer and every optional consumer are local test doubles.
class Wire extends EventEmitter {
  readyState = 1
  sent = []
  send(raw) { this.sent.push(Buffer.isBuffer(raw) ? raw.length : JSON.parse(raw)) }
  close() { if (this.readyState === 1) { this.readyState = 3; this.emit('close') } }
}
async function relay(lines, provider = 'aliyun', options = {}) {
  const client = new Wire(), closed = once(client, 'close'), calls = []
  let remote
  class Remote extends Wire { constructor() { super(); remote = this } }
  const reads = [...lines]
  connectSpeech(client, { DASHSCOPE_WORKSPACE: 'in-memory' }, provider, '', Remote, {
    preview: true, animation: true, waitAfterMs: 0,
    disambiguate: async (_, text) => { calls.push(text) },
    planAnimation: async (_, text) => { calls.push(text) },
    worker(_hints, _separated, ready) {
      ready()
      return { stop() {}, run(_pcm, mode) { return mode === 'final' ? reads.shift() : { text: '' } } }
    }, ...options,
  })
  const packet = (event, sentence) => remote.emit('message', JSON.stringify({
    header: { event, task_id: remote.sent[0].header.task_id }, payload: { output: { sentence } },
  }))
  if (remote) { remote.emit('open'); packet('task-started') }
  for (const [i, line] of lines.entries()) {
    if (remote) {
      const values = Array.isArray(line) ? line : [line]
      values.forEach((text, j) => packet('result-generated', {
        sentence_id: i, begin_time: i * 1800, end_time: i * 1800 + 700, text, sentence_end: j === values.length - 1,
      }))
    } else {
      for (let n = 0; n < 7; n++) client.emit('message', Buffer.alloc(4800, 9), true)
      await tick()
      for (let n = 0; n < phraseWindow(provider, true)[0]; n++) client.emit('message', Buffer.alloc(4800), true)
    }
    await tick()
  }
  client.emit('message', Buffer.from('stop'), false)
  if (remote) packet('task-finished')
  await closed
  assert.ok(client.sent.at(-1).end)
  return { calls, finals: client.sent.filter(r => 'final' in r), packets: client.sent }
}

function frame(session, shadow, desk, previous) {
  const projection = projectStage(stageView(session), shadow, { presentationCards: activePresentation(desk)?.cards }, previous)
  const rights = publicationRights(session, projection, shadow.rows, false)
  return { session, shadow, desk, projection, images: [...rights.posters.values()] }
}
function reopen({ session, shadow, desk, projection }) {
  const data = { ...session, desk }
  data.engineV2 = snapshotFor(data, shadow, [], [], projection)
  const { desk: raw, ...live } = canvasData(structuredClone(data))
  assert.ok(live.engineV2 && !live.needsReview)
  const current = reopenMaterials(deskData(raw), live)
  const next = createShadow(live.id)
  next.sync(live.records, live.outline.map(b => ({ id: b.topicId, label: b.label })),
    { restoring: true, snapshot: live.engineV2 })
  return frame(live, next, current.desk)
}
function prepare(cards = [card], text = show, speaker = '') {
  const desk = deskData({ presentation: { version: 2, outline: '', terms: [], sections: [], cards } })
  assert.equal(desk.presentation?.cards.length, cards.length)
  const records = [{ recorded: true, text, speaker, at: '00:00', to: '00:01' }]
  const excerpt = appendExcerpt([], {}, records[0], 0)
  const session = { ...excerpt, id: 'cap', title: '场地', speech: 'whisper', writer: 'excerpt',
    records, autoArt: true, theme: 'ink' }
  const shadow = createShadow(session.id)
  shadow.sync(records, [], { begin: 0, end: 1.8 })
  return frame(session, shadow, desk)
}
function append(before, item, extra = {}, start = 5.1, supplied = true, startIndex = 0) {
  const { session, desk, projection, shadow } = before
  const record = { recorded: true, speaker: '', text: item.final, at: '00:05', to: '00:06',
    ...(item.private && { private: true }), ...extra }
  const records = appendCaptured(session.records, record, startIndex === session.records.length)
  shadow.sync(records, [], { begin: start, end: 6.2 })
  const posterHolds = supplied && captureVeto(session, records, shadow, projection, activePresentation(desk)?.cards, item, startIndex)
  return frame({ ...session, records, ...(posterHolds && { posterHolds }) }, shadow, desk, projection)
}
function withheld(state) {
  const { session, shadow, projection } = state
  assert.equal(session.records[1].private, true)
  assert.equal(publicRow(session.records[1]), false)
  assert.equal(shadow.rows[1].text, '')
  assert.equal(modelSource(session, shadow.rows).records[1].text, '')
  assert.deepEqual(analysisInput(session).turns, [{ ref: 0, text: show }])
  assert.ok(!JSON.stringify(projection.graph).includes(session.records[1].text))
  assert.doesNotMatch(JSON.stringify([projection.graph, session.records]), /posterVeto|posterHolds/)
}

test('服务器只给完整无歧义的独立撤图附加控制位，继续保持私密且不交给其他服务', async () => {
  for (const cue of [stop, [stop.slice(0,-1), stop], ['那张图先不要', stop], '请不要展示这张照片。']) {
    const { finals, calls, packets } = await relay([show, cue, keep])
    const item = finals[1]
    assert.equal(item.posterVeto, true)
    assert.equal(item.private, true)
    assert.equal(packets.filter(p => p.posterVeto).length, 1)
    assert.ok(!JSON.stringify(calls).includes(item.final))
    assert.equal(finals[2].private, undefined)
  }
  const local = (await relay([{ text: stop }], 'whisper')).finals[0]
  assert.equal(local.private, true)
  assert.equal(local.posterVeto, true)
})

test('真实语音转发后的独立撤图仍是私密行，但可停止刚点名且实际显示的那张原图', async () => {
  for (const cue of [stop, [stop.slice(0,-1), stop], '请不要展示这张照片。']) {
    const { finals, calls, packets } = await relay([show, cue, keep])
    assert.equal(finals.length, 3)
    const item = finals[1]
    assert.equal(item.private, true)
    assert.equal(finals[2].private, undefined)
    assert.ok(!JSON.stringify(calls).includes(item.final))
    const before = prepare()
    assert.deepEqual(before.images, [card.src])
    const captions = []
    const merge = drafts({ clear() {}, text: text => captions.push(text) }, () => before.session)
    for (const p of packets.filter(p => p.id === item.id)) merge(p)
    assert.deepEqual(captions, [])
    const after = append(before, item)
    for (const state of [after, reopen(after), reopen(reopen(after))]) {
      withheld(state)
      assert.deepEqual(state.images, [])
      assert.ok(!JSON.stringify(state.projection.graph).includes(card.src))
    }
    assert.equal(item.posterVeto, true)
  }
})

test('其他私密、撤图以外的正文、备选听写和前一条禁投不能产生同一信号', async () => {
  for (const line of [
    ['先保密。', stop], ['请不要展示我的资料。', stop], [stop, '今晚要讨论新安排。'],
    ['刚才讲到园子。', stop], ['请不要展示', '请不要展示这张照片。'],
    '同事说那张图先不要展示。', '那张图先不要展示吗？', '那张图先不要展示，后面再说。',
  ]) {
    const item = (await relay([show, line])).finals[1]
    assert.equal(item.private, true, JSON.stringify(line))
    assert.equal(item.posterVeto, undefined, JSON.stringify(line))
    assert.deepEqual(append(prepare(), item).images, [card.src])
  }
  const order = '下一句不要在投影上显示。'
  const previous = (await relay([order, stop])).finals[1]
  assert.equal(previous.private, true)
  assert.equal(previous.posterVeto, undefined)
  for (const fields of [{ heard: '这段保密。' }, { gapReview: '今天再看那幅图。' }]) {
    const item = (await relay([{ text: stop, ...fields }], 'whisper')).finals[0]
    assert.equal(item.private, true)
    assert.equal(item.posterVeto, undefined)
  }
})

test('没有这一次的实时信号、非相邻、跨人、待核、回放或歧义原件都不能认领关闭权', async () => {
  const item = (await relay([show, stop])).finals[1]
  const forged = append(prepare(), item, { posterVeto: true }, 5.1, false)
  assert.deepEqual(forged.images, [card.src])
  assert.deepEqual(reopen(forged).images, [card.src])
  for (const fields of [{ speaker: '乙' }, { partial: true }, { speakerReview: true }, { imported: true },
    { replayed: true }, { withdrawn: true }, { repair: true }, { checking: true }]) {
    assert.deepEqual(append(prepare(), { ...item }, fields).images, [card.src])
  }
  assert.deepEqual(append(prepare(), { ...item }, {}, 5.1, true, 1).images, [card.src])
  assert.deepEqual(append(prepare(), { ...item }, {}, 5.301).images, [card.src])
  assert.deepEqual(append(prepare(), item, {}, 5.300).images, [])
  assert.deepEqual(append(prepare(), item).images, [card.src])
})

test('撤下只触及刚显示的那一张，手选、重名或相同像素的不同卡不能让指代落到别处', async () => {
  const item = (await relay([show, stop])).finals[1]
  const second = { ...card, id: 'q', title: '海岛地图', src: 'data:image/png;base64,Qg==' }
  const live = prepare([card, second], show, '甲')
  const stopped = append(live, { ...item }, { speaker: '甲' })
  assert.deepEqual(stopped.session.posterHolds, [[card.id, 1]])
  assert.deepEqual(stopped.images, [])
  assert.deepEqual(append(prepare([card], show, '甲'), { ...item }).images, [card.src])
  for (const cards of [[card, { ...second, src: card.src }], [card, { ...second, title: card.title }],
    [{ ...card, visibility: 'manual' }], [{ ...card, visibility: 'private' }]]) {
    const before = prepare(cards)
    const after = append(before, { ...item })
    assert.equal(after.session.posterHolds, undefined)
    assert.deepEqual(after.images, before.images)
  }
})

test('旧投影、复制的投影、授权材料变化及不明身份均不能产生新撤图', async () => {
  const item = (await relay([show, stop])).finals[1]
  for (const alter of [
    prior => { prior.projection = prepare().projection },
    prior => { prior.projection = { ...prior.projection } },
    prior => { prior.desk = prepare().desk },
    prior => { prior.session.speech = 'whisper-speakers' },
    prior => { prior.session.records = [...prior.session.records] },
    (_, cards) => { cards[0].src = 'data:image/png;base64,Qg==' },
    (_, cards) => { cards[0].visibility = 'manual' },
    (_, cards) => { cards[0] = { ...cards[0], id: 'q' } },
    (_, cards) => { cards[0].id = 'q' },
  ]) {
    const prior = prepare()
    assert.deepEqual(prior.images, [card.src])
    alter(prior, prior.desk.presentation.cards)
    assert.equal(append(prior, { ...item }).session.posterHolds, undefined, String(alter))
  }
})

test('真实口语的文件、试讲、已标私密、非预览和非相邻旧条目均不执行撤图', async () => {
  const item = (await relay([show, stop])).finals[1]
  for (const opts of [{ preview: false }, { rehearsal: true }]) {
    const final = (await relay([show, stop], 'aliyun', opts)).finals[1]
    assert.equal(final.private, true)
    assert.equal(final.posterVeto, undefined)
  }
  const original = (await relay([{ text: stop, private: true }], 'whisper')).finals[0]
  assert.equal(original.private, true)
  assert.equal(original.posterVeto, undefined)
  for (const flag of ['replayed', 'imported', 'repair', 'draft', 'hidden', 'speakerReview', 'checking',
    'screenNext', 'gapRestored', 'verifiedShort']) {
    assert.equal(append(prepare(), { ...item, [flag]: true }).session.posterHolds, undefined)
  }
  const next = append(prepare(), { final: keep, id: 'relay' })
  assert.equal(append(next, { ...item }).session.posterHolds, undefined)
})

test('明确指向上一张图后出现短暂停顿或礼貌插语，隐私和撤图仍可同时成立', async () => {
  for (const [draft, final] of [
    ['这张照片，请', '这张照片，请先别投屏。'],
    ['那张图麻烦', '那张图麻烦不要展示。'],
    ['刚才那页，麻烦先别', '刚才那页，麻烦先别公开。'],
    ['这张图，', '这张图，请不要展示。'],
    ['这张图，暂时别', '这张图，暂时别展示。'],
  ]) {
    assert.ok(withdrawLastPoster(final))
    for (const line of [final, [draft, final]]) {
      const { finals, calls } = await relay([show, line])
      const item = finals[1]
      assert.equal(item.private, true)
      assert.equal(item.posterVeto, true)
      assert.ok(!JSON.stringify(calls).includes(final))
      const stopped = append(prepare(), item)
      withheld(stopped)
      assert.deepEqual(stopped.images, [])
      assert.deepEqual(reopen(stopped).images, [])
    }
  }
  for (const final of ['那页麻烦撤下。', '这张截图，麻烦现在移除吧。', '这张照片请先关闭吧。'])
    assert.ok(withdrawLastPoster(final))
})

test('指代之后仍需完整命令，第二个宾语、转述、疑问或独立隐私提示都不能扩大作用范围', async () => {
  for (const phrase of [
    '那张图请不要撤掉。', '那张图，请先撤下图注。', '这张图请别展示我的地址。', '这张图，麻烦不要公开这句话。',
    '她说，刚才那页，麻烦不要公开。', '那幅原图请不要展示吗？', '“这张照片，请先别投屏。”',
    '这张照片请放错了。', '这张照片，请先别投屏，今天不方便。', '这张图，请展示下一张。',
  ]) assert.equal(withdrawLastPoster(phrase), false, phrase)
  for (const draft of ['这张图，我先不讲。', '下一句请先别公开。', '这个页面，请大家保密。']) {
    const item = (await relay([show, [draft, '这张图，请不要展示。']])).finals[1]
    assert.equal(item.private, true)
    assert.equal(item.posterVeto, undefined)
    assert.deepEqual(append(prepare(), item).images, [card.src])
  }
})

test('一张原图收起后，纯引图短题留下讲到的名字，原句和出处都还在', async () => {
  for (const request of ['请看','请看一下','现在我们来看','请大家看','大家看看','我们再来看一下']) {
    const text = request + card.title + '。'
    const { finals } = await relay([text, stop])
    const before = prepare([card], text)
    assert.deepEqual(before.images, [card.src], text)
    const after = append(before, finals[1])
    for (const state of [after, reopen(after), reopen(reopen(after))]) {
      assert.deepEqual(state.images, [])
      const graph = state.projection.graph
      const item = graph.branches.flatMap(b => b.groups.flatMap(g => g.items)).find(p => p.id === graph.activeId)
      assert.equal(item.text, card.title, text)
      assert.equal(item.detail, text)
      assert.equal(item.allowArt, false)
      assert.equal(state.session.records[0].text, text)
      assert.equal(state.shadow.rows[0].text, text)
      assert.equal(state.session.records[1].private, true)
      assert.ok(!JSON.stringify(graph).includes(stop))
    }
  }
})

test('纯引图短题不改事实、位置、引语、修饰语及名称本身', async () => {
  const statements = ['请看庭院全景图。','请看庭院全景图的右侧。','这里画的是庭院全景图。','请看庭院全景图，这里的回廊很长。','我们先说庭院全景图。','“请看庭院全景图”是题目。','请看庭院全景图吗？','请勿展示庭院全景图。']
  for (const [i, text] of statements.entries()) {
    const source = i === 0 ? { ...card, title: '请看庭院全景图' } : card
    const { finals } = await relay([text, stop])
    const before = prepare([source], text)
    const after = append(before, finals[1])
    const items = after.projection.graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
    assert.equal(items.some(p => p.text === card.title), false, text)
    assert.equal(after.session.records[0].text, text)
  }
})

test('口头制止带句末“了”时只撤下当前明确点名的图，不机械截掉完成时', async () => {
  for (const [draft, final] of [
    ['这张图别展', '这张图别展示了。'],
    ['那幅原图，', '那幅原图，麻烦不要投屏了。'],
    ['这页请先', '这页请先不要公开了。'],
    ['请不要再', '请不要再展示这张照片了。'],
    ['麻烦先别', '麻烦先别把那张图放上去了。'],
  ]) {
    assert.ok(withdrawLastPoster(final), final)
    for (const line of [final, [draft, final]]) {
      const { finals, calls } = await relay([show, line])
      const item = finals[1]
      assert.equal(item.private, true, final)
      assert.equal(item.posterVeto, true, final)
      assert.ok(!JSON.stringify(calls).includes(final))
      const stopped = append(prepare(), item)
      withheld(stopped)
      assert.deepEqual(stopped.images, [])
      assert.deepEqual(reopen(stopped).images, [])
    }
  }
  for (const text of [
    '这张图撤下了。', '我们已经把那张图收起来了。', '这张图已经没有展示了。',
    '这幅图别展示了吧？', '这张照片请不要删掉了。', '别把这页的答案放上去了。',
    '她说这张图别展示了。', '这张图不要展示了，换另一张。', '能不能不要显示这张图了？',
    '如果换了主题，这张图就别展示了。', '这页不显示了，是不是出了问题？',
  ]) assert.equal(withdrawLastPoster(text), false, text)
})

// The live relay, not a row reconstructed from storage, decides whether to
// send an automatic instruction. A separate manual choice has no such power.
const order = '不要再展示这幅图。'
const fragment = ['不要再展示', order]
async function offerStop({ line = fragment, before = prepare(), extra, start = 1.8, interrupt } = {}) {
  const { packets, finals, calls } = await relay([show, line])
  const item = finals[1]
  assert.equal(item.private, true)
  assert.equal(item.posterVeto, undefined)
  assert.ok(!JSON.stringify(calls).includes(order))
  const { shadow, projection, session, desk } = before
  const cards = activePresentation(desk).cards
  const listen = posterFragments()
  for (const packet of packets) {
    if (packet.partial) interrupt?.(packet, listen, projection)
    listen(packet, projection)
  }
  const records = appendCaptured(session.records, {
    recorded: true, speaker: '', private: true, text: item.final, at: '00:01', to: '00:02', ...extra,
  })
  shadow.sync(records, [], { begin: start, end: start + 0.7 })
  const args = [session, records, shadow, projection, cards, item, 0]
  assert.equal(captureVeto(...args), undefined)
  const ticket = posterStopOffer(...args, { projection, graph: projection.graph })
  const state = frame({ ...session, records }, shadow, desk, projection)
  return { ticket, state, item }
}
function inspect({ ticket, state: { session, shadow, projection, desk } }, graph = projection.graph) {
  return [ticket, session, shadow, projection, activePresentation(desk).cards, graph]
}
test('分段禁令仍保持私密且不跨句自动操作，人工撤下只作用于已展示的这次原图', async () => {
  const stream = Array.from(order, (_, i) => order.slice(0, i + 1))
  for (const line of [fragment, ['不要再展示这', order], ['不要再展示这幅', order], stream]) {
    const before = await offerStop({ line })
    const { state, ticket } = before
    withheld(state)
    assert.deepEqual(state.images, [card.src])
    assert.deepEqual(reopen(state).images, [card.src])
    assert.equal(state.session.posterHolds, undefined)
    assert.ok(ticket, '只有讲者能看到撤图操作')
    assert.equal(JSON.stringify(ticket), '{}')
    assert.equal(posterStopStatus(...inspect(before)), 'ready')
    const posterHolds = stopPresentedPoster(...inspect(before))
    assert.deepEqual(posterHolds, [[card.id, 1]])
    assert.equal(stopPresentedPoster(...inspect(before)), undefined)
    const next = frame({ ...state.session, posterHolds }, state.shadow, state.desk, state.projection)
    assert.equal(posterStopStatus(...inspect({ ticket, state: next })), 'removed')
    for (const after of [next, reopen(next), reopen(reopen(next))]) {
      withheld(after)
      assert.deepEqual(after.images, [])
      assert.equal(after.session.records[1].text, order)
      assert.equal(after.desk.presentation.cards[0].src, card.src)
      assert.doesNotMatch(JSON.stringify(after.projection.graph), /posterHolds|posterStop/)
    }
    assert.deepEqual(append(reopen(next), { final: show }).images, [card.src])
  }
})

test('错峰、改口、跨人、复听与未确认命令不产生选项', async () => {
  for (const options of [
    { line: ['这句保密。', order] }, { line: ['不要再展示', '不要再展示这幅图吗？'] },
    { line: ['不要再展示', '别再展示', order] }, { start: 5.301 }, { start: -1 },
    { extra: { speaker: '乙' } }, { extra: { speakerReview: true } },
    { extra: { gapReview: '另一个候选' } }, { extra: { imported: true } },
    { extra: { withdrawn: true } }, { extra: { replayed: true } },
    { interrupt: (p, listen, proj) => listen({ ...p, id: 'another' }, proj) },
    { interrupt: (_, listen) => listen({ restart: true }) },
  ]) {
    const { ticket, state } = await offerStop(options)
    assert.equal(ticket, undefined, JSON.stringify(options))
    assert.equal(state.session.posterHolds, undefined)
  }
})

test('旧句柄不能跨新场、换授权、重开、改稿、重名图、替换画面或下一句话', async () => {
  const snapshot = await offerStop()
  const [ticket, session, adapter, projection, cards, graph] = inspect(snapshot)
  const other = prepare()
  const bad = [
    [{ ...ticket }, session, adapter, projection, cards, graph],
    [ticket, { ...session, id: 'other' }, adapter, projection, cards, graph],
    [ticket, { ...session, records: session.records.slice() }, adapter, projection, cards, graph],
    [ticket, session, other.shadow, projection, cards, graph],
    [ticket, session, adapter, { ...projection }, cards, graph],
    [ticket, session, adapter, projection, cards.slice(), graph],
    [ticket, session, adapter, projection, cards, { ...graph, activeId: 'other' }],
    [ticket, session, adapter, projection, cards, { ...graph, branches: [] }],
    inspect({ ticket, state: reopen(snapshot.state) }),
  ]
  for (const args of bad) assert.equal(stopPresentedPoster(...args), undefined)
  for (const alter of [
    (card, cards) => cards.push({ ...card, src: card.src + 'a', id: 'b' }),
    card => { card.id += 'x' }, card => { card.src += 'x' },
    card => { card.visibility = 'manual' }, card => { card.excluded = true },
    card => { card.title += 'x' },
  ]) {
    const candidate = await offerStop()
    const args = inspect(candidate)
    alter(args[4][0], args[4])
    assert.equal(stopPresentedPoster(...args), undefined)
  }
  const later = append(snapshot.state, { final: keep })
  assert.equal(stopPresentedPoster(...inspect({ ticket, state: later })), undefined)
  assert.equal(stopPresentedPoster(...inspect(snapshot)), undefined)
})

function archiveOf({ session, shadow, desk, projection }) {
  const entry = { ...session, desk }
  return { ...entry, engineV2: snapshotFor(entry, shadow, [], [], projection) }
}
test('禁令先保存后手点，同一授权的并发分支只遮住已确认来源，存档和克隆不能携带操作权', async () => {
  const snap = await offerStop()
  const raw = archiveOf(snap.state)
  const before = canvasData(structuredClone(raw))
  const entry = { ...raw, posterHolds: stopPresentedPoster(...inspect(snap)) }
  const saved = canvasData(structuredClone(entry))
  const peer = structuredClone(before)
  peer.desk.notes = '另一窗口的独立备注'
  assert.equal(changedVeto(before, saved), false)
  assert.equal(changedVeto(before, saved, entry), true)
  assert.deepEqual(disputedPosters(before, saved, peer, null, entry), [[card.id, 1]])
  assert.deepEqual(disputedPosters(before, saved, peer, { count: 1, serial: 1 }, entry), [[card.id, 1]])
  for (const replay of [saved, structuredClone(entry), { ...entry, records: structuredClone(entry.records) },
    { ...entry, id: 'new' }, { ...entry, desk: structuredClone(entry.desk) }]) {
    assert.equal(changedVeto(before, saved, replay), false)
    assert.deepEqual(disputedPosters(before, saved, peer, null, replay), [])
  }
  assert.equal(changedVeto(saved, saved, entry), false)
  assert.deepEqual(disputedPosters(before, saved, peer, { count: 0, serial: 0 }, entry), [])
  for (const change of [{ visibility: 'private' }, { src: 'data:image/png;base64,Qg==' }, { title: '新展厅' }]) {
    const changed = structuredClone(peer)
    Object.assign(changed.desk.presentation.cards[0], change)
    assert.equal(disputedPosters(before, saved, changed, null, entry), null)
  }
})

test('另有公开及私人资料时，两个存档分支均保留其它原图和原授权', async () => {
  const first = { ...card, id: 'first', title: '河畔长廊图', src: 'data:image/png;base64,Qg==' }
  const other = { ...card, id: 'other', title: '材料清单', visibility: 'private', src: 'data:image/png;base64,Qw==' }
  const before = prepare([first, card, other], '请看河畔长廊图。')
  const record = { recorded: true, speaker: '', text: show, at: '00:02', to: '00:03' }
  const records = [...before.session.records, record]
  const next = appendExcerpt(before.session.outline, before.session.sources, record, 1, records)
  before.shadow.sync(records, [], { begin: 2, end: 3 })
  const live = frame({ ...before.session, ...next, records }, before.shadow, before.desk, before.projection)
  assert.deepEqual(live.images.sort(), [first.src, card.src].sort())
  const snap = await offerStop({ before: live, start: 3.5 })
  const raw = archiveOf(snap.state)
  const entry = { ...raw, posterHolds: stopPresentedPoster(...inspect(snap)) }
  const saved = canvasData(structuredClone(entry))
  const peer = canvasData(structuredClone(raw))
  const holds = disputedPosters(peer, saved, peer, null, entry)
  assert.deepEqual(holds, [[card.id, 2]])
  for (const s of [saved, { ...peer, posterHolds: holds }]) {
    const reopened = reopen({ ...snap.state, session: s })
    assert.deepEqual(reopened.images, [first.src])
    assert.deepEqual(reopened.desk.presentation.cards.map(c => c.visibility), ['auto','auto','private'])
  }
})
