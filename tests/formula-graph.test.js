import { test } from 'node:test'
import assert from 'node:assert/strict'
import { modelSource, legacyProjection } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'
import { contextPayload } from '../src/asrSession.js'
import { canvasData } from '../src/sessions.js'
import { spokenRevision } from '../src/engine/spokenEdits.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage, projectKnowledge, bindProposals } from '../src/engine/project.js'
import { planField } from '../src/engine/plan.js'
import { publicationRights, revoked } from '../src/engine/publication.js'
import { snapshotFor, unpackProposals, readSnapshot } from '../src/engine/storage.js'
import { fieldProposals } from '../server/fieldProposals.js'
import { explorationRehearsal } from '../src/topicRehearsal.js'

test('公式的独立算例只出现一次，撤回后不残留摘录或撤回指令', () => {
  for (const step of [5, 6]) {
    const live = { ...explorationRehearsal(step), id: 'presenter' }
    const shadow = createShadow(live.id)
    shadow.sync(live.records)
    const graph = projectStage(live, shadow).graph
    const all = JSON.stringify(graph)
    if (step === 5) assert.match(all, /250/)
    else assert.doesNotMatch(all, /250|100毫秒|权重|撤回这个公式/u)
    assert.ok(!graph.branches.some((b) => b.label.startsWith('片段')))
  }
})

const items = (g) => g.branches.flatMap((b) => b.groups.flatMap((group) => group.items))
const eq = (o) => items(o.graph).filter((p) => p.formula)
function site() {
  const live = {
    id: 's',
    title: '销售复盘',
    theme: 'ink',
    writer: 'deepseek',
    records: [],
    outline: [],
    sources: {},
  }
  const journal = createShadow(live.id)
  let previous
  const paint = (options = {}) => {
    journal.sync(live.records)
    const next = projectStage(live, journal, options, previous)
    previous = next
    return next
  }
  const say = (text, opts = {}) => {
    const begin = live.records.length * 4
    live.records.push({ text, recorded: true, begin, end: begin + 4, ...opts })
    return paint()
  }
  const rights = (o) => publicationRights(live, o, journal.rows, false)
  return { live, journal, say, paint, rights }
}
test('A point stays linked to original audio as two variable explanations promote it and trigger exact decimal calculation', () => {
  const { say, live, paint, rights } = site()
  say('这次我们讨论成本核算')
  live.outline = [{ label: '利润变化', topicId: 't1', points: ['用实际收入核算'] }]
  live.sources = { 利润变化: [0, 1] }
  const start = say('收入减成本等于利润')
  const first = eq(start)[0]
  assert.equal(first.cue, 4)
  assert.equal(first.formula.central, false)
  assert.equal(start.graph.branches.length, 1)
  assert.equal(say('收入等于12.35').graph.activeId, first.id)
  const next = say('成本是10.25。')
  const promoted = eq(next)[0]
  assert.equal(promoted.id, first.id)
  assert.equal(promoted.formula.central, true)
  assert.equal(promoted.formula.result, '2.1')
  assert.equal(promoted.formula.active, '成本')
  assert.equal(next.graph.branches.length, 2)
  assert.equal(next.graph.links.filter((e) => e.kind === 'input').length, 2)
  const pl = planField(next.graph)
  const active = items(pl.graph).find((n) => n.id === pl.companions[0])
  assert.equal(active.variable.name, '成本')
  assert.equal(active.visual, 'variable')
  assert.equal(active.cue, 12)
  const view = {
    settled: true,
    graphRevision: pl.graph.revision,
    focusId: first.id,
    visibleIds: items(pl.graph).map((n) => n.id),
  }
  assert.equal(planField(next.graph, pl, view).effects.art.candidates.length, 0)
  assert.equal(paint().graph, next.graph)
  const before = rights(next)
  const corrected = say('更正，成本是10.05')
  assert.equal(eq(corrected)[0].formula.result, '2.3')
  assert.ok(revoked(before, rights(corrected)))
  const locked = rights(corrected)
  const remainder = say('这条公式说错了。')
  assert.deepEqual(eq(remainder), [])
  assert.ok(revoked(locked, rights(remainder)))
  assert.ok(!items(remainder.graph).some((n) => n.variable))
})

test('Named topics and formulas already on the field are dependency endpoints, ambiguous headings are not merged', () => {
  const rows = [
    '流量是1000',
    '转化率为百分之五',
    '核心公式，订单数等于流量乘以转化率',
    '销售额等于订单数乘以客单价',
  ].map((text, i) => ({ sourceId: 'r' + i, revision: 1, text, order: i }))
  const topics = ['流量', '转化率'].map((label, i) => ({ id: 't' + i, label, points: [], refs: ['r' + i] }))
  const out = projectKnowledge({ rows, topics, base: { title: '运营' } })
  const [orders, sales] = eq(out)
  assert.equal(orders.formula.result, '50')
  assert.ok(out.graph.links.some((l) => l.from === out.publicIds.get('t0') && l.to === orders.id))
  assert.ok(out.graph.links.some((l) => l.from === orders.id && l.to === sales.id))
  assert.equal(sales.formula.result, null)
})
test('Ambiguous scope is review-only. Operator fragments can join across adjacent finals, never across a gap or speaker boundary', () => {
  const { say } = site()
  const held = say('指标等于a除以b加c')
  assert.equal(held.knowledge.pendingFormulas.length, 1)
  assert.equal(eq(held).length, 0)
  assert.doesNotMatch(JSON.stringify(held.graph), /指标|除法范围/)
  say('销售额等于', { speaker: '甲' })
  assert.equal(eq(say('销量乘以价格', { speaker: '乙' })).length, 0)
  say('销售额等于')
  say('这段仅留给讲者', { private: true })
  assert.equal(eq(say('销量乘以价格')).length, 0)
  say('销售额等于')
  const result = say('销量乘以价格')
  assert.equal(eq(result)[0].text, '销售额 = 销量 × 价格')
  assert.equal(eq(result)[0].cue, 24)
})
test('Strong emphasis, question then answer and a series generalization require literal evidence from successive finals', () => {
  const { say } = site()
  say('我们定义一个新概念，增长率。')
  const ratio = say('增长率就是增量除以基数。就是1÷100。')
  assert.ok(eq(ratio)[0].formula.central)
  assert.ok(items(ratio.graph).some((n) => n.text === '1 ÷ 100 = 0.01'))
  say('我们继续计算增长率。')
  const cases = say('一维是1除以R，二维是2除以R，三维呢？3除以R，N维呢，就是N除以R。')
  assert.equal(eq(cases).length, 2)
  assert.ok(cases.graph.links.some((e) => e.kind === 'progress'))
  const active = eq(cases)[1]
  assert.equal(active.text, '增长率 = N ÷ R')
  assert.equal(active.id, cases.graph.activeId)
  const answer = say('N代表什么？它就是技能的多样性。')
  assert.equal(eq(answer)[1].formula.active, 'N')
  assert.ok(items(answer.graph).some((p) => p.text === '技能的多样性'))
  assert.ok(!JSON.stringify(answer.graph).includes('sourceId'))
})
test('Model spans survive restore but cannot supply unchecked numbers, force an edge or publish a negation', () => {
  const { live, journal, say, paint } = site()
  const text = '关键公式，销售额等于销量乘以价格。'
  say(text)
  const context = { topicIndex: [], turns: [{ ref: 0, text }] }
  const hint = { op: 'formula', ref: 0, quote: '销售额等于销量乘以价格' }
  const raw = fieldProposals(
    [hint, { ...hint, op: 'input', from: 't1', to: 't2' }, { ...hint, quote: '销售额等于销量乘以300' }],
    context,
  )
  assert.equal(raw.length, 1)
  const proposals = bindProposals(raw, context, journal, journal.batch([0]))
  const snapshot = snapshotFor(live, journal, [], proposals)
  const restored = unpackProposals(readSnapshot(live, snapshot), journal.rows)
  assert.equal(restored[0].quote, hint.quote)
  assert.ok(paint({ proposals: restored }).knowledge.formulas[0].confirmedByWriter)
  live.records[0] = { ...live.records[0], text: '如果销售额等于销量乘以价格呢？' }
  assert.equal(eq(paint({ proposals: restored })).length, 0)
  assert.equal(eq(say('内部指标等于金额除以总量', { speakerReview: true })).length, 0)
  assert.equal(eq(say('融资额等于本金加收益', { partial: true })).length, 0)
  assert.equal(eq(say('N维就是N除以二')).length, 0)
})

function scalarSession() {
  const desk = site()
  Object.assign(desk.live, { speech: 'whisper', title: '净量为17.7' })
  const say = (text, extra) => desk.say(text, { speaker: '甲', ...extra })
  say('净量等于总量减损耗。')
  say('总量是24.35。')
  say('损耗是6.65。')
  return { ...desk, say }
}

function inspectScalar({ live, journal }, check) {
  const saved = canvasData(structuredClone({ ...live, engineV2: snapshotFor(live, journal) }))
  const reopened = createShadow(saved.id)
  reopened.sync(saved.records, [], { restoring: true, snapshot: readSnapshot(saved, saved.engineV2) })
  for (const [session, adapter] of [[live, journal], [saved, reopened]]) {
    const stage = projectStage(session, adapter, { editorProjection: legacyProjection })
    const outputs = [stage.fallback, stage.editor.fallback, modelSource(session),
      modelSource(session, adapter.rows), publicReport(session), contextPayload(session)]
    check(eq(stage).map(item => item.formula.result), outputs, stage)
  }
}

test('唯一变量的纯数值更正只在本机重算，重开、旧标题、备用提纲和模型上下文均不保留过期结果', () => {
  const desk = scalarSession()
  const before = desk.rights(desk.paint())
  const updated = desk.say('更正，损耗是6.15。')
  assert.ok(revoked(before, desk.rights(updated)))
  assert.ok(spokenRevision(desk.live, [3], desk.journal.rows).revisit)
  inspectScalar(desk, (values, outputs, stage) => {
    assert.deepEqual(values, ['18.2'])
    assert.ok(stage.blocked.has(2) && stage.blocked.has(3))
    assert.doesNotMatch(JSON.stringify(stage.graph), /17\.7|6\.65|更正，损耗/u)
    for (const output of outputs)
      assert.doesNotMatch(JSON.stringify(output), /17\.7|6\.65|6\.15|更正，损耗/u)
  })
  desk.say('更正，损耗是8.15。')
  inspectScalar(desk, (values, outputs) => {
    assert.deepEqual(values, ['16.2'])
    for (const output of outputs) assert.doesNotMatch(JSON.stringify(output), /6\.15|8\.15|17\.7/u)
  })
})

test('同名输入有多个公式、另一讲者、单位争议、待核改口或禁记时不能静默挑选一个更正', () => {
  for (const [prior, priorFlags, flags, text] of [
    ['余量等于总数减损耗。'], ['余量等于总数减损耗。', { speaker: '乙' }],
    ['损耗为8.35。', { speaker: '乙' }], ['损耗为8.35。', { speakerReview: '待核' }],
    ['我没有要更正。'], ['根据原文。'], ['另一处损耗为23元。'], ['改为2.15。'], [null, null, { speaker: '乙' }],
    [null, null, { private: true }], [null, null, { speakerReview: '待核' }],
    [null, null, {}, '请不要记录，更正，损耗是6.15。'], [null, null, {}, '更正，损耗是6.15吗？'],
  ]) {
    const desk = scalarSession()
    if (prior) desk.say(prior, priorFlags)
    desk.say(text || '更正，损耗是6.15。', flags)
    inspectScalar(desk, (values, outputs, stage) => {
      assert.ok(!values.includes('18.2'))
      assert.doesNotMatch(JSON.stringify(stage.graph), /6\.15/u)
      for (const output of outputs) assert.doesNotMatch(JSON.stringify(output), /6\.15/u)
    })
  }
})

test('公式输入被撤回、保密或修订后，当前和重开画面都不能恢复失效的新旧数值', () => {
  for (const cancel of ['撤回上一句。', '取消这次修改。', '刚才那句不要公开。', { withdrawn: true },
    { text: '更正，损耗是9.15。' }]) {
    const desk = scalarSession()
    const current = desk.say('更正，损耗是6.15。')
    const before = desk.rights(current)
    if (typeof cancel === 'string') desk.say(cancel)
    else desk.live.records[3] = { ...desk.live.records[3], ...cancel }
    assert.ok(revoked(before, desk.rights(desk.paint())))
    inspectScalar(desk, (values, outputs, stage) => {
      assert.ok(!values.some(Boolean))
      for (const output of [...outputs, stage.graph])
        assert.doesNotMatch(JSON.stringify(output), /17\.7|18\.2|6\.65|6\.15|9\.15/u)
    })
  }
})

test('被旧标题或无关出处重复引用的数值也不能流出，其他有据的数值仍能保留', () => {
  const desk = scalarSession()
  desk.live.outline = [
    { label: '净量为17.70', points: ['净量17.70'], topicId: 't1', pointSources: [0] },
    { label: '称重', points: ['损耗6.15', '净量18.20', '总量是24.35'], topicId: 't2', pointSources: [0, 0, 1] },
  ]
  desk.live.sources = { '净量为17.70': [0], 称重: [0, 1] }
  desk.say('更正，损耗是6.15。')
  for (const withdrawn of [false, true]) {
    if (withdrawn) desk.say('撤回上一句。')
    inspectScalar(desk, (values, outputs) => {
      assert.equal(values.includes('18.2'), !withdrawn)
      for (const output of outputs)
        assert.doesNotMatch(JSON.stringify(output), /17\.7|6\.65|6\.15|18\.2/u)
      assert.match(JSON.stringify(outputs[2]), /24\.35/u)
    })
  }
})
