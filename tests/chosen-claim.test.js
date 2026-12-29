import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { spokenRevision, resolveSpokenChoice } from '../src/engine/spokenEdits.js'
import { pointEvidence } from '../src/engine/evidence.js'
import { snapshotFor, readSnapshot } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { stageView } from '../src/editorial.js'
import { mergeTopics } from '../src/topicFlow.js'
import { legacyProjection, modelSource, presenterSourceNotes, publicImageTerm } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'
import { contextPayload } from '../src/asrSession.js'

const row = text => ({ text, speaker: '甲', recorded: true })
function scene() {
  const live = {
    id: 'local-choice', title: '本周进展', speech: 'aliyun', writer: 'deepseek',
    records: ['明江库存16箱。', '松岸库存16箱。', '明江改为24箱，松岸不变。'].map(row),
    outline: ['明江', '松岸'].map((label, i) => ({
      topicId: 't' + (i + 1), label, points: [label + '库存16箱'], pointSources: [i],
    })),
    sources: { 明江: [0], 松岸: [1] },
  }
  const j = createShadow(live.id)
  j.sync(live.records)
  Object.assign(live, spokenRevision(live, [2], j.rows))
  live.records.push(row('明江采购35箱。'))
  j.sync(live.records)
  Object.assign(live, mergeTopics(live, [{ label: '采购', points: ['明江采购35箱'], pointSources: [3] }], [3]))
  return { live, j }
}
function ask({ live, j }, text = '明江改为28箱。') {
  const ref = live.records.push(row(text)) - 1
  j.sync(live.records)
  const change = spokenRevision(live, [ref], j.rows)
  return {
    ref, change,
    choose: index => resolveSpokenChoice(live, ref, j.rows, change?.choices?.[index]?.token),
  }
}
function read({ live, j }) {
  const p = projectStage(stageView(live), j, { editorProjection: legacyProjection })
  const notes = presenterSourceNotes(live.records, p.editor.pendingClaims, null)
  const exits = [p.editor.fallback, modelSource(live), publicReport(live), contextPayload(live)]
  return { p, exits, note: notes?.get(live.records.at(-1)), graph: JSON.stringify(p.graph) }
}
function reopen({ live, j }) {
  const copy = canvasData(structuredClone({ ...live, engineV2: snapshotFor(live, j) }))
  const restored = createShadow(copy.id)
  const snapshot = readSnapshot(copy, copy.engineV2)
  assert.ok(snapshot)
  restored.sync(copy.records, [], { restoring: true, snapshot })
  return { live: copy, j: restored }
}

test('只说主体，未确定要更正的项目时保留已核内容，不把命令当成新事实', () => {
  const s = scene(), q = ask(s)
  assert.equal(q.change.choices.length, 2)
  assert.equal(q.change.outline, undefined)
  for (const current of [s, reopen(s)]) {
    const { graph, exits, note } = read(current)
    for (const value of ['明江库存24箱', '松岸库存16箱', '明江采购35箱']) assert.ok(graph.includes(value))
    assert.ok(note.reviewOnly && !note.localChoice)
    assert.equal(current.live.records.at(-1).text, '明江改为28箱。')
    for (const exit of [graph, ...exits]) assert.doesNotMatch(JSON.stringify(exit), /28箱/u)
  }
})

test('讲者亲选仅本场生效，不得成为模型、题名或搜图许可，重开后原件可核', () => {
  for (const [i, chosen, other] of [[0, '明江库存28箱', '明江采购35箱'], [1, '明江采购28箱', '明江库存24箱']]) {
    const s = scene(), q = ask(s)
    const live = { ...s.live, ...q.choose(i), title: chosen, subtitle: '小结' + chosen }
    const current = { live, j: s.j }, saved = reopen(current)
    for (const sample of [current, saved]) {
      const { p, graph, exits, note } = read(sample)
      assert.equal(graph.includes(chosen), sample === current)
      assert.equal(note.localChoice, sample === current)
      assert.ok(note.reviewOnly && !note.reason.includes('28'))
      assert.ok(!publicImageTerm(p.editor, chosen))
      for (const exit of [graph, ...exits]) {
        const text = JSON.stringify(exit)
        assert.ok(text.includes(other) && text.includes('松岸库存16箱'))
      }
      for (const out of exits) assert.doesNotMatch(JSON.stringify(out), /28箱|editSession|choiceRow/u)
      assert.equal(sample.live.records[4].text, '明江改为28箱。')
      assert.equal(sample.live.spokenEdits.at(-1).after, chosen)
    }
    const links = pointEvidence(read(current).p, s.j.rows).find(p => p.label === chosen)?.links
    assert.ok(links.some(r => r.role === '人工确认' && r.index === q.ref))
    assert.ok(!modelSource(s.live).available(q.ref))
    assert.doesNotMatch(read(s).graph, /28箱/u)
  }
})

test('两句在同一定稿时不借上一行身份，独立的提示句被替换时必须重新选', () => {
  const s = scene(), q = ask(s, '更正一下。明江28箱。')
  const change = q.choose(1)
  assert.equal(change.spokenEdits.at(-1).leadRef, undefined)
  assert.match(read({ ...s, live: { ...s.live, ...change } }).graph, /明江采购28箱/u)
  const split = scene()
  const { ref } = ask(split, '我说错了。')
  const next = ask(split, '明江28箱。')
  assert.equal(next.choose(1).spokenEdits.at(-1).leadRef, ref)
  split.live.records[ref] = row('更正一下。')
  split.j.sync(split.live.records)
  assert.equal(next.choose(1), undefined)
})

test('换场、复制记录、改名、改号、改来源或撤销权限都不能复用一次本机选择', () => {
  for (const alter of [
    l => { l.id = 'another-session' },
    l => { l.spokenEdits = structuredClone(l.spokenEdits) },
    l => { l.spokenEdits.at(-1).subject = '别处' },
    l => { l.records[4].private = true },
    l => { l.records[3].withdrawn = true },
    l => { l.records[4].speakerReview = '待核' },
    l => { l.outline[2].topicId = 't9' },
    l => { l.outline.push({ ...l.outline[2] }) },
    l => { l.sources.明江采购 = [4] },
  ]) {
    const s = scene()
    Object.assign(s.live, ask(s).choose(1))
    alter(s.live)
    const { graph, exits } = read(s)
    for (const out of [graph, ...exits]) assert.doesNotMatch(JSON.stringify(out), /28箱/u)
  }
})

test('已确认的其他主题可以继续更正，不带走手选数字', () => {
  const s = scene()
  Object.assign(s.live, ask(s).choose(1))
  Object.assign(s.live, ask(s, '松岸库存改为33箱。').change)
  for (const sample of [s, reopen(s)]) {
    const { graph, exits } = read(sample)
    assert.match(graph, /松岸库存33箱/u)
    for (const out of exits) {
      const text = JSON.stringify(out)
      assert.ok(text.includes('明江库存24箱') && text.includes('松岸库存33箱'))
      assert.ok(!text.includes('28箱'))
    }
  }
})

test('自称口误也不把引述、否认和条件句当成现场指令', () => {
  for (const sentence of [
    '同事说错了，明江改为28箱。', '有人说：“我说错了，明江改为28箱。”',
    '我说错了，听说明江改为28箱。', '我说错了，不是明江改为28箱。',
    '我说错了，明江改为28箱吗？', '我说错了，如果明江改为28箱。',
  ]) {
    const { change } = ask(scene(), sentence)
    assert.ok(!change?.outline && !change?.choices)
  }
})

function namedRepair() {
  const records = ['衡川库存23台。', '衡川销量17台。', '衡川库存更正为41台。'].map(row)
  const live = {
    id: 'same-topic', title: '实录', speech: 'aliyun', writer: 'deepseek', records,
    outline: [{ topicId: 't1', label: '衡川', points: ['衡川库存23台'], pointSources: [0] }],
    sources: { 衡川: [0] },
  }
  const j = createShadow(live.id)
  j.sync(records)
  Object.assign(live, spokenRevision(live, [2], j.rows))
  return { live, j }
}

test('明确更正的来源被原位替换后，即使旧快照仍在也不得继续展示旧数字', () => {
  for (const change of [{ text: '听说衡川库存更正为41台。' }, { speaker: '乙' }]) {
    const s = namedRepair()
    assert.match(read(s).graph, /衡川库存41台/u)
    Object.assign(s.live.records[2], change)
    s.j.sync(s.live.records)
    assert.doesNotMatch(read(s).graph, /衡川库存(?:41|23)台/u)
  }
})

test('同一题名的多项事实独立核实，指错来源只撤下错项，不丢失另一条原话', () => {
  const s = namedRepair(), b = s.live.outline[0]
  s.live.sources.衡川.push(1)
  b.points.push('衡川销量17台')
  b.pointSources.push(1)
  assert.match(read(s).graph, /衡川库存41台/u)
  b.pointSources[0] = 1
  const stale = read(s).graph
  assert.doesNotMatch(stale, /衡川库存(?:41|23)台/u)
  assert.match(stale, /衡川销量17台/u)
  s.live.records.push(row('衡川库存41台。'))
  s.j.sync(s.live.records)
  s.live.sources.衡川.push(3)
  b.pointSources[0] = 3
  assert.match(read(s).graph, /衡川库存41台/u)
})
