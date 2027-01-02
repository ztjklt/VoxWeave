import test from 'node:test'
import assert from 'node:assert/strict'
import { buildKnowledge, knowledgeStats } from '../src/engine/graph.js'
import { projectStage } from '../src/engine/project.js'
import { branchAt, composeAtlas, currentQuote, directoryQuotes } from '../src/engine/sessionAtlas.js'
import * as sections from '../src/engine/longSession.js'
import { planField } from '../src/engine/plan.js'
import { stabilizeField, layoutField } from '../src/fieldLayout.js'
import { graphStream, atlasInput } from './fixtures/long-graph.js'

const row = (n, text) => ({ sourceId: 'r' + n, text, speaker: '甲', revision: 1 })
const items = graph => graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
const state = ({ changed, ...result }) => result

test('排除被否认或转述的旧建议，下一条定稿仍可跟随', () => {
  const text = '光照改善促进幼苗生长。'
  const topics = [{ id: 't1', label: '光照改善' }, { id: 't2', label: '幼苗生长' },
    { id: 't3', label: '水分变化', refs: ['r3'] }]
  const proposals = [{ op: 'cause', ref: 'r1', rev: 1, quote: text, from: 't1', to: 't2' }]
  const first = buildKnowledge({ topics, proposals, rows: [row(1, text)] })
  assert.equal(first.pending.length, 1)
  const { id, refs } = first.pending[0]
  const actions = [{ op: 'confirm', id, refs }]
  const current = row(3, '水分变化已经标注。')
  for (const rows of [
    [row(1, text), row(2, '这句话不成立。'), current],
    [row(0, '有人说。'), row(1, text), current],
  ]) {
    const input = { rows, topics, proposals, actions, activeId: 't3' }
    const now = buildKnowledge(input, first)
    assert.deepEqual(now.rejected, [{ index: 0, reason: 'unasserted' }])
    assert.deepEqual([now.edges, now.pending], [[], []])
    assert.equal(now.activeId, 't3')
    assert.deepEqual(state(now), state(buildKnowledge(input)))
  }
  const corrected = buildKnowledge({ topics, proposals, actions, rows: [
    { ...row(1, text), revision: 2 }, current,
  ] }, first)
  assert.ok(corrected.rejected.some(r => r.reason === 'version'))
  assert.deepEqual([corrected.edges, corrected.pending], [[], []])
})

test('已确认的建议也要重查依赖，讲者否认依据即失效，其他人的异议不算撤回', () => {
  const topics = [{ id: 't1', label: '光照改善' }, { id: 't2', label: '幼苗生长' }]
  const rows = [row(1, '光照改善促进幼苗生长。'), row(2, '测量使用了相同仪器。')]
  const proposals = [{ op: 'cause', ref: 'r1', rev: 1, quote: rows[0].text,
    from: 't1', to: 't2', requires: ['r2@1'] }]
  const first = buildKnowledge({ topics, rows, proposals })
  const { id, refs } = first.pending[0]
  const input = { topics, rows, proposals, actions: [{ op: 'confirm', id, refs }] }
  const confirmed = buildKnowledge(input, first)
  assert.equal(confirmed.edges[0].requires[0].sourceId, 'r2')
  rows.push({ ...row(3, '这句话不成立。'), speaker: '乙' })
  const disputed = buildKnowledge(input, confirmed)
  assert.equal(disputed.edges[0].id, id)
  rows[2].speaker = '甲'
  const denied = buildKnowledge(input, disputed)
  assert.deepEqual(denied.rejected, [{ index: 0, reason: 'unasserted' }])
  assert.deepEqual([denied.edges, denied.pending], [[], []])
  assert.deepEqual(state(denied), state(buildKnowledge(input)))
})

test('一条原话多次引用只算一个要点，不同要点仍有歧义，撤回后旧提案不能恢复', () => {
  const text = '冷却系统，风扇。'
  const refs = [[0, 4], [5, 7]].map(([start, end]) => ({ sourceId: 'r1', revision: 1, start, end }))
  const points = [{ id: 'p1', text: '风扇', refs }]
  const topics = [{ id: 't1', label: '冷却系统' }, { id: 't2', label: '装置', points }]
  const proposals = [{ op: 'example', target: 't1', ref: 'r1', rev: 1, quote: text }]
  const data = { rows: [row(1, text)], topics, proposals }
  const first = buildKnowledge(data)
  assert.equal(first.pending[0]?.from, 'p1')
  points.push({ id: 'p2', text: '冷却', refs: ['r1'] })
  const next = buildKnowledge(data, first)
  assert.equal(next.rejected[0]?.reason, 'source_point')
  assert.deepEqual(next.pending, [])
  data.rows[0].withdrawn = true
  const hidden = buildKnowledge(data, next)
  assert.ok(hidden.nodes.every(n => !n.owner))
  assert.deepEqual([hidden.edges, hidden.pending], [[], []])
})

test('单条原话与目录遇到原地修订、重复编号、撤权及已清空的公开摘录均立即失效', () => {
  const stream = graphStream(81)
  const projection = projectStage(stream.session, stream.shadow)
  const address = projection.publicIds.get('p:r2:1')
  const original = atlasInput(stream, projection, sections, address)
  const query = stream.session.outline[1].points[0]
  for (const change of [
    x => x.rows[1].revision++,
    x => x.rows.at(-1).sourceId = x.rows[1].sourceId,
    x => x.projection.blocked.add(1),
    x => x.projection.withdrawn.add(1),
    x => x.projection.publicIds.set('other', address),
    x => x.session.records[1].private = true,
    x => x.projection.fallback.records[1] = { text: '' },
    x => x.projection.knowledge.nodes.find(n => n.id === 'p:r2:1').requires =
      [{ sourceId: 'r81', revision: 2, start: 0, end: 2 }],
  ]) {
    const x = structuredClone(original)
    x.projection.fallback = structuredClone(x.projection.fallback)
    const current = branchAt(x)
    assert.equal(currentQuote(x)?.text, query)
    assert.equal(directoryQuotes(x, { query })?.total, 1)
    assert.ok(composeAtlas(x, current, null))
    change(x)
    assert.equal(currentQuote(x), null)
    assert.equal(directoryQuotes(x, { query })?.total ?? 0, 0)
    assert.equal(composeAtlas(x, current, null), null)
  }
})

test('超过五百条后持续跟随，增量只重读新句，改稿和撤回不复用文字或旧页', () => {
  const stream = graphStream()
  const { session, shadow } = stream
  const before = projectStage(session, shadow)
  const repeat = projectStage(session, shadow, {}, before)
  assert.strictEqual(repeat.graph, before.graph)
  assert.equal(knowledgeStats(repeat.knowledge).reparsed, 0)
  const old = sections.sectionIndex(before.graph, before, shadow.rows)
  const prior = before.publicIds.get('p:r213:1')
  const original = session.outline[212].points[0]
  const oldPage = old.byId.get(prior)
  let last = repeat, plan
  for (let i = 1; i <= 3; i++) {
    stream.next()
    const next = projectStage(session, shadow, {}, last)
    assert.equal(knowledgeStats(next.knowledge).reparsed, 1)
    const input = atlasInput(stream, next, sections)
    const id = next.publicIds.get('p:r' + session.records.length + ':1')
    assert.equal(next.graph.activeId, id)
    assert.equal(currentQuote(input).number, session.records.length)
    assert.equal(directoryQuotes(input).total, session.records.length)
    const move = { sessionId: session.id }
    plan = planField(input.visible, plan, null, move, i * 4000)
    if (plan.pending) plan = planField(input.visible, plan, null, move, plan.nextAt)
    assert.equal(plan.targetId, id)
    assert.equal(sections.sectionIndex(next.graph, next, shadow.rows).byId.get(prior), oldPage)
    last = next
  }
  const replacement = '中间位置现已复核完毕'
  stream.revise(212, replacement)
  const edited = projectStage(session, shadow, {}, last)
  const changed = atlasInput(stream, edited, sections, prior)
  assert.equal(edited.publicIds.get('p:r213:1'), prior)
  assert.equal(changed.section.index, oldPage)
  assert.equal(currentQuote(changed)?.text, replacement)
  assert.equal(currentQuote(changed)?.revision, 2)
  assert.equal(directoryQuotes(changed, { query: original }).total, 0)
  assert.ok(!JSON.stringify(edited.graph).includes(original))
  stream.withdraw(212)
  assert.equal(currentQuote(changed), null)
  const hidden = projectStage(session, shadow, {}, edited)
  const fresh = atlasInput(stream, hidden, sections)
  assert.equal(directoryQuotes(fresh, { query: replacement }).total, 0)
  assert.equal(directoryQuotes(fresh).total, session.records.length - 1)
  assert.equal(items(hidden.graph).some(p => p.id === prior), false)
  assert.ok(!JSON.stringify(hidden.graph).includes(replacement))
  assert.equal(sections.sectionGraph(hidden.graph, old, oldPage), hidden.graph)
  assert.equal(currentQuote(fresh).number, session.records.length)
})

test('同一来源内重排后，旧分段的选中对象、出处和现场跟随都可找回', () => {
  const stream = graphStream(504)
  const { session, shadow } = stream
  const at = 206
  const points = ['外侧护栏已经上漆', '内侧扶手正在打磨', '底部支架需要复核']
  stream.revise(at, points.join('，'))
  const topic = session.outline[at]
  topic.points = points
  topic.pointSources = points.map(() => at)
  const first = projectStage(session, shadow)
  const addresses = new Map(items(first.graph).map(p => [p.text, p.id]))
  const id = addresses.get(points[1])
  const previous = atlasInput(stream, first, sections, id)
  assert.ok(previous.section.index < previous.section.latest)
  const layout = (part, prior) => stabilizeField(planField(part).graph, prior)
  const positions = part => new Map(layoutField(part).nodes.map(n => [n.id, [n.x, n.y]]))
  const oldPage = layout(previous.visible)
  const oldLive = layout(atlasInput(stream, first, sections).visible)
  topic.points = [points[2], points[0], points[1]]
  const next = projectStage(session, shadow, {}, first)
  for (const p of items(next.graph)) assert.equal(addresses.get(p.text), p.id)
  assert.equal(next.graph.activeId, first.graph.activeId)
  const index = sections.sectionIndex(next.graph, next, shadow.rows)
  assert.equal(index.byId.get(id), previous.section.index)
  const moved = new Set(points.map(p => addresses.get(p)))
  const before = positions(oldPage)
  const after = positions(layout(sections.sectionGraph(next.graph, index, previous.section.index), oldPage))
  assert.ok(before.size > moved.size)
  assert.deepEqual(new Set(after.keys()), new Set(before.keys()))
  for (const [key, xy] of before) if (!moved.has(key)) assert.deepEqual(after.get(key), xy)
  const live = sections.sectionGraph(next.graph, index, index.latest)
  let base = layout(live, oldLive)
  const initial = positions(oldLive)
  assert.ok(initial.size && [...initial.values()].every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)))
  assert.deepEqual(positions(base), initial)
  const all = new Set()
  for (const page of index.pages) {
    const pageGraph = sections.sectionGraph(next.graph, index, page.index)
    for (const p of items(pageGraph)) all.add(p.id)
    assert.equal(index.byAnchor.get(page.anchor), page.index)
  }
  assert.deepEqual(all, new Set(addresses.values()))
  for (let i = 0; i < 20; i++) {
    const point = i % 2 ? id : addresses.get(points[i % points.length])
    const input = atlasInput(stream, next, sections, point)
    const quote = currentQuote(input)
    assert.equal(quote.number, at + 1)
    assert.equal(addresses.get(quote.text), point)
    const visit = layout(input.visible, base)
    assert.ok(positions(visit).has(point))
    const back = sections.sectionGraph(next.graph, index, index.latest)
    assert.equal(back.activeId, live.activeId)
    base = layout(back, visit)
    assert.deepEqual(positions(base), initial)
  }
})
