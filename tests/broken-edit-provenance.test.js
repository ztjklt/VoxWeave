import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { spokenRevision } from '../src/engine/spokenEdits.js'
import { projectStage } from '../src/engine/project.js'
import { snapshotFor, readSnapshot } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { stageView } from '../src/editorial.js'
import { legacyProjection, modelSource } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'
import { publicMap } from '../src/publicMap.js'
import { liveMarkdown } from '../src/live.js'

const utterance = text => ({ recorded: true, speaker: '讲者甲', text: text + '。' })
function make(hold) {
  const state = {
    id: 'saved-studio', title: '演示', speech: 'aliyun', writer: 'deepseek',
    records: ['春光采购27套', '初晴采购27套', '春光改为38套' + (hold ? '，初晴不变' : '')].map(utterance),
    outline: [
      { topicId: 't1', label: '春光', points: ['春光采购27套'], pointSources: [0] },
      { topicId: 't2', label: '初晴', points: ['初晴采购27套'], pointSources: [1] },
    ],
    sources: { 春光: [0], 初晴: [1] },
  }
  const journal = createShadow(state.id)
  journal.sync(state.records)
  Object.assign(state, spokenRevision(state, [2], journal.rows))
  state.records.push(utterance('验收材料已更新'))
  journal.sync(state.records)
  return canvasData(structuredClone({ ...state, engineV2: snapshotFor(state, journal) }))
}
function inspect(live, authorized = false) {
  const journal = createShadow(live.id)
  const snapshot = readSnapshot(live, live.engineV2)
  journal.sync(live.records, [], { restoring: !!snapshot, snapshot })
  const before = structuredClone(live)
  const projection = legacyProjection(live, journal.rows)
  const graph = projectStage(stageView(live), journal, { editorProjection: legacyProjection }).graph
  const report = publicReport(live), source = modelSource(live)
  for (const exit of [publicMap(projection.fallback, false), graph, report, source, liveMarkdown(live)]) {
    const text = JSON.stringify(exit)
    assert.doesNotMatch(text, /春光采购27套|editSession|saved-studio/u)
    assert.equal(text.includes('春光采购38套'), authorized)
  }
  assert.match(JSON.stringify(graph), /初晴采购27套/u)
  assert.ok(report.indices.includes(1) && source.available(1))
  assert.deepEqual(live, before)
}

test('不能用相同点号替代不存在的主题、位次或来源，也不应误删独立证据', () => {
  for (const hold of [true, false]) for (const alter of [
    {}, { before: '无关的旧项' }, { priorRef: 900 }, { topicId: 't1', slot: 1 },
  ]) {
    const live = make(hold)
    live.spokenEdits.push({
      kind: 'value', topicId: 't9', slot: 0, version: 2, at: 3, priorRef: 1,
      editSession: live.id, pointId: 't1/0', ...alter,
    })
    inspect(live)
  }
})
test('残缺的更正记录不能让原值和改口同时进入纪要或提纲', () => {
  for (const hold of [true, false]) for (const key of [
    'before', 'after', 'version', 'kind', 'pointId', 'sourceId', 'priorRef',
  ]) {
    const live = make(hold)
    delete live.spokenEdits[0][key]
    inspect(live)
  }
})
test('同场客观可验的新量应可正常显示，新旧档均保留原始记录', () => {
  for (const hold of [true, false]) {
    const live = make(hold)
    inspect(live, true)
    assert.equal(live.records[0].text, '春光采购27套。')
    const old = structuredClone(live)
    delete old.spokenEdits[0].editSession
    const journal = createShadow(old.id)
    journal.sync(old.records, [], { restoring: true, snapshot: readSnapshot(old, old.engineV2) })
    const graph = projectStage(stageView(old), journal).graph
    assert.match(JSON.stringify(graph), /春光采购38套/u)
    assert.equal(old.records[0].text, '春光采购27套。')
    assert.doesNotMatch(JSON.stringify(publicReport(old)), /春光采购(?:27|38)套/u)
  }
})
test('时间、单位、原话来源和语气不符不应擅自判为旧值', () => {
  for (const change of [
    s => { s.records[0].text = '去年春光采购27套。' },
    s => { s.records[0].text = '春光采购27件。' },
    s => { s.records[0].speaker = '讲者乙' },
    s => { s.records[0].text = '春光销售27套。' },
    s => { s.records[2].text = '春光改为38套吗？' },
    s => { s.records[2].text = '如果春光改为38套。' },
    s => { s.records[2].text = '不是春光改为38套。' },
    s => { s.records[2].text = '转述时有人说春光改为38套。' },
    s => { s.corrected = true },
  ]) {
    const live = make(false)
    delete live.spokenEdits
    change(live)
    const report = publicReport(live)
    assert.ok(report.indices.includes(0), change.toString())
    assert.equal(live.records[0].text, report.rows[0].text)
  }
})
