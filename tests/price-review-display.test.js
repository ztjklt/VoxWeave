import test from 'node:test'
import assert from 'node:assert/strict'
import { versionRestricted } from '../src/archiveSafety.js'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage, screenSources } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { readSnapshot, snapshotFor } from '../src/engine/storage.js'
import { restoreValueSources, screenValuePhotos, valueArchiveFields } from '../src/engine/valueRestore.js'
import { legacyProjection, presenterSourceNotes, publicSession } from '../src/legacyPublication.js'
import { canvasData } from '../src/sessions.js'

const clone = structuredClone
const kept = { repair: { selfCorrection: true } }
const first = '研学营报名费为86元。'
const update = '研学营报名费更正为93元。'
const next = '新教室在走廊尽头。'
const label = s => s.slice(0, -1)

function room(saved, speech = 'whisper-speakers') {
  let live = saved ?? { id: 'synthetic-lesson', title: '合成讲解', speech, writer: 'excerpt',
    saving: true, outline: [], sources: {}, records: [], desk: {} }
  const journal = createShadow(live.id, () => 0)
  restoreValueSources(live, journal)
  let view
  function paint() {
    view = projectStage(screenValuePhotos(stageView(live)), journal, { editorProjection: legacyProjection }, view)
    return view.graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(p => p.text)))
  }
  function say(text, flags) {
    const i = live.records.length, row = { recorded: true, speaker: '甲', text, ...flags }
    const records = [...live.records, row]
    journal.sync(records, live.outline.map(b => ({ id: b.topicId, label: b.label })),
      { begin: 5 * i, end: 5 * i + 4 })
    const res = !row.private && recordedExcerpt(live, row, i, journal.rows)
    live = { ...live, records }
    if (res && !res.reason && !res.revisit) live = { ...live, outline: res.outline, sources: res.sources,
      ...(res.spokenEdits && { spokenEdits: res.spokenEdits }) }
    paint()
    return res
  }
  function save() {
    const data = { ...live, guardSources: true, ...valueArchiveFields(live, journal.rows) }
    const copy = canvasData({ ...data, engineV2: snapshotFor(data, journal, [], [], view) })
    assert.ok(readSnapshot(copy, copy.engineV2))
    return clone(copy)
  }
  return { say, save, paint, get live() { return live }, get rows() { return journal.rows } }
}

function original(text = first, flags = kept, mode) {
  const d = room(undefined, mode)
  d.say(text, flags)
  assert.deepEqual(d.paint(), [label(text)])
  return d.save()
}

test('重开后明确更正同一笔费用，旧价暂停，新价未经确认不得接替', () => {
  for (const [prior, command, mode] of [
    [first, update, 'whisper-speakers'],
    ['寄存费是十五元。', '寄存费修正为二十元。', 'whisper'],
    ['轮渡票价为19元。', '更正一下，轮渡票价改为21元。', 'whisper-speakers'],
    ['修伞工费为45元。', '把修伞工费从45元改成52元。', 'whisper'],
    ['装订费为12元。', '刚才说错了，装订费是14元。', 'whisper-speakers'],
  ]) {
    const saved = original(prior, kept, mode)
    const d = room(clone(saved))
    assert.deepEqual(d.paint(), [label(prior)])
    const result = d.say(command)
    assert.equal(result.reviewOnly, true)
    const before = clone(d.live)
    assert.deepEqual(d.paint(), [], command)
    const screen = screenSources(d.live, d.rows)
    assert.ok(screen.blocked.has(0) && screen.blocked.has(1))
    assert.equal(screen.withdrawn.size, 0)
    assert.deepEqual(screen.fallback.outline, [])
    assert.ok(screen.fallback.records.every(r => !r.text))
    assert.equal(screen.metrics.size, 0)
    assert.ok(!publicSession(d.live, d.rows).available(0))
    assert.deepEqual(d.live, before)
    const after = d.save()
    assert.deepEqual(after.outline, saved.outline)
    assert.deepEqual(after.sources, saved.sources)
    assert.deepEqual(after.spokenEdits, saved.spokenEdits)
    assert.deepEqual(after.records.map(r => r.text), [prior, command])
    for (const live of [false, true]) assert.equal(versionRestricted(saved, after, { live }), true)
    const reopened = room(clone(after))
    assert.deepEqual(reopened.paint(), [])
    reopened.say(next, { speaker: '乙' })
    assert.deepEqual(reopened.paint(), [label(next)])
    const more = reopened.save()
    assert.equal(versionRestricted(after, more, { live: true }), false)
    assert.deepEqual(room(more).paint(), [label(next)])
  }
})

test('更正指向明确但新读数有两个，原提纲、下一句和相邻人的同金额各自独立', () => {
  const d = room()
  const neighbor = '材料包售价为86元。'
  d.say(neighbor, { speaker: '乙' })
  d.say(first)
  const old = d.save()
  const opened = room(clone(old))
  const result = opened.say('研学营报名费更正为92元或95元。')
  assert.ok(result.reason && !result.spokenEdits)
  assert.deepEqual(opened.paint(), [label(neighbor)])
  const pub = publicSession(opened.live, opened.rows)
  assert.deepEqual([0, 1, 2].map(i => pub.available(i)), [true, false, false])
  assert.deepEqual(opened.live.outline, old.outline)
  assert.deepEqual(opened.live.spokenEdits, old.spokenEdits)
  const saved = opened.save()
  const note = legacyProjection(opened.live, opened.rows).pendingClaims
  const records = opened.live.records
  const alert = presenterSourceNotes(records, note).get(records[1])
  assert.ok(alert.reviewOnly && /价格/.test(alert.reason) && !/\d/.test(alert.reason))
  assert.deepEqual([0, 1, 2].map(i => publicSession(saved).available(i)), [true, false, false])
  assert.ok(versionRestricted(old, saved))
  assert.deepEqual(room(saved).paint(), [label(neighbor)])
})

test('待核、猜测、私密、异人和未指明更正对象不得改变已在画布上的价格', () => {
  const s = original()
  for (const flags of [
    { speaker: '乙' }, { speakerReview: true }, { verifiedShort: true }, { heard: '候选' },
    { review: true }, { provisional: true }, { final: false }, { private: true }, { visibility: 'private' },
    { replayed: true }, { imported: true }, { partial: true }, { gapReview: true }, { captionCheck: true },
    { nameEdited: true }, { checking: true }, kept, { repair: { falseStart: true } },
  ]) {
    const d = room(clone(s))
    d.say(update, flags)
    assert.deepEqual(d.paint(), [label(first)], JSON.stringify(flags))
    assert.deepEqual(room(d.save()).paint(), [label(first)])
  }
  for (const command of [
    '如果研学营报名费改为93元。', '研学营报名费更正为93元吗？', '请不要把研学营报名费改成93元。',
    '有人说研学营报名费改成93元。', '研学营报名费应该是93元。', '下个月研学营报名费调整为93元。',
    '录音例句是“研学营报名费更正为93元”。', '改为93元。', '研学营报名费更正为八十六元。',
    '研学营报名费更正为93万元。', '研学营报名费更正为93元。还没确定。', '研学营报名费更正为86元或93元。',
  ]) {
    const d = room(clone(s))
    d.say(command)
    assert.ok(d.paint().includes(label(first)), command)
  }
})

test('已验证更正仍走原路径，多个同类价格的选择权仍归讲者', () => {
  const d = room(original(first, {}))
  const result = d.say(update)
  assert.equal(result.spokenEdits.length, 1)
  assert.deepEqual(d.paint(), ['研学营报名费为93元'])
  const saved = d.save()
  assert.deepEqual(room(saved).paint(), ['研学营报名费为93元'])
  const other = room()
  other.say('成人票价为40元。')
  other.say('儿童票价为22元。')
  const pending = other.say('票价改为31元。')
  assert.ok(pending.choices?.length > 1)
  assert.deepEqual(other.paint(), ['成人票价为40元', '儿童票价为22元'])
})

test('相邻定稿仍须同一来源、同一时段，示例、非价格与隔句更改不牵动原价', () => {
  for (const [prior, ask, before, middle] of [
    ['计划预算为86元。', '计划预算更正为93元。'],
    ['每日里程为86公里。', '每日里程更正为93公里。'],
    ['差旅发票为86元。', '差旅发票更正为93元。'],
    ['银行支票为86元。', '银行支票更正为93元。'],
    [first, update, '下面是一个示例。'],
    [first, update, '请看以下假设。'],
    [first, update, undefined, next],
    [first, '把研学营报名费从90元改为93元。'],
    [first, '研学营报名费更正为93元或95美元。'],
  ]) {
    const a = room()
    if (before) a.say(before)
    a.say(prior, kept)
    if (middle) a.say(middle)
    const d = room(a.save())
    assert.ok(d.paint().includes(label(prior)), prior)
    d.say(ask)
    assert.ok(d.paint().includes(label(prior)), ask)
  }
  const d = room(original())
  d.say(update)
  assert.deepEqual(d.paint(), [])
  assert.ok(!screenSources(d.live, d.rows, 1).blocked.has(0))
  for (const bad of [
    { sourceId: d.rows[0].sourceId }, { revision: 2 }, { heard: '推测' }, { verifiedShort: true },
    { speaker: '丙' }, { text: next }, { seq: 0 },
  ]) {
    const rows = [d.rows[0], { ...d.rows[1], ...bad }]
    assert.ok(!screenSources(d.live, rows).blocked.has(0))
  }
  const distant = room(original(first, { ...kept, at: '00:01', to: '00:04' }))
  distant.say(update, { at: '02:00', to: '02:03' })
  assert.deepEqual(distant.paint(), [label(first)])
})

test('只有讲者公开澄清或撤回能解除本次暂停，保留其余原话', () => {
  const saved = original()
  const clarify = '刚才那次更正只是个例子。'
  for (const flags of [
    { private: true }, { visibility: 'private' }, { speakerReview: true }, { partial: true },
    { heard: '重听' }, { imported: true }, { speaker: '乙' }, kept,
  ]) {
    const d = room(clone(saved))
    d.say(update)
    d.say(clarify, flags)
    assert.ok(!d.paint().includes(label(first)))
    assert.ok(!room(d.save()).paint().includes(label(first)))
  }
  for (const correction of [clarify, '撤回上一句。']) {
    const d = room(clone(saved))
    d.say(update)
    assert.deepEqual(d.paint(), [])
    d.say(correction)
    assert.deepEqual(d.paint(), [label(first)])
    assert.deepEqual(room(d.save()).paint(), [label(first)])
    // An explicit withdrawal already closes the excerpt in the original editor.
    const expected = correction === clarify ? saved.outline : [{ ...saved.outline[0], excerptClosed: true }]
    assert.deepEqual(d.live.outline, expected)
    assert.deepEqual(d.live.spokenEdits, saved.spokenEdits)
  }
})
