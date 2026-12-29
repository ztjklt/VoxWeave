import test from 'node:test'
import assert from 'node:assert/strict'
import { placePosters, presentationCue } from '../src/presentation.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'
import { transcriptRows } from '../src/corrections.js'

const topics = [
  ['东线班次表', '时间'],
  ['涂层厚度表', '单位'],
  ['岛屿航路图', '方向'],
  ['剧场座位表', '位置'],
  ['果品批次单', '日期'],
]
const png = (value) => 'data:image/png;base64,' + Buffer.from(value).toString('base64')
function fixture(name, quick) {
  const first = {
    id: 'first-private', title: '图片 01', visibility: 'auto', src: png('current'),
    ...(quick ? { keywords: '', quickGranted: true, cueHints: name } : { keywords: name }),
  }
  const other = { id: 'archive-private', title: '仓位索引表', keywords: '', visibility: 'auto', src: png('archive') }
  return [first, other]
}
function publicRows(events) {
  return events.map((event, order) => ({
    sourceId: 'spoken-' + order, order, speaker: 'speaker', beginMs: order * 2000, endMs: (order + 1) * 2000,
    ...(typeof event === 'string' ? { text: event } : event),
  }))
}
function pictures(graph) {
  return graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items)).filter((p) => p.poster)
}
function decide(cards, events) {
  const rows = publicRows(events)
  const graph = { sceneMode: 'auto', branches: [], weights: {} }
  let id = 0
  placePosters(graph, cards, rows, () => null, {
    key: () => 'v' + ++id, safe: () => true, narrated: true, posterRows: new Set(rows),
    evidence: new Map(rows.map((r) => [r.sourceId, r])),
    publicTime: new Map(rows.map((r) => [r.sourceId, r.beginMs / 1000])),
  })
  const text = JSON.stringify(graph)
  for (const marker of ['first-private', 'archive-private', '图片 01', png('archive')]) {
    assert.equal(text.includes(marker), false)
  }
  return { items: pictures(graph), activeId: graph.activeId }
}
function actual(cards, events) {
  const live = {
    id: 'controlled-route', title: '演练', theme: 'ink', writer: 'excerpt', speech: 'whisper',
    autoArt: false, motionSession: true, outline: [], sources: {},
    records: transcriptRows(events.map((text, i) => ({
      recorded: true, text, begin: i * 2, to: '00:' + String((i + 1) * 2).padStart(2, '0'),
    }))),
  }
  const shadow = createShadow(live.id)
  shadow.sync(live.records, [], { restoring: true })
  return pictures(projectStage(stageView(live), shadow, { presentationCards: cards }).graph)
}

for (const [i, [name, field]] of topics.entries()) for (const quick of [false, true]) {
  const cards = fixture(name, quick)
  const [allowed, other] = cards
  const title = (group, index) => '图证意图 ' + group + '-' + (i + 1) + '-' + Number(quick) + '-' + index
  const intro = '请看' + name + '右上角。'
  const note = '图中的' + field + '有误。'
  const cue = '请展示' + name + '，' + note
  const positive = [
    [cue, 'mistake'],
    ['请大家看一下' + name + '。' + note, 'mistake'],
    ['请看' + name + '，这张图只是一个错误示例。', 'mistake'],
    ['请看' + name + '右上角，图中的' + field + '识别错了。', 'recognition', 'ne'],
    ['现在打开' + name + '，图上的' + field + '写反了。', 'mistake'],
  ]
  positive.forEach(([text, flag, position], index) => {
    test(title('明确展示', index), () => {
      assert.equal(presentationCue(text, cards), allowed)
      const { items, activeId } = decide(cards, [text])
      assert.equal(items.length, 1)
      assert.equal(items[0].id, activeId)
      assert.equal(items[0].image, allowed.src)
      assert.equal(items[0].text, name + '哪里有误？')
      assert.equal(items[0].posterFocus, position)
      assert.equal(items[0].posterCaution, flag)
    })
  })
  const uncertain = [
    name + '上的' + field + '有误。',
    '我把' + name + '上的' + field + '写错了。',
    '先纠正' + name + '上的' + field + '。',
    '也许' + name + '上的' + field + '有误。',
    name + '是之前的错误示例。',
  ]
  uncertain.forEach((text, index) => {
    test(title('纠错中', index), () => {
      assert.equal(presentationCue(text, cards), null)
      assert.equal(decide(cards, [text]).items.length, 0)
    })
  })
  const stopped = [
    [[{ ...allowed, visibility: 'manual' }, other], [cue]],
    [[{ ...allowed, visibility: 'private' }, other], [cue]],
    [[{ ...allowed, excluded: true }, other], [cue]],
    [cards, [{ text: cue, withdrawn: true }]],
    [cards, [cue + '撤下。']],
    [cards, [{ text: cue, private: true }]],
  ]
  stopped.forEach(([deck, events], index) => {
    test(title('收回', index), () => assert.equal(decide(deck, events).items.length, 0))
  })
  const conflict = [
    [cards, ['有人说：“' + cue + '”']],
    [cards, ['如果审批通过，请展示' + name + '，' + note]],
    [cards, [cue + '请先不要放。']],
    [cards, [cue + '不过请展示仓位索引表。']],
    [[allowed, { ...other, title: name }], [cue]],
    [cards, ['暂时别展示', name + '，' + note]],
    [cards, ['请展示' + name + '，图中的' + field + '有误吗？']],
    [cards, ['演示口令是“请看' + name + '”。' + note]],
  ]
  conflict.forEach(([deck, events], index) => {
    test(title('冲突', index), () => assert.equal(decide(deck, events).items.length, 0))
  })
  const late = [
    [note, 'mistake'],
    [{ text: note, speaker: 'other' }],
    [{ text: note, beginMs: 8000, endMs: 9000 }],
    [{ text: note, partial: true }],
    [{ text: note, withdrawn: true }],
    ['图中的' + field + '可能有误。'],
    ['图中的' + field + '没有错误。'],
  ]
  late.forEach(([tail, warning], index) => {
    test(title('后说', index), () => {
      const before = decide(cards, [intro]).items
      const after = decide(cards, [intro, tail]).items
      assert.equal(before.length, 1)
      assert.equal(after.length, 1)
      assert.equal(after[0].id, before[0].id)
      assert.equal(after[0].image, before[0].image)
      assert.equal(after[0].posterFocus, 'ne')
      assert.equal(after[0].posterCaution, warning)
    })
  })
  for (const [index, text] of [
    '来看' + name + '。', '这份' + name + '用于核对记录。', '我们把' + name + '的误差范围标在边上。',
  ].entries()) {
    test(title('普通', index), () => {
      assert.equal(presentationCue(text, cards), allowed)
      const { items } = decide(cards, [text])
      assert.equal(items.length, 1)
      assert.equal(items[0].posterCaution, undefined)
      assert.equal(items[0].posterFocus, undefined)
    })
  }
  const complete = [
    [[cue], cards, 1, 'mistake'],
    [[positive[3][0]], cards, 1, 'recognition'],
    [[uncertain[0]], cards, 0],
    [[intro, note], cards, 1, 'mistake'],
    [[cue], stopped[1][0], 0],
    [[cue + '撤下。'], cards, 0],
  ]
  complete.forEach(([events, deck, count, flag], index) => {
    test(title('投影数据', index), () => {
      const result = actual(deck, events)
      assert.equal(result.length, count)
      if (count) {
        assert.equal(result[0].posterCaution, flag)
        assert.equal(result[0].image, allowed.src)
      }
    })
  })
}
