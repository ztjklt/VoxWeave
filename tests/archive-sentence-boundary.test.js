import assert from 'node:assert/strict'
import test from 'node:test'
import { versionRestricted } from '../src/archiveSafety.js'
import { canvasData } from '../src/sessions.js'
import { createShadow } from '../src/engine/adapters.js'
import { readSnapshot, snapshotFor } from '../src/engine/storage.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { publicSession } from '../src/legacyPublication.js'
import { sentenceVersion } from '../src/directorySegments.js'
import { restoreValueSources, valueArchiveFields } from '../src/engine/valueRestore.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'

function meeting() {
  let session = { id: 'garden', title: '讲座', records: [], outline: [], sources: {}, desk: {},
    speech: 'whisper', writer: 'excerpt', saving: true }
  const adapter = createShadow(session.id)
  const append = (text, speaker = '发言人1', flags = {}) => {
    const row = { recorded: true, speaker, text, at: '00:01', to: '00:09', ...flags }
    const records = [...session.records, row]
    const n = session.records.length
    adapter.sync(records, session.outline.map(b => ({ id: b.topicId, label: b.label })),
      { begin: n * 8, end: (n + 1) * 8 })
    const { outline, sources, spokenEdits } = recordedExcerpt(session, row, n, adapter.rows)
    session = { ...session, records, outline, sources, ...(spokenEdits && { spokenEdits }) }
    return save(session, adapter)
  }
  append.archiveFields = () => valueArchiveFields(session, adapter.rows)
  append.addNotes = notes => save({ ...session, desk: { ...session.desk, notes } }, adapter)
  return append
}
function save(session, adapter) {
  const data = { ...session, ...valueArchiveFields(session, adapter.rows) }
  return canvasData({ ...data, engineV2: snapshotFor(data, adapter) })
}
function events(data) {
  const saved = structuredClone(data)
  const a = createShadow(data.id)
  restoreValueSources(saved, a)
  const view = projectStage(stageView(saved, true), a, {})
  return view.graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(p => p.text)))
}
const restricted = (before, after) => versionRestricted(before, after, { live: true })
const first = '园丁已经打开了温室。工人开始搬运花盆。'

test('只读的旧窗权限比较不得污染当前录音，下次只保存讲者备注仍能看到更正', () => {
  const append = meeting()
  const old = structuredClone(append('夜场票价为32元。'))
  const current = append('夜场票价更正为48元。')
  const copy = structuredClone(current)
  assert.deepEqual(events(current), ['夜场票价为48元'])
  assert.deepEqual(append.archiveFields(), {})
  assert.equal(restricted(old, current), true)
  assert.deepEqual(current, copy)
  assert.deepEqual(append.archiveFields(), {})
  const saved = append.addNotes('稍后提问')
  assert.equal(saved.desk.notes, '稍后提问')
  assert.deepEqual(events(saved), ['夜场票价为48元'])
})

test('另一个人有待核发言，不影响本人的连续更正和旧窗写前撤下', () => {
  for (const [text, restrictedOld, value] of [
    ['下午场已经结束。', false, '48'],
    ['夜场票价更正为62元。', true, '62'],
    ['夜场票价更正为32元。', true, '32'],
  ]) {
    const append = meeting()
    append('有人要问路。', '发言人2', { speakerReview: 'uncertain' })
    append('夜场票价为32元。')
    const old = structuredClone(append('夜场票价更正为48元。'))
    assert.deepEqual(events(old), ['夜场票价为48元'])
    const next = append(text)
    assert.deepEqual(events(next).filter(v => v.includes('元')), ['夜场票价为' + value + '元'])
    for (const live of [true, false]) for (const after of [next, structuredClone(next)])
      assert.equal(versionRestricted(structuredClone(old), after, { live }), restrictedOld, text)
  }
})

test('一条定稿拆出两个原句后，正常续讲不会被每次自动保存反复遮屏', () => {
  for (const speaker of ['发言人1', '']) {
    const append = meeting()
    let old = append(first, speaker)
    assert.deepEqual(sentenceVersion(old.sources, 0), ['r1', 1])
    assert.ok(publicSession(structuredClone(old)).available(0))
    for (const text of ['门外传来一声鸟叫。', '屋内亮起了顶灯。地上的种子开始发芽。', '讲解员在门口迎接大家。']) {
      const next = append(text, speaker)
      // IndexedDB returns a structured copy. The active desk still owns
      // the non-transferable proofs for both old and new source tables.
      const persisted = structuredClone(old)
      const saved = structuredClone(next)
      assert.equal(restricted(persisted, saved), false)
      assert.equal(restricted(persisted, next), false)
      assert.equal(restricted(old, saved), false)
      assert.equal(restricted(old, next), false)
      assert.deepEqual(structuredClone(next), saved)
      old = next
    }
  }
})

test('原句仍在同一行也要遮住被收回、失去来源或已转私的内容', () => {
  const append = meeting()
  const old = append(first)
  const next = append('门外传来一声鸟叫。')
  const lost = { ...next, outline: next.outline.map(b => ({ ...b,
    points: b.points.slice(1), pointSources: b.pointSources.slice(1) })) }
  const held = { ...next, records: next.records.map((r, i) => i ? r : { ...r, private: true }) }
  for (const before of [old, structuredClone(old)]) {
    for (const after of [held, lost, { ...next, desk: { hideNames: true } }]) {
      assert.equal(restricted(before, after), true)
    }
  }
  const withdraw = meeting()
  const original = withdraw(first)
  const removed = withdraw('撤回上一句。')
  for (const before of [original, structuredClone(original)]) assert.equal(restricted(before, removed), true)
})

test('只在原始记录、说话人和日记版本同时吻合时承认同一条定稿', () => {
  const append = meeting()
  const old = structuredClone(append(first))
  const current = append('大家一起参观新展厅。')
  for (const changed of [undefined, ['r1', 2], ['r3', 1]]) {
    const engineV2 = structuredClone(current.engineV2)
    engineV2.serial = 3
    if (changed) engineV2.sources[0] = [...changed, []]
    assert.equal(restricted(old, { ...current, engineV2: changed && engineV2 }), true)
  }
  const other = structuredClone(current.records)
  assert.equal(restricted(old, { ...current, records: other }), true)
  assert.equal(restricted(old, { ...current, records: [{ ...other[0], speaker: '小周' }, other[1]] }), true)
  assert.equal(restricted(old, { ...current, records: [{ ...other[0], text: '新的话。' }, other[1]] }), true)
  assert.equal(restricted(old, { ...current, records: current.records.map((r, i) => i ? r : { ...r, provisional: true }) }), true)
})

test('确认署名使已有撤回生效时，同字、同行数也须保护旧投屏与历史版本', () => {
  for (const utterance of [first, '窗边长出了绿芽。']) {
    for (const instruction of ['撤回上一句。', '上一句不要上屏。', '撤回上一句，不要公开。', '上一句不要发给观众。', '讲解员在门口等大家。']) {
      const append = meeting()
      append(utterance)
      const old = append(instruction, '发言人1', { speakerReview: true })
      const { speakerReview, ...confirmed } = old.records[1]
      const next = { ...old, records: [old.records[0], confirmed] }
      const adapter = createShadow(old.id)
      adapter.sync(old.records, [], { restoring: true, snapshot: old.engineV2 })
      adapter.sync(next.records, [])
      next.engineV2 = snapshotFor(next, adapter)
      assert.ok(readSnapshot(next, next.engineV2))
      const lost = !instruction.startsWith('讲解员')
      const prior = structuredClone(old), saved = structuredClone(next)
      assert.equal(publicSession(prior).available(0), true)
      assert.equal(publicSession(saved).available(0), !lost)
      for (const live of [true, false]) for (const before of [old, prior]) for (const after of [next, saved])
        assert.equal(versionRestricted(before, after, { live }), lost, instruction)
    }
  }
})

test('相同文字不能让乙的发言延续甲被移除或失去引用的点', () => {
  const append = meeting()
  append(first, '甲')
  const saved = append(first.split('。')[0] + '。', '乙')
  const [a, b] = saved.outline
  assert.equal(a.points[0], b.points[0])
  assert.deepEqual([a.pointSources, b.pointSources], [[0, 0], [1]])
  for (const [outline, sources] of [
    [[{ ...a, points: a.points.slice(1), pointSources: [0] }, b], saved.sources],
    [[{ ...a, pointSources: [1, 0] }, b], saved.sources],
    [[a, b], { ...saved.sources, [a.label]: [1] }],
    [[{ ...a, pointSources: undefined }, b], saved.sources],
  ]) {
    const current = { ...saved, outline, sources }
    const adapter = createShadow(saved.id)
    adapter.sync(saved.records, [], { restoring: true, snapshot: saved.engineV2 })
    const next = save(current, adapter)
    assert.ok(readSnapshot(next, next.engineV2))
    for (const live of [true, false]) assert.ok(versionRestricted(structuredClone(saved), next, { live }))
  }
})

test('确认待核口令可收回只在画布可见的更正，普通句不误伤', () => {
  for (const text of ['撤回上一句。', '上一句不要发给观众。', '刚才的更正作废。', '门外正在下雨。']) {
    const append = meeting()
    append('成人票价为32元。')
    append('成人票价更正为48元。')
    const old = append(text, '发言人1', { speakerReview: true })
    assert.deepEqual(events(old), ['成人票价为48元'])
    const adapter = createShadow(old.id)
    restoreValueSources(old, adapter)
    const { speakerReview, ...confirmed } = old.records[2]
    const records = [...old.records.slice(0, 2), confirmed]
    adapter.sync(records, [])
    const next = save({ ...old, records }, adapter)
    const lost = !text.startsWith('门外')
    assert.deepEqual(events(next), lost ? [] : events(old), text)
    for (const live of [true, false]) {
      for (const current of [next, structuredClone(next)])
        assert.equal(versionRestricted(structuredClone(old), current, { live }), lost, text)
    }
  }
})

test('撤销改动应使旧证据失效一次，在新版本上续讲不反复遮挡', () => {
  for (const text of [first, '屋内挂着一盏红灯。', '成人票价为32元。']) {
    const append = meeting()
    let original = append(text)
    if (text.includes('元')) original = append('成人票价更正为48元。')
    const adapter = createShadow(original.id)
    adapter.sync(original.records, [], { restoring: true, snapshot: original.engineV2 })
    adapter.sync([{ ...original.records[0], text: '夜幕降临了。' }, ...original.records.slice(1)], [])
    adapter.sync(original.records, [])
    const next = save(original, adapter)
    assert.deepEqual(next.engineV2.sources[0].slice(0, 2), ['r1', 3])
    assert.ok(restricted(structuredClone(original), next))
    assert.ok(versionRestricted(structuredClone(original), structuredClone(next)))
    if (text.includes('元')) {
      assert.deepEqual(events(next), [])
      continue
    }
    const row = { recorded: true, text: '外面开始下雨了。', speaker: '发言人1' }
    const records = [...next.records, row]
    adapter.sync(records, [], { begin: 10, end: 17 })
    const { outline, sources } = recordedExcerpt(next, row, 1, adapter.rows)
    const more = save({ ...next, records, outline, sources }, adapter)
    const ref = structuredClone(next)
    for (const current of [more, structuredClone(more)]) assert.equal(restricted(ref, current), false)
  }
})
