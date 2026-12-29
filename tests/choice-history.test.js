import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { spokenRevision, resolveSpokenChoice } from '../src/engine/spokenEdits.js'
import { snapshotFor, readSnapshot } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { stageView } from '../src/editorial.js'
import { mergeTopics } from '../src/topicFlow.js'
import { legacyProjection, modelSource, presenterSourceNotes } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'
import { contextPayload } from '../src/asrSession.js'

const row = text => ({ text, speaker: '甲', recorded: true })
function scene(arrived = false) {
  const live = {
    id: 'local-choice', title: '本周进展', speech: 'aliyun', writer: 'deepseek',
    records: ['明江库存16箱。', '松岸库存16箱。', '明江改为24箱，松岸不变。'].map(row),
    outline: ['明江', '松岸'].map((label, i) => ({
      topicId: 't' + (i + 1), label, points: [label + '库存16箱'], pointSources: [i],
    })),
    sources: { 明江: [0], 松岸: [1] },
  }
  const extra = row('明江采购35箱。')
  if (arrived) live.records.push(extra)
  const j = createShadow(live.id)
  j.sync(live.records)
  Object.assign(live, spokenRevision(live, [2], j.rows))
  if (!arrived) live.records.push(extra)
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

test('撤掉另一个候选并不等于讲者选中了剩余项，重算后才能重新选择', () => {
  const s = scene(), first = ask(s)
  s.live.records[3] = { ...s.live.records[3], withdrawn: true }
  s.j.sync(s.live.records)
  assert.ok(!first.choose(0)?.outline)
  const next = spokenRevision(s.live, [first.ref], s.j.rows)
  assert.equal(next.choices.length, 1)
  assert.ok(!next.outline && !modelSource(s.live).available(first.ref))
  const chosen = resolveSpokenChoice(s.live, first.ref, s.j.rows, next.choices[0].token)
  assert.ok(chosen.outline)
})


function prepared(arrived) {
  const s = scene(arrived)
  assert.equal(s.live.outline[2]?.label, '明江采购')
  s.live.records[3] = { ...s.live.records[3], withdrawn: true }
  s.j.sync(s.live.records)
  return s
}

test('亲选仍只在当前画布生效，撤销与旧副本都不能沿用上次点击', () => {
  const s = prepared(false), q = ask(s)
  assert.equal(q.change.choices?.length, 1)
  assert.ok(!q.change.outline)
  const current = { live: { ...s.live, ...q.choose(0) }, j: s.j }
  const saved = reopen(current)
  for (const shown of [current, s, saved]) {
    const { graph, exits } = read(shown)
    assert.equal(graph.includes('明江库存28箱'), shown === current)
    assert.ok(!graph.includes('35箱'))
    for (const out of exits) assert.doesNotMatch(JSON.stringify(out), /28箱|35箱/u)
  }
  assert.ok(!resolveSpokenChoice(current.live, q.ref, current.j.rows, q.change.choices[0].token))
  assert.ok(!resolveSpokenChoice(saved.live, q.ref, saved.j.rows, q.change.choices[0].token))
})

test('先有第二条再处理改口、旧档重开及相关对象变化均不能借用同场证明', () => {
  const failures = [
    prepared(true),
    reopen(prepared(false)),
  ]
  for (const mutate of [
    ({ live }) => { live.id = 'new-room' },
    ({ live }) => { live.spokenEdits = structuredClone(live.spokenEdits) },
    ({ live }) => { live.records[0] = { ...live.records[0] } },
    ({ live }) => { live.records[2] = { ...live.records[2] } },
    ({ live }) => { live.records[1].withdrawn = true },
    ({ j }) => { j.rows[0] = { ...j.rows[0] } },
    ({ j }) => { j.rows[2] = { ...j.rows[2] } },
    ({ live }) => { live.sources.明江采购 = [1, 3] },
    ({ live }) => { live.outline[2].topicId = live.outline[0].topicId },
  ]) {
    const s = prepared(false)
    mutate(s)
    failures.push(s)
  }
  failures.forEach((s, i) => {
    const q = ask(s)
    assert.ok(!q.change?.outline && !q.change?.choices?.length, String(i))
    assert.doesNotMatch(read(s).graph, /28箱|35箱/u)
  })
})
