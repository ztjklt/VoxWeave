import assert from 'node:assert/strict'
import test from 'node:test'
import { checkedOutline } from '../src/engine/claimChecks.js'
import { projectKnowledge, projectStage } from '../src/engine/project.js'
import { evaluateProof } from '../src/engine/relationProofs.js'
import { createShadow } from '../src/engine/adapters.js'
import { closingSummary } from '../src/engine/closingSummary.js'
import { judgeTurn } from '../src/engine/liveTurns.js'
import { stageView } from '../src/editorial.js'
import { analysisInput } from '../src/meetingGraph.js'
import { writerContext } from '../src/topicFlow.js'

const row = (text, order = 0) => ({
  text, order, sourceId: 'r' + order, speaker: '甲', revision: 1, recorded: true,
})
function accept(text, point, label = '现场观察', quote = text) {
  const records = [row(text)]
  const outline = [{ label, points: [point], pointSources: [0] }]
  const start = text.indexOf(quote)
  const audit = { accepted: [{ ref: 0, start, end: start + quote.length }] }
  return checkedOutline({ records, outline: [] }, [0], { outline, audit }, records, outline)
}
function view(text, labels, previous, revision = 1) {
  const points = labels.map((text, i) => ({ id: 'p' + i, text, refs: ['r0'] }))
  const topics = [{ id: 't', label: '现场观察', points, refs: ['r0'] }]
  return projectKnowledge({ rows: [{ ...row(text), revision }], topics, base: { title: '交流' } }, previous)
}
function proof(text, from, to, kind = 'cause', quote = text) {
  const index = new Map([from, to, text].map((value, pos) => ['s-' + pos, {
    row: row(value, pos), p: { id: 'p' + pos, text: value }, label: '', hub: { id: 'h' + pos }, pos,
  }]))
  const spans = [['s-2', text.indexOf(quote), quote.length]]
  return evaluateProof([kind, 's-0', 's-1', 's-2', 'explicit', spans], index, [], [])
}
const first = '调整班次', effect = '排队时间缩短', cause = '客流减少'
const invented = first + '导致' + effect

test('先后不能变成正文或题名里的因果，另一句的谓词也不能借用', () => {
  const raw = first + '以后，' + effect
  for (const source of [raw + '。', raw + '。客流减少导致车辆空驶。']) {
    assert.deepEqual(accept(source, invented), [])
    const [item] = accept(source, raw, invented)
    assert.match(item.label, /^片段 \d+$/u)
    assert.deepEqual(item.points, [raw])
    assert.deepEqual(item.pointSources, [0])
  }
  const steps = '先调整班次，然后排队时间缩短。'
  assert.deepEqual(view(steps, [effect, first]).knowledge.edges.map(e => [e.kind, e.from, e.to]),
    [['progress', 'p1', 'p0']])
  assert.equal(proof(steps, first, effect, 'sequence').status, 'cross')
  assert.notEqual(proof(steps, first, effect).status, 'cross')
})

test('时间线后接独立解释时，原因只解释紧邻的结果，不能错指第一件事', () => {
  const text = '先调整班次，然后排队时间缩短，原因是客流减少。'
  assert.notEqual(proof(text, cause, first).status, 'cross')
  assert.equal(proof(text, cause, effect).status, 'cross')
  assert.equal(proof(text, effect, cause).reason, 'reversed-direction')
  assert.deepEqual(view(text, [cause, first]).graph.links, [])
  const active = '先调整班次，后来客流减少导致排队时间缩短。'
  assert.notEqual(proof(active, first, effect).status, 'cross')
  assert.equal(proof(active, cause, effect).status, 'cross')
  assert.deepEqual(accept(active, invented), [])
  for (const sentence of ['排队时间缩短是由客流减少造成的。', '因为客流减少，所以排队时间缩短。']) {
    assert.equal(accept(sentence, cause + '导致' + effect).length, 1)
    assert.deepEqual(accept(sentence, effect + '引起' + cause), [])
  }
})

test('否定的谓词、说话方和长引语不能被近似改写或截短的证据抹掉', () => {
  for (const line of [
    '调整班次未导致排队时间缩短', '调整班次没引起排队时间缩短',
    '我可没说' + invented, '这不代表' + invented, '老王说，' + invented, '同事跟我说，' + invented,
  ]) {
    const text = line + '。'
    assert.deepEqual(accept(text, line)[0]?.points, [line], text)
    assert.deepEqual(accept(text, invented), [], text)
    assert.deepEqual(view(text, [first, effect]).graph.links, [], text)
    assert.equal(proof(text, first, effect).status, 'rejected', text)
    if (text.includes(invented)) {
      assert.deepEqual(accept(text, invented, '观察', invented), [], text)
      assert.equal(proof(text, first, effect, 'cause', invented).status, 'rejected', text)
    }
  }
  assert.deepEqual(accept('老王说，' + invented + '。', '老张说，' + invented), [])
  for (const text of ['老王说。嗯。' + invented + '。', '“先谈谈近况。' + invented + '。”']) {
    assert.equal(proof(text, first, effect, 'cause', invented).status, 'rejected')
    assert.deepEqual(accept(text, invented, '观察', invented), [])
  }
  assert.equal(proof('“先谈谈近况。”我认为，' + invented + '。', first, effect, 'cause', invented).status, 'cross')
})

test('同一出处的主张与例证分开标记，倒装、转述、修订和回放按同一证据判定', () => {
  const claim = '改造能节能', example = '商场把灯换了'
  const text = '主张是，改造能节能，比如商场把灯换了。'
  const original = view(text, [example, claim])
  const triples = frame => frame.knowledge.edges.map(e => [e.kind, e.from, e.to])
  assert.deepEqual(triples(original), [['example', 'p0', 'p1']])
  assert.deepEqual(original.knowledge.nodes.filter(n => n.owner).map(n => n.role), ['example', 'claim'])
  assert.equal(original.knowledge.edges[0].refs[0].sourceId, 'r0')
  const reversed = example + '是' + claim + '的例子。'
  assert.equal(proof(reversed, example, claim, 'example').status, 'cross')
  assert.equal(proof(reversed, claim, example, 'example').reason, 'reversed-case')
  const report = '老王说，改造能节能，比如商场把灯换了。'
  const updated = view(report, [example, claim], original, 2)
  assert.deepEqual(updated.graph.links, [])
  assert.equal(proof(report, example, claim, 'example').status, 'rejected')
  const cited = view(report, [report.slice(0, -1)]).knowledge.nodes.find(n => n.owner)
  assert.equal(cited.role, 'reported')
  assert.equal(cited.refs[0].sourceId, 'r0')
  assert.deepEqual(triples(view(text, [example, claim], updated, 3)), triples(original))
})

test('自动旧稿不凭先后补出因果，原始定稿可核对，另一条有依据的主张保留', () => {
  const words = '调整班次以后，排队时间缩短。'
  const other = '场馆增加夜间班车'
  const live = {
    id: 'causal-check', title: '现场交流', speech: 'whisper', writer: 'deepseek', theme: 'ink',
    records: [row(words), row(other + '。', 1)], sources: { 观察: [0], 出行: [1] },
    outline: [{ topicId: 't1', label: '观察', points: [invented], pointSources: [0] },
      { topicId: 't2', label: '出行', points: [other], pointSources: [1] }],
  }
  const before = structuredClone(live)
  const shadow = createShadow(live.id)
  shadow.sync(live.records)
  const projection = projectStage(stageView(live), shadow)
  assert.ok(!JSON.stringify(projection.graph).includes(invented))
  assert.ok(JSON.stringify(projection.graph).includes(other))
  assert.deepEqual(live, before)
})

test('固定提炼回应进入实际画布后，例证仍能找回，转述与反驳各有归属', () => {
  const statement = '增开窗口导致等候时间减少'
  const report = '老周说，' + statement, reply = '我不同意，值班记录还没核实'
  for (const [text, points, roles, links, sections] of [
    ['增开窗口以后，等候时间减少。大雨导致道路积水。', [statement], [], [], []],
    ['我可没说' + statement + '。', [statement], [], [], []],
    ['举个例子，' + statement + '。', [statement], ['example'], [], ['example']],
    [report + '。', [report], ['reported'], [], []],
    [report + '，但是' + reply + '。', [report, reply], ['reported', 'claim'], ['rebut'], ['debate']],
  ]) {
    const live = {
      id: 'turn', title: '交流', theme: 'ink', speech: 'aliyun', writer: 'deepseek',
      records: [{ text, speaker: '甲', recorded: true }], outline: [], sources: {},
    }
    const shadow = createShadow(live.id)
    shadow.sync(live.records)
    const audit = { accepted: points.map(() => ({ ref: 0, start: 0, end: text.length })) }
    const turn = judgeTurn({
      live, shadow, refs: [0], ticket: shadow.batch([0]), context: analysisInput(live, [0]),
      previous: writerContext([], text), result: { outline: [{ label: '现场观察', points }], audit },
    })
    assert.ok(!turn.stale)
    Object.assign(live, turn.change)
    const frame = projectStage(stageView(live), shadow)
    const items = frame.graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
    assert.deepEqual(items.map(p => p.text), roles.length ? points : [], text)
    assert.deepEqual(items.map(p => p.role), roles, text)
    assert.deepEqual(frame.graph.links.map(e => e.kind), links, text)
    const summary = closingSummary(frame, shadow.rows)
    assert.deepEqual(summary.map(p => p.section), sections, text)
    for (const item of summary) assert.deepEqual(item.links, [{ index: 0, role: '原话' }])
    live.records[0].withdrawn = true
    shadow.sync(live.records)
    const withdrawn = projectStage(stageView(live), shadow, {}, frame)
    assert.deepEqual(withdrawn.graph.links, [])
    assert.deepEqual(closingSummary(withdrawn, shadow.rows), [])
  }
})
