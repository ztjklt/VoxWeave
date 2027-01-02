import assert from 'node:assert/strict'
import test from 'node:test'
import { stageView } from '../src/editorial.js'
import { canvasData } from '../src/sessions.js'
import { legacyProjection, publicSession } from '../src/legacyPublication.js'
import { createShadow } from '../src/engine/adapters.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { snapshotFor, readSnapshot } from '../src/engine/storage.js'
import { projectStage } from '../src/engine/project.js'
import { pointEvidence } from '../src/engine/evidence.js'
import { publicationRights, revoked } from '../src/engine/publication.js'
import { restoreValueSources, screenValuePhotos, valueArchiveFields } from '../src/engine/valueRestore.js'

// Exercise the excerpt desk without any comparison between versions.
// A restore gets independent stored records, just as a read from storage does.
function desk(saved) {
  let live = saved || { id: 'continued-excerpt', title: '现场', theme: 'ink', writer: 'excerpt',
    speech: 'whisper-speakers', saving: true, records: [], sources: {}, outline: [], desk: {} }
  const shadow = createShadow(live.id, () => 0)
  restoreValueSources(live, shadow)
  let frame
  function show() {
    frame = projectStage(screenValuePhotos(stageView(live, true)), shadow, { editorProjection: legacyProjection }, frame)
    return frame
  }
  function say(text, fields) {
    const at = live.records.length
    const record = { text, speaker: '发言人1', recorded: true, ...fields }
    const records = [...live.records, record]
    shadow.sync(records, live.outline.map(b => ({ id: b.topicId, label: b.label })))
    const next = recordedExcerpt(live, record, at, shadow.rows)
    live = { ...live, records, outline: next.outline, sources: next.sources,
      ...(next.spokenEdits && { spokenEdits: next.spokenEdits }) }
    show()
    return api
  }
  function open() {
    const data = { ...live, ...valueArchiveFields(live, shadow.rows) }
    const engineV2 = snapshotFor(data, shadow, [], [], show())
    const copy = canvasData(structuredClone({ ...data, engineV2 }))
    assert.ok(readSnapshot(copy, copy.engineV2))
    return desk(copy)
  }
  const api = { get live() { return live }, say, show, open,
    points: () => show().graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(p => p.text))),
    links: label => pointEvidence(show(), shadow.rows).find(p => p.label === label)?.links.map(l => l.index),
    rights: () => publicationRights(live, show(), shadow.rows, false) }
  return api
}

const first = '剧院票价为23元。', change = '剧院票价更正为57元。', price = '剧院票价为57元'
const tail = '工作人员打开了侧门。第一批观众开始排队。', end = '撤回上一句。'
const start = () => desk().say(first).say(change)

test('同组普通续讲与备注保存不改动已有改价的来源', () => {
  const d = start().say('后台已经准备妥当。').say(tail)
  const saved = d.open()
  saved.live.desk = { ...saved.live.desk, notes: '散场后核对清单' }
  const noted = saved.open()
  assert.equal(noted.live.desk.notes, '散场后核对清单')
  const expected = [price, '后台已经准备妥当', '工作人员打开了侧门']
  for (const t of [d, saved, noted]) {
    assert.deepEqual(t.points(), expected)
    assert.deepEqual(t.links(price), [1, 0])
    assert.deepEqual(t.links(expected[2]), [3])
    assert.ok(!t.live.spokenEdits[0].valueReview && !t.live.outline[0].valueReviewRefs)
  }
})

for (const when of ['现场', '续讲前重开', '撤回前重开']) {
  test(when + ' · 整条撤回多句续讲，独立的改价只回指原价和更正', () => {
    let d = start()
    if (when === '续讲前重开') d = d.open()
    d.say(tail)
    if (when === '撤回前重开') d = d.open()
    assert.deepEqual(d.points(), [price, '工作人员打开了侧门'])
    const before = d.rights()
    d.say(end)
    assert.ok(revoked(before, d.rights()))
    for (const t of [d, d.open()]) {
      const raw = structuredClone(t.live)
      assert.deepEqual(t.points(), [price])
      assert.deepEqual(t.links(price), [1, 0])
      assert.deepEqual([...t.show().withdrawn], [2])
      assert.ok(t.show().blocked.has(3))
      assert.doesNotMatch(JSON.stringify(t.show().graph), /23元|打开了侧门|开始排队/u)
      const view = publicSession(t.live)
      assert.deepEqual([0, 1, 2, 3].map(i => !!view.available(i)), [false, true, false, false])
      assert.deepEqual(t.live, raw)
      assert.deepEqual(t.live.records.map(r => r.text), [first, change, tail, end])
    }
  })
}

test('撤回的是改价本身时，重复投影和重开都不能恢复旧价或新价', () => {
  const d = start().say(end).say(tail)
  for (const t of [d, d.open()]) {
    assert.doesNotMatch(JSON.stringify(t.show().graph), /(?:23|57)元/u)
    assert.ok(!publicSession(t.live).available(1))
  }
})

test('重复句、未完句、数字或另一条更正不按普通多句摘录处理', () => {
  for (const line of ['花园已经开放。花园已经开放。', '工作人员打开了侧门。顺便说一下',
    '工作人员打开了侧门。清洁费为61元。', '工作人员打开了侧门。剧院票价改成64元。']) {
    const d = start().say(line).say(end)
    for (const t of [d, d.open()]) {
      assert.doesNotMatch(JSON.stringify(t.show().graph), /(?:23|57|61|64)元|打开了侧门|花园已经开放/u, line)
    }
  }
})

test('失去原件或金额来源被换、转私、待核、回放，不得靠剔除续讲恢复改价', () => {
  for (const mutate of [
    s => { delete s.engineV2 }, s => { s.engineV2.checksum = 'bad' },
    s => { s.records[1] = { ...s.records[1] } }, s => { s.records[1].private = true },
    s => { s.records[0].speakerReview = 'uncertain' }, s => { s.records[0].replayed = true },
    s => { s.outline[0].pointSources[0] = 2 }, s => { s.spokenEdits[0].valueReview = true },
  ]) {
    const d = start().say(tail).say(end).open()
    mutate(d.live)
    for (const t of [d, d.open()]) assert.doesNotMatch(JSON.stringify(t.show().graph), /(?:23|57)元/u, String(mutate))
  }
})

test('撤回续讲后再次改价，保留更正依据，撤回改价仍生效', () => {
  for (const reopen of [false, true]) {
    let d = start().say(tail).say(end)
    if (reopen) d = d.open()
    const update = '剧院票价更正为68元。', current = '剧院票价为68元'
    d.say(update)
    for (const t of [d, d.open()]) {
      assert.deepEqual(t.points(), [current])
      assert.deepEqual(t.links(current), [4, 1, 0])
      assert.doesNotMatch(JSON.stringify(t.show().graph), /(?:23|57)元|打开了侧门|开始排队/u)
      assert.deepEqual(t.live.records.map(r => r.text), [first, change, tail, end, update])
    }
    d.say(end)
    for (const t of [d, d.open()])
      assert.doesNotMatch(JSON.stringify(t.show().graph), /(?:23|57|68)元|打开了侧门|开始排队/u)
  }
})

test('同组最后一句的原话、目标、身份或存档凭据不再可核，不拆分显示', () => {
  for (const mutate of [
    s => { s.records[2] = { ...s.records[2] } }, s => { s.records[2].replayed = true },
    s => { s.records[2].at = '01:03' }, s => { s.records[3].speakerReview = 'uncertain' },
    s => { s.records[3].private = true }, s => { s.records[3].replayed = true },
    s => { s.records[3].speaker = '发言人2' }, s => { s.records[3].text = '撤回上一个数字。' },
    s => { s.outline[0].points[1] = '第一批观众开始排队' },
    s => { s.sources[s.outline[0].label].reverse() },
  ]) {
    const d = start().say(tail).say(end).open()
    mutate(d.live)
    const stage = stageView(d.live, true)
    assert.equal(screenValuePhotos(stage), stage, String(mutate))
  }
})
