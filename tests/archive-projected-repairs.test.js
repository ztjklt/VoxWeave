import assert from 'node:assert/strict'
import test from 'node:test'
import { versionRestricted } from '../src/archiveSafety.js'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { readSnapshot, snapshotFor } from '../src/engine/storage.js'
import { restoreValueSources, screenValuePhotos, valueArchiveFields } from '../src/engine/valueRestore.js'
import { legacyProjection, publicSession } from '../src/legacyPublication.js'
import { canvasData } from '../src/sessions.js'

const repair = { repair: { selfCorrection: true } }
const pending = { speakerReview: 'uncertain' }
const fare = '摆渡船票价为27元。'
const walk = '船长提醒了领队。'
const cancel = '撤回上一句。'
const clone = structuredClone

// A kept self-correction is eligible for the canvas, never the transcript.
// Save and reopen real journals, including the revision of a confirmed cue.
function desk(saved) {
  let s = saved ?? { id: 'ferry', title: '合成场次', speech: 'whisper-speakers',
    writer: 'excerpt', saving: true, records: [], sources: {}, outline: [], desk: {} }
  const a = createShadow(s.id, () => 0)
  restoreValueSources(s, a)
  function sync(records) {
    a.sync(records, s.outline.map(b => ({ id: b.topicId, label: b.label })))
  }
  function append(text, flags) {
    const row = { recorded: true, speaker: '甲', text, ...flags }
    const i = s.records.length, records = [...s.records, row]
    sync(records)
    const patch = recordedExcerpt(s, row, i, a.rows)
    s = { ...s, records, outline: patch.outline, sources: patch.sources,
      ...(patch.spokenEdits && { spokenEdits: patch.spokenEdits }) }
    return i
  }
  function change(i, flags) {
    const records = s.records.map((r, k) => {
      if (i !== k) return r
      const { speakerReview, ...prior } = r
      return { ...prior, ...flags }
    })
    sync(records)
    s = { ...s, records }
  }
  function save(patch) {
    const data = { ...s, ...patch, ...valueArchiveFields(s, a.rows) }
    const result = canvasData({ ...data, engineV2: snapshotFor(data, a) })
    assert.ok(readSnapshot(result, result.engineV2))
    return result
  }
  return { append, change, save }
}

function visible(saved) {
  const s = clone(saved), a = createShadow(s.id, () => 0)
  restoreValueSources(s, a)
  const view = projectStage(screenValuePhotos(stageView(s)), a, { editorProjection: legacyProjection })
  return view.graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(p => p.text)))
}

function compare(old, next, expected) {
  const a = clone(old), b = clone(next)
  for (const live of [true, false]) for (const before of [a, old]) for (const after of [b, next])
    assert.equal(versionRestricted(before, after, { live }), expected)
  assert.deepEqual(old, a)
  assert.deepEqual(next, b)
}

test('保留口误修正时，确认同字撤回同时保护最早版、待核版和晚到的读窗', () => {
  for (const text of [fare, walk]) {
    const d = desk()
    d.append(text, repair)
    const first = d.save()
    const i = d.append(cancel, pending)
    const old = d.save()
    assert.deepEqual(visible(first), [text.slice(0, -1)])
    assert.deepEqual(visible(old), visible(first))
    assert.equal(publicSession(clone(old)).available(0), false)
    const reread = desk(clone(old))
    reread.change(i)
    const next = reread.save()
    assert.deepEqual(next.records.map(r => r.text), old.records.map(r => r.text))
    assert.deepEqual(visible(next), [])
    compare(first, next, true)
    compare(old, next, true)
    reread.append('雨棚下面已经排好了队。', { speaker: '乙' })
    const later = reread.save()
    compare(first, later, true)
    compare(old, later, true)
    compare(next, later, false)
  }
})

test('修正标记不能让已执行的撤回口令在公开投影上失效，也不能公开口令本身', () => {
  const d = desk()
  d.append(fare)
  const i = d.append(cancel, { ...pending, ...repair })
  const old = d.save()
  assert.deepEqual(visible(old), [fare.slice(0, -1)])
  assert.ok(publicSession(clone(old)).available(0))
  const reread = desk(clone(old))
  reread.change(i)
  const next = reread.save()
  assert.deepEqual(visible(next), [])
  const pub = publicSession(clone(next))
  assert.ok(!pub.available(0) && !pub.available(i))
  assert.deepEqual(pub.branches, [])
  assert.ok(pub.view.withdrawn.has(0) && pub.view.blocked.has(0))
  assert.ok(!pub.view.fallback.records[0].text)
  const legacy = legacyProjection(clone(next))
  assert.ok(legacy.withdrawn.has(0))
  assert.deepEqual(legacy.fallback.outline, [])
  assert.ok(legacy.fallback.records.every(r => !r.text))
  compare(old, next, true)
})

test('只有画布保留的点也须核对来源、撤下、转私和版本变更', () => {
  const d = desk()
  d.append(walk, repair)
  const old = d.save()
  assert.deepEqual(visible(old), [walk.slice(0, -1)])
  for (const flags of [{ private: true }, { repair: { falseStart: true } }, { speakerReview: true }]) {
    const next = desk(clone(old))
    next.change(0, flags)
    const row = next.save()
    assert.deepEqual(visible(row), [])
    compare(old, row, true)
  }
  const removed = d.save({ outline: [], sources: {} })
  assert.deepEqual(visible(removed), [])
  compare(old, removed, true)
  const undo = desk(clone(old))
  undo.change(0, { text: '岸边还有座灯塔。' })
  undo.change(0, { text: walk })
  const revised = undo.save()
  assert.notEqual(revised.engineV2.sources[0][1], old.engineV2.sources[0][1])
  compare(old, revised, true)
  undo.append('今天开了两班船。', { speaker: '乙' })
  compare(revised, undo.save(), false)
})

test('普通确认、另一人续讲、备注和先前已隐藏的起句重试不触发额外遮挡', () => {
  for (const flags of [repair, { repair: { falseStart: true } }, { private: true }]) {
    const d = desk()
    d.append(walk, flags)
    const first = d.save()
    const i = d.append('岸上的风小了。', pending)
    const old = d.save()
    compare(first, old, false)
    const reread = desk(clone(old))
    reread.change(i)
    const next = reread.save()
    compare(old, next, false)
    assert.deepEqual(visible(next), visible(old))
    assert.equal(publicSession(clone(next)).available(0), false)
    compare(next, reread.save({ desk: { notes: '明日检查' } }), false)
    reread.append('小船停靠在南岸。', { speaker: '乙' })
    compare(next, reread.save(), false)
  }
})

test('画布曾公开的旧价被更正后不能从空的导出记录推断仍可恢复', () => {
  const d = desk()
  d.append(fare, repair)
  const old = clone(d.save())
  assert.deepEqual(visible(old), [fare.slice(0, -1)])
  d.append('摆渡船票价更正为39元。')
  const next = d.save()
  assert.equal(next.spokenEdits?.length, 1)
  assert.equal(next.spokenEdits[0].before, fare.slice(0, -1))
  assert.equal(next.spokenEdits[0].after, '摆渡船票价为39元')
  assert.ok(!visible(next).includes(fare.slice(0, -1)))
  for (const saved of [old, next]) assert.equal(publicSession(clone(saved)).available(0), false)
  compare(old, next, true)
})

test('普通背景带口误标记不会反复撤权，也不能让另一人的同字替代原来源', () => {
  const d = desk()
  d.append(walk, repair)
  const first = d.save()
  d.append(walk, { speaker: '乙' })
  const repeated = d.save()
  compare(first, repeated, false)
  assert.equal(repeated.outline.length, 2)
  const other = repeated.outline[1]
  const replaced = d.save({ outline: [other], sources: { [other.label]: [1] } })
  assert.deepEqual(visible(replaced), visible(first))
  compare(first, replaced, true)
})

test('独立的修正早已保留时，后面的普通撤回只能执行一次', () => {
  const d = desk()
  d.append(walk, repair)
  d.append('北岸开了一家书店。', { speaker: '乙' })
  d.append(fare, { speaker: '丙' })
  d.append(cancel, { speaker: '丙' })
  const data = d.save()
  const result = publicSession(clone(data))
  assert.deepEqual([...result.view.withdrawn], [2])
  assert.deepEqual(data.records.map((_, i) => result.available(i)), [false, true, false, false])
})

test('署名确认的禁显口令即使被日志消音也保护同一人的相邻原句', () => {
  for (const veto of ['上一句不要上屏。', '上一句不要发给观众。']) {
    const d = desk()
    d.append(walk, { speaker: '乙' })
    d.append(fare)
    const i = d.append(veto, { ...pending, ...repair })
    const old = d.save()
    assert.deepEqual(visible(old), [walk.slice(0, -1), fare.slice(0, -1)])
    const reopen = desk(clone(old))
    reopen.change(i)
    const next = reopen.save()
    assert.deepEqual(visible(next), [walk.slice(0, -1)])
    const pub = publicSession(clone(next))
    assert.deepEqual(next.records.map((_, k) => pub.available(k)), [true, false, false])
    assert.deepEqual([...pub.view.withdrawn], [1])
    compare(old, next, true)
  }
})

test('异人、待核、引述和起句重试不能借禁显口令撤下他人内容', () => {
  for (const [text, flags] of [
    ['上一句不要上屏。', { ...repair, speaker: '乙' }],
    ['上一句不要上屏。', { ...repair, ...pending }],
    ['上一句不要上屏。', { ...repair, imported: true }],
    ['上一句不要上屏。', { repair: { falseStart: true } }],
    ['讲义上举例说“上一句不要上屏”。', repair],
  ]) {
    const d = desk()
    d.append(fare)
    const first = d.save()
    d.append(text, flags)
    const next = d.save()
    assert.ok(visible(next).includes(fare.slice(0, -1)))
    compare(first, next, false)
  }
})
