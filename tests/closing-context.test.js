import assert from 'node:assert/strict'
import test from 'node:test'
import { stageView } from '../src/editorial.js'
import { canvasData } from '../src/sessions.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { publisher } from '../src/engine/publication.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { snapshotFor } from '../src/engine/storage.js'
import {
  allowClosing, approvedClosing, closingDisplay, closingSummary, currentClosing, prepareClosing,
} from '../src/engine/closingSummary.js'

// When automatic is true, let the normal offline excerpt writer select
// every card. The other route exercises older outlines and partial spans.
function session(lines, automatic = false) {
  const live = { id: 'context', title: '现场讨论', theme: 'ink', speech: 'aliyun',
    writer: automatic ? 'excerpt' : 'deepseek', outline: [], sources: {}, records: [] }
  const shadow = createShadow(live.id, () => 0)
  for (const [i, input] of lines.entries()) {
    const [text, card = text.replace(/。$/u, ''), extra] = Array.isArray(input) ? input : [input]
    const record = { recorded: true, speaker: '甲', begin: i * 4, end: i * 4 + 3.5, text, ...extra }
    live.records.push(record)
    shadow.sync(live.records)
    if (automatic) {
      Object.assign(live, recordedExcerpt(live, record, i, shadow.rows))
    } else if (card) {
      const label = '片段 ' + (i + 1), points = [card].flat()
      live.outline.push({ label, topicId: 't' + i, points, pointSources: points.map(() => i) })
      live.sources[label] = [i]
    }
  }
  return { live, shadow, frame: projectStage(stageView(live), shadow) }
}
const entries = ({ frame, shadow }) => closingSummary(frame, shadow.rows)
const sections = lines => entries(session(lines)).map(e => e.section)
const intro = text => [text, null]
const thesis = '主要结论是，夜间要保留应急通道'

test('转述、长引语和嵌套举例不借内部的结论或决定抬高身份', () => {
  for (const speaker of ['甲', '']) {
    const turn = (line, point = null) => [line, point, { speaker }]
    assert.deepEqual(sections([turn('老杜说。'), turn('嗯。'), turn(thesis, thesis)]), [])
    assert.deepEqual(sections([turn('嘉宾说：“先看现状。'), turn(thesis, thesis), turn('明天再议。”')]), [])
  }
  assert.deepEqual(sections([intro('我举个例子。'), intro('我的结论是。'), '深夜可以分批进场。']), ['example'])
  assert.deepEqual(sections(['暂定周末夜间开放。', intro('例如。'), '决定周末夜间开放。']), ['pending', 'example'])
  assert.deepEqual(sections([['老杜说：“保留两条通道。”' + thesis + '。', thesis]]), ['main'])
})

test('只收回同一讲者最近的那句，压低事后限定，保留明确的否定决定', () => {
  assert.deepEqual(sections(['我可没说夜班导致延误。', '这不代表夜班应该取消。', '决定不再缩短夜班。']), ['main'])
  const replacement = '正式决定，夜间保留一个入口'
  const line = thesis + '。不对，我说错了，' + replacement + '。'
  assert.deepEqual(entries(session([[line, [thesis, replacement]]])).map(e => e.text), [replacement])
  assert.deepEqual(sections([thesis, intro('嗯。'), intro('我收回刚才的结论。')]), [])
  assert.deepEqual(sections([thesis + '，我收回刚才的结论。']), [])
  assert.deepEqual(sections([thesis + '，这只是个例子。']), ['example'])
  for (const next of [intro('我说错了吗？'), intro('前面那个数字我说错了。'), ['我说错了。', null, { speaker: '乙' }]])
    assert.deepEqual(sections([thesis, next]), ['main'])
  for (const [last, kind] of [['刚才说的只是一个例子。', 'example'], ['刚才的结论还需要核实。', 'pending']]) {
    const [entry] = entries(session([thesis, intro(last)]))
    assert.equal(entry.section, kind)
    assert.deepEqual(entry.links, [{ index: 0, role: '原话' }, { index: 1, role: '补充说明' }])
  }
})

test('自动原句摘录按停后找回分开说的主线和证据，重开正文、分类和出处一致', () => {
  const run = session(['主要结论是。', '社区应当保留夜间班车。', '依据是。', '最近三个月深夜都有乘客。',
    '晚班的人手仍待确认。', '谢谢大家，欢迎关注我们。'], true)
  const { live, shadow, frame } = run
  const all = entries(run)
  assert.deepEqual(all.map(e => [e.section, e.links.map(l => l.index)]),
    [['main', [1, 0]], ['support', [3, 2]], ['pending', [4]]])
  for (const e of all) assert.ok(live.records[e.links[0].index].text.includes(e.text))
  const saved = canvasData(JSON.parse(JSON.stringify({ ...live, engineV2: snapshotFor(live, shadow, [], [], frame) })))
  const restored = createShadow(saved.id)
  restored.sync(saved.records, saved.outline.map(b => ({ id: b.topicId, label: b.label })),
    { restoring: true, snapshot: saved.engineV2 })
  const reopened = projectStage(stageView(saved), restored)
  assert.deepEqual(closingSummary(reopened, restored.rows), all)
  assert.equal(reopened.graph.closing, undefined)
  const body = '入口保留应急通道'
  for (const meta of [{ speaker: '乙' }, { begin: 28, end: 32 }, { speaker: '' }])
    assert.deepEqual(sections([intro('我的结论是。'), [body, body, meta]]), ['highlight'])
  assert.deepEqual(sections([intro('我的结论是。'), ['不公开。', null, { private: true }], body]), ['highlight'])
})

test('裸决定只能复用本卡已公开且逐字对得上的详情，展示端不接收原话和内部索引', () => {
  const replacement = '正式决定，周末加开夜间班车。'
  const run = session(['主要结论是，社区应当保留夜间班车。', '不对，我说错了。', replacement], true)
  const { frame: p, shadow: j } = run
  const pages = prepareClosing(p, j.rows)
  assert.deepEqual(pages.flat().map(e => e.text), [replacement])
  const token = allowClosing(pages, 0)
  const closing = currentClosing(token, pages, p, j.rows, p.graph)
  assert.deepEqual(Object.keys(closing.items[0]).sort(), ['id', 'section'])
  const graph = structuredClone(p.graph)
  const item = graph.branches.flatMap(b => b.groups.flatMap(g => g.items)).find(e => e.id === closing.items[0].id)
  assert.equal(item.detail, replacement)
  assert.equal(closingDisplay({ ...graph, closing }).entries[0].text, replacement)
  item.detail = '正式决定，撤销周末班车。'
  assert.deepEqual(closingSummary({ ...p, graph }, j.rows), [])
  assert.equal(approvedClosing({ ...graph, closing }), false)
  assert.equal(currentClosing(token, pages, p, j.rows, graph), undefined)
  delete item.detail
  assert.equal(closingDisplay({ ...graph, closing }), undefined)
})

test('前文结论不受片尾互动挤占，重复结论保留不同的可回看位置', () => {
  const opinion = '所以我认为，周末应该增加开放时段'
  const lines = ['先看各组记录。', opinion, ...Array.from({ length: 30 }, (_, i) => '最终可以安排第' + (i + 1) + '组参观。'),
    opinion, '最后请大家把问题发在评论区。']
  const result = entries(session(lines))
  assert.deepEqual(result.filter(e => e.section === 'main').map(e => [e.text, e.links.map(l => l.index)]),
    [[opinion, [1, 32]]])
  assert.equal(result.some(e => e.text.includes('评论区')), false)
  assert.deepEqual(sections(['主要结论是，点赞数不能代替满意度。']), ['main'])
  assert.deepEqual(sections([thesis + '。每次交接都要当面核对。']), ['main'])
})

test('撤回到界面刷新之间的旧回顾页不能重发，换图保留同一页', () => {
  for (const mode of ['sync', 'private', 'block', 'revision', 'review']) {
    const { live, shadow: j, frame: p } = session([intro('我的结论是。'), '深夜仍要保留班车。'])
    const pages = prepareClosing(p, j.rows)
    const ticket = allowClosing(pages, 0)
    const page = () => currentClosing(ticket, pages, p, j.rows, p.graph)
    const graph = { ...p.graph, closing: page() }
    const send = publisher()
    send.connect('offline-display')
    const publish = () => send.issue({ type: 'show', data: { infinite: { graph } } }).data.infinite.graph.closing
    assert.ok(publish())
    assert.ok(approvedClosing({ ...graph, resources: {} }))
    if (mode === 'sync') {
      live.records[1] = { ...live.records[1], withdrawn: true }
      j.sync(live.records)
    } else if (mode === 'private') p.fallback.records[0].private = true
    else if (mode === 'block') p.blocked.add(0)
    else if (mode === 'revision') j.rows[1].revision++
    else p.fallback.needsReview = true
    assert.equal(publish(), undefined, mode)
    assert.equal(page(), undefined, mode)
    assert.equal(approvedClosing(graph), false, mode)
  }
})

test('数字更正之后的否认或待核以最新发言为准，换人不撤，旧额不会复活', () => {
  const revised = ['西区预算16万元。', '西区预算改为21万元。']
  const same = entries(session([...revised, '刚才的结论还需要核实。'], true))
  assert.deepEqual(same.map(e => [e.text, e.section]), [['西区预算21万元', 'pending']])
  assert.deepEqual(same[0].links, [
    { index: 1, role: '更正' }, { index: 0, role: '原话' }, { index: 2, role: '补充说明' },
  ])
  assert.deepEqual(entries(session([...revised, '这句话不属实。'], true)), [])
  const other = entries(session([...revised, ['不对，我说错了。', null, { speaker: '乙' }]], true))
  assert.deepEqual(other.map(e => [e.text, e.section]), [['西区预算21万元', 'revision']])
  assert.deepEqual(entries(session(revised)).map(e => e.text), ['西区预算改为21万元'])
})
