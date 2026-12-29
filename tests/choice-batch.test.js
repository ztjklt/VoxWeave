import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { spokenRevision, resolveSpokenChoice } from '../src/engine/spokenEdits.js'
import { projectStage } from '../src/engine/project.js'
import { snapshotFor } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { stageView } from '../src/editorial.js'
import { legacyProjection, modelSource } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'
import { contextPayload } from '../src/asrSession.js'

function fresh(s, rows = s.records, id = s.id, opts) {
  const j = createShadow(id)
  j.sync(rows, [], opts)
  return j
}
function prepare(speaker = '') {
  const s = {
    id: 'same-story', title: '复核', speech: 'aliyun', writer: 'deepseek',
    records: ['东湄库存45箱。', '调整为51箱。'].map(text => ({ text, speaker, recorded: true })),
    outline: [{ topicId: 't1', label: '东湄', points: ['东湄库存45箱'], pointSources: [0] }],
    sources: { 东湄: [0] },
  }
  const j = fresh(s)
  const token = spokenRevision(s, [1], j.rows).choices[0].token
  assert.ok(!resolveSpokenChoice(s, 1, fresh(s).rows, token))
  const current = { ...s, ...resolveSpokenChoice(s, 1, j.rows, token) }
  assert.ok(current.spokenEdits[0].manual)
  return { s: current, j }
}
function check(s, j, expected, key) {
  const stage = projectStage(stageView(s), j, { editorProjection: legacyProjection })
  const view = JSON.stringify(stage.graph)
  assert.equal(view.includes('东湄库存51箱'), expected, key)
  assert.doesNotMatch(view, /45箱/u)
  for (const out of [stage.editor.fallback, modelSource(s), publicReport(s), contextPayload(s)]) {
    assert.doesNotMatch(JSON.stringify(out), /51箱/u, key)
  }
}
test('同一批原始对象直接重建当前画布，已亲选的结果仍可见，其他出口无权复用', () => {
  for (const speaker of ['', '讲者甲']) {
    const { s, j } = prepare(speaker)
    check(s, j, true, '同一原转写')
    check(s, fresh(s), true, '当前同一批原件')
  }
})
test('复制队列、复制原文、换场次、重载副本和旧快照不能冒充当前整批原件', () => {
  const { s, j } = prepare('讲者乙')
  const snapshot = snapshotFor(s, j)
  const next = fresh(s)
  const trials = [
    [s, { ...j, rows: [...j.rows] }], [s, { ...j, rows: structuredClone(j.rows) }],
    [s, { ...next, rows: [...next.rows] }], [s, fresh(s, s.records.slice())],
    [{ ...s, records: s.records.slice() }, fresh(s, s.records.slice())],
    [s, fresh(s, structuredClone(s.records))], [s, fresh(s, s.records, 'other-room')],
    [s, fresh(s, s.records, s.id, { restoring: true, snapshot })],
    [{ ...s, engineV2: snapshot }, fresh(s)], [{ ...s, id: 'other-room' }, fresh(s)],
    [structuredClone(s), fresh(s)], [{ ...s, spokenEdits: structuredClone(s.spokenEdits) }, fresh(s)],
  ]
  trials.forEach(([live, shadow], i) => check(live, shadow, false, String(i)))
})
test('同场原位校对、撤回、换人、替换数组中的记录再还原，旧确认均失效', () => {
  for (const ref of [0, 1]) for (const mode of ['text', 'speaker', 'record', 'private', 'review']) {
    const { s, j } = prepare('讲者丙')
    const old = s.records[ref]
    const value = old[mode]
    if (mode === 'record') s.records[ref] = { ...old }
    else old[mode] = mode === 'text' ? '更换了这一句。' : mode === 'speaker' ? '讲者丁' : true
    j.sync(s.records)
    check(s, j, false, mode + '变更')
    if (mode === 'record') s.records[ref] = old
    else if (value === undefined) delete old[mode]
    else old[mode] = value
    j.sync(s.records)
    check(s, j, false, mode + '原处还原')
    check(s, fresh(s), false, mode + '重新建队')
  }
})

test('失去来源位置的手选指令不成为普通转写，存档重开和反转还原均受限', () => {
  const { s, j } = prepare('甲')
  s.records.reverse()
  j.sync(s.records)
  check(s, j, false, '换序')
  const saved = canvasData(structuredClone({ ...s, engineV2: snapshotFor(s, j) }))
  check(saved, fresh(saved), false, '重开')
  s.records.reverse()
  j.sync(s.records)
  check(s, j, false, '还原顺序')
})

test('正常追加保留选择，追加同时更改原句则须重新确认', () => {
  for (const changed of [false, true]) {
    const { s, j } = prepare('甲')
    const initial = s.records[0].text
    if (changed) s.records[0].text = '原有数量还没确定。'
    s.records.push({ text: '接着说场景设计。', recorded: true, speaker: '甲' })
    j.sync(s.records)
    check(s, j, !changed, '追加一条')
    s.records[0].text = initial
    j.sync(s.records)
    check(s, j, !changed, '追加后恢复原文')
  }
})
