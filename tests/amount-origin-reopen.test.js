import assert from 'node:assert/strict'
import test from 'node:test'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { snapshotFor } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { legacyProjection, modelSource } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'
import { liveMarkdown } from '../src/live.js'
import { contextPayload } from '../src/asrSession.js'

function archive(edits) {
  const live = { id: 'rehearsal', writer: 'excerpt', speech: 'whisper-speakers', title: '装裱',
    theme: 'ink', records: [], outline: [], sources: {} }
  const journal = createShadow(live.id)
  let frame
  for (const text of ['画轴费用为52元。', '木框费用为52元。', ...edits]) {
    const row = { recorded: true, speaker: '丙', text }
    const records = [...live.records, row]
    journal.sync(records)
    const patch = recordedExcerpt(live, row, records.length - 1, journal.rows)
    Object.assign(live, { records, outline: patch.outline, sources: patch.sources })
    if (patch.spokenEdits) live.spokenEdits = patch.spokenEdits
    frame = projectStage(stageView(live), journal, {}, frame)
  }
  assert.ok(live.spokenEdits?.length)
  const saved = { ...live, engineV2: snapshotFor(live, journal, [], [], frame) }
  return () => canvasData(structuredClone(saved))
}

function exits(live) {
  const journal = createShadow(live.id)
  journal.sync(live.records)
  const frame = projectStage(stageView(live), journal)
  return [
    frame.graph, legacyProjection(live, journal.rows).fallback, modelSource(live), publicReport(live),
    contextPayload(live), liveMarkdown(live),
  ].map(x => JSON.stringify(x))
}

test('a recycled row number cannot prove an automatic correction after a local recording reopens', () => {
  const restore = archive(['画轴费用改为68元。'])
  for (const alter of [
    s => { s.records[0].text = '会场租金为27元。' },
    s => { s.records[0].text = '另一个组说画轴费用为52元。' },
    s => { s.records[0].private = true },
    s => { s.records[0].withdrawn = true },
    s => { s.records[0].speakerReview = 'uncertain' },
    s => { s.records[0].speaker = '乙' },
    s => { s.id = 'detached' },
    s => { s.spokenEdits[0].priorRevision++ },
  ]) {
    const live = restore()
    alter(live)
    for (const text of exits(live)) assert.ok(!text.includes('68元'), String(alter))
    assert.ok(!modelSource(live).available(2))
    assert.ok(live.records[2].text.includes('68元'))
  }
})

test('a chain cannot skip its missing origin or intermediate evidence', () => {
  const restore = archive(['画轴费用改为68元。','画轴费用改为74元。','画轴费用改为61元。'])
  for (const ref of [0, 2, 3]) {
    const live = restore()
    live.records[ref].private = true
    for (const text of exits(live)) assert.doesNotMatch(text, /(?:68|74|61)元/u)
    assert.equal(modelSource(live).available(4), false)
  }
  for (const ref of [2, 3]) {
    const live = restore()
    live.records[ref].text = '另请通知清洁人员。'
    for (const text of exits(live)) assert.doesNotMatch(text, /61元/u)
    assert.equal(modelSource(live).available(4), false)
  }
  const intact = restore()
  const [frame] = exits(intact)
  assert.ok(frame.includes('画轴费用为61元') && frame.includes('木框费用为52元'))
  assert.equal(modelSource(intact).available(4), true)
  assert.deepEqual(publicReport(intact).indices, [1, 4])
})

test('a two-sided correction is held as one unit if one original is no longer usable', () => {
  const restore = archive(['木框费用更正为44元，画轴费用更正为48元。'])
  for (const at of [0, 1]) {
    const clean = restore()
    assert.deepEqual(publicReport(clean).indices, [2])
    assert.ok(exits(clean)[0].includes('木框费用为44元'))
    const edited = restore()
    edited.records[at].text = '现在开始打扫。'
    for (const text of exits(edited)) assert.doesNotMatch(text, /(?:44|48)元/u)
  }
})

test('a valid single edit, an unrelated later remark, and a separate local archive keep their own rights', () => {
  const restore = archive(['画轴费用改为68元。', '我们再聊聊画册尺寸。'])
  const a = restore(), b = restore()
  a.records[0].private = true
  assert.equal(modelSource(a).available(2), false)
  assert.equal(modelSource(b).available(2), true)
  assert.equal(modelSource(b).available(3), true)
  const [frame] = exits(b)
  assert.ok(frame.includes('画轴费用为68元') && frame.includes('木框费用为52元'))
})
