import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { spokenRevision } from '../src/engine/spokenEdits.js'
import { snapshotFor, readSnapshot } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { legacyProjection, modelSource } from '../src/legacyPublication.js'
import { publicMap } from '../src/publicMap.js'
import { publicReport } from '../src/publicReport.js'

const row = text => ({ text, speaker: '讲者乙', recorded: true })
function reopen() {
  const source = {
    id: 'archived-example', writer: 'deepseek', speech: 'aliyun', title: '里程记录',
    outline: [
      { topicId: 't1', label: '南山', points: ['南山里程3.6公里'], pointSources: [0] },
      { topicId: 't2', label: '西湾', points: ['西湾里程3.6公里'], pointSources: [1] },
    ],
    records: [row('南山里程3.6公里。'), row('西湾里程3.6公里。'), row('南山改为4.8公里，西湾不变。')],
    sources: { 南山: [0], 西湾: [1] },
  }
  const old = createShadow(source.id)
  old.sync(source.records)
  Object.assign(source, spokenRevision(source, [2], old.rows))
  const raw = { ...source, engineV2: snapshotFor(source, old) }
  const live = canvasData(JSON.parse(JSON.stringify(raw)))
  const journal = createShadow(live.id)
  const snapshot = readSnapshot(live, live.engineV2)
  assert.ok(snapshot)
  journal.sync(live.records, [], { restoring: true, snapshot })
  return { live, journal }
}

function check({ live, journal }, current) {
  const before = structuredClone(live)
  const desk = legacyProjection(live, journal.rows)
  const outputs = [publicMap(desk.fallback, false), modelSource(live), publicReport(live)]
  assert.ok(!JSON.stringify(desk.fallback.spokenEdits).includes('editSession'))
  for (const out of outputs) {
    assert.doesNotMatch(JSON.stringify(out), /archived-example|editSession|南山里程3\.6公里/u)
    const text = JSON.stringify(out.outline)
    if (current) assert.ok(text.includes('南山里程' + current + '公里'))
    else assert.ok(!text.includes('南山里程'))
  }
  assert.deepEqual(live, before)
}
test('合法重开可以继续修订，只在本场保留最新量与可用公开证据', () => {
  const state = reopen()
  const { live, journal } = state
  check(state, '4.8')
  live.records.push(row('南山改为5.9公里，西湾不变。'))
  journal.sync(live.records)
  Object.assign(live, spokenRevision(live, [3], journal.rows))
  check(state, '5.9')
  assert.doesNotMatch(JSON.stringify(publicReport(live)), /4\.8公里/u)
})
test('异场副本、旧版缺字段和版本不符时保留私有原文与存档，停止额外恢复', () => {
  for (const mutate of [
    s => { s.id = 'copy' },
    s => { delete s.spokenEdits[0].editSession },
    s => { s.spokenEdits[0].editSession = 'wrong' },
    s => { delete s.engineV2 },
    s => { s.engineV2.checksum = 'stale' },
    s => { s.engineV2.schema = 1 },
    s => { s.engineV2.sources[1][1]++ },
    s => { s.engineV2.sources.reverse() },
    s => { s.engineV2.sources.pop() },
    s => { s.records[0].private = true },
    s => { s.records[2].speakerReview = '待核' },
  ]) {
    for (const warm of [false, true]) {
      const state = reopen()
      if (warm) check(state, '4.8')
      mutate(state.live)
      check(state)
      assert.equal(state.live.records[0].text, '南山里程3.6公里。')
      assert.equal(state.live.outline[0].points[0], '南山里程4.8公里')
    }
  }
})
test('重开后同字的较新修订也作废，省略日志的纪要与模型不能退回旧快照', () => {
  for (const clone of [false, true]) for (const ref of [0, 1, 2]) {
    const state = reopen()
    const { live, journal } = state
    check(state, '4.8')
    if (clone) live.spokenEdits = structuredClone(live.spokenEdits)
    live.records[ref] = { ...live.records[ref] }
    journal.sync(live.records)
    assert.ok(journal.rows[ref].revision > 1)
    assert.doesNotMatch(JSON.stringify(publicReport(live).outline), /南山里程4\.8公里/u)
    assert.doesNotMatch(JSON.stringify(modelSource(live).outline), /南山里程4\.8公里/u)
    check(state)
  }
})
