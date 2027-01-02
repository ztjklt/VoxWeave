import assert from 'node:assert/strict'
import test from 'node:test'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'
import { contextPayload } from '../src/asrSession.js'
import { liveMarkdown } from '../src/live.js'
import { legacyProjection, modelSource } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { readSnapshot, snapshotFor } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'

function say(lines) {
  let live = { id: 'manualstand', writer: 'excerpt', speech: 'whisper-speakers', title: '公益讲座',
    theme: 'ink', records: [], outline: [], sources: {} }
  const book = createShadow(live.id)
  let frame
  for (const text of lines) {
    const row = { recorded: true, speaker: '甲', text }
    const records = [...live.records, row]
    book.sync(records)
    const step = recordedExcerpt(live, row, records.length - 1, book.rows)
    live = { ...live, records, outline:step.outline, sources:step.sources,
      ...(step.spokenEdits && { spokenEdits: step.spokenEdits }) }
    frame = projectStage(stageView(live), book, {}, frame)
  }
  const saved = { ...live, engineV2: snapshotFor(live, book, [], [], frame) }
  return { live, book, restore: () => canvasData(structuredClone(saved)) }
}

function visible(live, book = createShadow(live.id)) {
  book.sync(live.records)
  const view = projectStage(stageView(live), book)
  return view.graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(i => i.text)))
}

function withheld(live, at) {
  assert.equal(modelSource(live).available(at), false)
  for (const out of [visible(live), legacyProjection(live).fallback, publicReport(live),
    contextPayload(live), liveMarkdown(live)]) assert.doesNotMatch(JSON.stringify(out), /(?:42|84)元/u)
  assert.ok(live.records[at].text.includes('42元'))
}

test('finding an old fragment after an archive row changed cannot re-authorize an edit', () => {
  const { restore } = say(['开场费用为31元。', '开场费用更正为42元。'])
  for (const replacement of [
    '上条记载，开场费用为31元。', '开场费用为31元。还需向会计核对。',
    '开场费用为31元，开场费用为31元。', '开场费用为31元，闭场费用为27元。',
  ]) {
    const copy = restore()
    copy.records[0].text = replacement
    withheld(copy, 1)
  }
})

test('an older automatic edit without a source session stays private even with a newly allocated row id', () => {
  const { restore } = say(['开场费用为31元。', '开场费用更正为42元。'])
  for (const original of ['开场费用为31元。', '第二天开始布展。']) {
    const s = restore()
    delete s.spokenEdits[0].editSession
    s.records[0].text = original
    withheld(s, 1)
    delete s.engineV2
    withheld(s, 1)
    assert.deepEqual(s.records.map(r => r.text), [original, '开场费用更正为42元。'])
  }
})

test('additional words on a former command also change the evidence for later instructions', () => {
  const { restore } = say(['开场费用为31元。', '开场费用更正为42元。', '开场费用更正为84元。'])
  const copy = restore()
  copy.records[1].text = '开场费用更正为42元。请在下次会上核实。'
  withheld(copy, 1)
  assert.equal(modelSource(copy).available(2), false)
})

test('a verified whole row can still support one original clause, during the talk and on reopen', () => {
  for (const line of ['准备开场，开场费用为31元。', '开场费用为31元，其他费用已核实。', '开场费用为31元。再讲下周议程。']) {
    const original = [line, '开场费用更正为42元。', '礼堂正在进行清洁。']
    const { live, book, restore } = say(original)
    assert.ok(visible(live, book).includes('开场费用为42元'), line)
    assert.ok(modelSource(live).available(1))
    const saved = restore()
    assert.ok(visible(saved).includes('开场费用为42元'), line)
    assert.ok(modelSource(saved).available(1))
    assert.deepEqual(saved.records.map(r => r.text), original)
    const orphan = structuredClone(live)
    assert.equal(modelSource(orphan).available(1), false)
    assert.ok(!visible(orphan).includes('开场费用为42元'))
    const changed = restore()
    changed.records[0].text = '另外，' + line
    withheld(changed, 1)
  }
})

test('two verified clauses remain a single atomic correction, guarded even after journal recreation', () => {
  const { live, book, restore } = say(['开场费用为31元。', '闭场费用为31元。',
    '开场费用更正为42元，闭场费用更正为84元。'])
  const wanted = ['开场费用为42元', '闭场费用为84元']
  assert.deepEqual(visible(live, book), wanted)
  const clean = restore()
  assert.deepEqual(visible(clean), wanted)
  assert.equal(modelSource(clean).available(2), true)
  const changed = restore()
  changed.records[2].text = '请到场后再核实，' + changed.records[2].text
  withheld(changed, 2)
})

test('a reopened journal can append a new final and revise a former clause without losing the current value', () => {
  const { restore } = say(['开始布展，开场费用为31元。', '开场费用更正为42元。'])
  let live = restore()
  const book = createShadow(live.id)
  book.sync(live.records, [], { restoring:true, snapshot:readSnapshot(live, live.engineV2) })
  assert.equal(legacyProjection(live, book.rows).available(1), true)
  for (const [text, value] of [['季节展览将在夏天进行。','42元'], ['开场费用改为84元。','84元']]) {
    const row = { recorded:true, speaker:'甲', text }
    const records = [...live.records, row]
    book.sync(records)
    const step = recordedExcerpt(live, row, records.length - 1, book.rows)
    live = { ...live, records, outline:step.outline, sources:step.sources,
      ...(step.spokenEdits && { spokenEdits:step.spokenEdits }) }
    assert.ok(visible(live, book).includes('开场费用为' + value), text)
    assert.equal(modelSource(live).available(live.spokenEdits.at(-1).at), true)
  }
  live.records[0] = { ...live.records[0] }
  book.sync(live.records)
  assert.ok(book.rows[0].revision > 1)
  withheld(live, 1)
})
