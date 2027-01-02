import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { connectSpeech } from '../server/speech.js'
import { appendExcerpt } from '../src/corrections.js'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { captureVeto, keepWithdrawnPosters } from '../src/engine/captureVeto.js'
import { reportLivePacket } from '../src/engine/posterTiming.js'
import { withdrawLastPoster } from '../src/posterVeto.js'

const show = '请看浅滩分布图。'
const lead = '低潮时浅滩露出了沙脊，风顺着岸线向北吹，第二批观察员沿堤岸向南走到尽头。潮水重新漫过石阶的时候，最远的浮标刚好回到了原来的位置。'
const stop = '请撤下当前这张图片。'

// Recognition packets only. Use the actual finalizer and live projection, no audio or provider.
async function relay(text, { first = show, draft, start = 1500, end = 18600, options } = {}) {
  let remote
  const calls = []
  class Wire extends EventEmitter {
    readyState = 1
    sent = []
    send(data) { this.sent.push(JSON.parse(data)) }
    close() { if (this.readyState === 1) { this.readyState = 3; this.emit('close') } }
  }
  class Remote extends Wire { constructor() { super(); remote = this } }
  const client = new Wire(), closed = once(client, 'close')
  connectSpeech(client, { DASHSCOPE_WORKSPACE: 'memory' }, 'aliyun', '', Remote, {
    preview: true, speakers: [], animation: true, waitAfterMs: 0,
    planAnimation: async (_, value) => { calls.push(value) },
    disambiguate: async (_, value) => { calls.push(value) }, ...options,
  })
  const send = (event, sentence) => remote.emit('message', JSON.stringify({
    header: { event, task_id: remote.sent[0].header.task_id }, payload: { output: { sentence } },
  }))
  remote.emit('open')
  send('task-started')
  send('result-generated', { sentence_id: 1, begin_time: 0, end_time: 1200, text: first, sentence_end: true })
  const turn = { sentence_id: 2, begin_time: start }
  if (draft) send('result-generated', { ...turn, text: draft, sentence_end: false })
  send('result-generated', { ...turn, text, end_time: end, sentence_end: true })
  client.emit('message', Buffer.from('stop'), false)
  send('task-finished')
  await closed
  assert.ok(client.sent.at(-1).end)
  assert.ok(!client.sent.some(p => p.partial && p.posterVeto))
  const finals = client.sent.filter(p => 'final' in p)
  assert.equal(finals.length, 2)
  return { packet: finals[1], first: finals[0], meta: client.sent.find(p => p.meta)?.meta, calls }
}

function stage({ packet, first, meta }, offset = 0) {
  const cards = [{ id: 'tide', title: '浅滩分布图', visibility: 'auto', src: 'data:image/png;base64,QQ==' }]
  const row = { recorded: true, text: first.final, speaker: '' }
  const s = { ...appendExcerpt([], {}, row, 0), id: 'tide', writer: 'excerpt', speech: 'aliyun',
    sceneMode: 'talk', sessionMeta: meta, records: [row], autoArt: true, theme: 'ink' }
  const shadow = createShadow(s.id)
  shadow.sync(s.records, [], { begin: first.at + offset, end: first.to + offset })
  const project = (entry, prev) => projectStage(stageView(entry), shadow, { presentationCards: cards }, prev)
  const before = project(s)
  assert.deepEqual(before.posterSources, [cards[0].src])
  const records = [row, { recorded: true, speaker: '', text: packet.final, private: packet.private }]
  shadow.sync(records, [], { begin: packet.at + offset, end: packet.to + offset })
  const args = [s, records, shadow, before, cards, packet, 0]
  return { args, after: posterHolds => project({ ...s, records, posterHolds }, before) }
}

// recording.js marks a packet only for this synchronous handoff.
function dispatch(args, originMs = 0, through = 18700) {
  let holds
  reportLivePacket(args[5], { originMs }, through, false, () => { holds = captureVeto(...args) })
  return holds
}

test('独立的末句只撤眼前一张已授权的原图，整条定稿保留在本地', async () => {
  const text = lead + stop
  const input = await relay(text)
  const { args, after } = stage(input)
  assert.equal(input.packet.final, text)
  assert.equal(input.packet.posterVeto, true)
  assert.equal(input.packet.private, true)
  assert.ok(!input.calls.includes(text))
  assert.equal(args[2].rows.at(-1).text, '')
  const holds = dispatch(args)
  assert.deepEqual(holds, [['tide', 1]])
  assert.equal(dispatch(args), undefined)
  assert.deepEqual(after(holds).posterSources, [])
  assert.equal(withdrawLastPoster(text), false)
  assert.equal(keepWithdrawnPosters(...args), undefined)
})

test('同一动作允许明确的当前指代和把字句，不跨草稿或时间断点', async () => {
  for (const text of [stop, lead + '请撤下这幅图。', '木架已经装好了。麻烦把当前这张照片撤下！',
    '库区水位已经升至八十厘米，靠岸的小船已经移到了东侧码头。' + stop])
    assert.equal((await relay(text)).packet.posterVeto, true, text)
  for (const variation of [{ draft: lead }, { draft: '我在引用' }, { draft: lead + stop },
    { start: 1100 }, { start: 4701 }, { end: null }, { first: show + '下面我来读一句原话。' },
    { options: { rehearsal: true } }, { options: { speakers: ['甲', '乙'] } }])
    assert.equal((await relay(lead + stop, variation)).packet.posterVeto, undefined, JSON.stringify(variation))
})

test('整段复核，不能截掉引语、状态、否定、隐私、假设、改口或另一个对象', async () => {
  for (const text of [
    '主持人交代了下面的内容。' + lead + stop, '我在念台词。' + lead.repeat(3) + stop,
    lead + '屏幕上弹出了一行字。' + stop, lead + '刚才已经撤下了当前这张图片。',
    lead + '这张图没显示。' + stop, lead + '不要这样操作。' + stop,
    '这是私密内容，不能公开。' + lead + stop, '如果潮水退了。' + lead + stop,
    lead + '您说的是不是' + stop, lead + stop + '不对，保留。', lead + '请看桥面图。' + stop,
    lead.slice(0, -1) + '，' + stop, lead + '请撤下当前这张。', lead + '请撤下当前这张图片？',
    '等大家准备好了。' + stop, '我们提出了一个方案。' + stop,
    '有人发了一段语音，工具已经备齐了。' + stop, '上一条已经执行完了。' + stop,
    '先别记录，工具已经备齐了。' + stop, '不要撤下当前这张图片。', '请撤下当前这张图片的话。',
    lead.repeat(9) + stop, lead + ' '.repeat(65) + stop,
    lead + '请撤下那张图片。', lead + '请撤下当前这一页。', lead + '请隐藏当前这张图片。',
  ]) assert.equal((await relay(text)).packet.posterVeto, undefined, text)
  const omitted = await relay('请别记录这段。' + lead + stop)
  assert.equal(omitted.packet.private, true)
  assert.equal(omitted.packet.final, '')
  assert.equal(omitted.packet.posterVeto, undefined)
  assert.ok(!omitted.calls.some(s => s.includes(stop)))
})

test('重验原图身份和授权，单有控制位不能跨人、跨轮、借更换的图或歧义原文撤图', async () => {
  const source = await relay(lead + stop)
  for (const change of [
    a => { a[1][1].speaker = '乙' }, a => { a[6] = 1 }, a => { a[4][0].visibility = 'manual' },
    a => { a[0].accountPause = true }, a => { a[5].replayed = true },
    a => { a[4] = structuredClone(a[4]) }, a => { a[4][0].excluded = true },
    a => { a[5].final = a[1][1].text = '她举了个例子。' + lead + stop },
  ]) {
    const { args } = stage(structuredClone(source))
    change(args)
    assert.equal(dispatch(args), undefined)
  }
})

test('副本、过期回执、跨连接、未走完或与录制不符的时钟不能取得撤图权', async () => {
  const source = await relay(lead + stop)
  assert.deepEqual(dispatch(stage(structuredClone(source), 43.5).args), [['tide', 1]])
  assert.equal(captureVeto(...stage(structuredClone(source)).args), undefined)
  for (const [origin, through] of [[1300, 18700], [0, 18500], [0, 22101]])
    assert.equal(dispatch(stage(structuredClone(source)).args, origin, through), undefined)
  const { args } = stage(source)
  args[5].to -= 0.5
  assert.equal(dispatch(args), undefined)
})
