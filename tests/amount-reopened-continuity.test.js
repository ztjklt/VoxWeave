import { test } from 'node:test'
import assert from 'node:assert/strict'
import { correctionPatch } from '../src/corrections.js'
import { sentenceRef } from '../src/directorySegments.js'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { pointEvidence } from '../src/engine/evidence.js'
import { projectStage } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { readSnapshot, snapshotFor } from '../src/engine/storage.js'
import { legacyProjection, modelSource } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'
import { contextPayload } from '../src/asrSession.js'
import { liveMarkdown } from '../src/live.js'
import { canvasData } from '../src/sessions.js'

function desk(saved) {
  let live = saved || { id: 'continued', title: '展览', speech: 'whisper-speakers', writer: 'excerpt',
    theme: 'ink', records: [], outline: [], sources: {} }
  const journal = createShadow(live.id)
  const topics = () => live.outline.map(b => ({ id: b.topicId, label: b.label }))
  if (saved) journal.sync(live.records, topics(), { restoring: true, snapshot: readSnapshot(live, live.engineV2) })
  let frame
  const project = () => {
    frame = projectStage(stageView(live), journal, {}, frame)
    return frame.graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
  }
  const say = (text, extra = {}) => {
    const r = { recorded: true, speaker: '主讲', text, ...extra }
    const records = [...live.records, r]
    journal.sync(records, topics())
    const s = recordedExcerpt(live, r, records.length - 1, journal.rows)
    live = { ...live, records, outline: s.outline, sources: s.sources,
      ...(s.spokenEdits && { spokenEdits: s.spokenEdits }) }
    return project()
  }
  const revise = (index, text) => {
    live = { ...live, ...correctionPatch(live, { index, text, speaker: live.records[index].speaker }) }
    journal.sync(live.records, topics())
    return project()
  }
  const held = (index, pattern) => {
    for (const rows of [undefined, journal.rows]) {
      for (const out of [modelSource(live, rows), legacyProjection(live, rows)]) {
        assert.equal(out.available(index), false)
        const { records, outline } = out.fallback || out
        assert.doesNotMatch(JSON.stringify([records.map(r => r.text), outline]), pattern)
      }
    }
    assert.ok(!publicReport(live).indices.includes(index))
    for (const out of [liveMarkdown(live), contextPayload(live), publicReport(live)])
      assert.doesNotMatch(JSON.stringify(out), pattern)
  }
  return { get live() { return live }, journal, project, say, revise, held,
    save: () => canvasData(structuredClone({ ...live, engineV2: snapshotFor(live, journal, [], [], frame) })),
    links: label => pointEvidence(frame, journal.rows).find(x => x.label === label)?.links.map(x => x.index),
    replace(i, fields) {
      live.records[i] = { ...live.records[i], ...fields }
      journal.sync(live.records, topics())
      return project()
    } }
}

const texts = cards => cards.map(c => c.text)
const ids = cards => cards.map(c => c.id)
const make = (...lines) => {
  const s = desk()
  for (const line of lines) s.say(line)
  return s
}
const dual = ['春季支出为32元。', '秋季支出为32元。', '秋季支出更正为41元，春季支出更正为37元。']
const current = ['春季支出为37元', '秋季支出为41元']
const note = '展馆照明已经全部安装。'

test('a genuine first final can precede both the opening frame and any report, including a reversed dual edit', () => {
  for (const first of ['append', 'project', 'report', 'revise']) {
    const s = make(...dual)
    const initial = s.project()
    const t = desk(s.save())
    if (first === 'project') t.project()
    if (first === 'report') legacyProjection(t.live, t.journal.rows)
    if (first !== 'revise') {
      const more = t.say(note)
      assert.deepEqual(texts(more).slice(0, 2), current)
      assert.deepEqual(ids(more).slice(0, 2), ids(initial))
    }
    const updated = t.say('春季支出更正为46元。')
    assert.deepEqual(texts(updated).slice(0, 2), ['春季支出为46元', current[1]])
    assert.deepEqual(ids(updated).slice(0, 2), ids(initial))
    assert.deepEqual(t.links(current[1]), [2, 1])
    assert.deepEqual(t.links(updated[0].text), [first === 'revise' ? 3 : 4, 2, 0])
    if (first !== 'report') t.held(2, /37元|41元|46元/u)
    const copy = desk(t.save())
    const again = copy.say('秋季支出更正为52元，春季支出更正为57元。')
    assert.deepEqual(texts(again).slice(0, 2), ['春季支出为57元', '秋季支出为52元'])
    assert.doesNotMatch(JSON.stringify(again), /32元|37元|41元|46元/u)
  }
})

test('a later transcript edit or explicit undo of an independent last slot preserves the checked readings', () => {
  for (const savedTail of [false, true]) {
    const f = make(...dual)
    if (savedTail) f.say(note)
    const t = desk(f.save())
    if (!savedTail) t.say(note)
    else t.project()
    const changed = t.revise(3, '展馆照明已经调好。')
    assert.deepEqual(texts(changed), [...current, '展馆照明已经调好'])
    const s = desk(f.save())
    if (!savedTail) s.say(note)
    const withdrawn = s.say('撤回上一句。')
    assert.deepEqual(texts(withdrawn), current)
    assert.equal(s.live.records[3].text, note)
    assert.deepEqual(texts(desk(s.save()).project()), current)
    assert.deepEqual(texts(s.say('春季支出更正为65元。')), ['春季支出为65元', current[1]])
    s.held(3, /展馆照明/u)
  }
})

test('the first new final may also follow a partial quote or a confirmed completed action', () => {
  for (const [before, edit, change, wanted] of [
    ['准备开展，雨棚租金为25元。', '雨棚租金更正为45元。', '雨棚租金更正为55元。', '雨棚租金为55元'],
    ['北桥送了25件。', '北桥送更正为45件。', '北桥送更正为55件。', '北桥送了55件'],
  ]) {
    const t = desk(make(before, edit).save())
    assert.deepEqual(texts(t.say(change)), [wanted])
    assert.deepEqual(t.links(wanted), [2, 1, 0])
    t.held(2, /55[元件]/u)
    assert.deepEqual(texts(desk(t.save()).project()), [wanted])
    assert.doesNotMatch(JSON.stringify(t.say('撤回上一句。')), /25|45|55/u)
  }
})

test('a different session, recycled source, changed label, manual flag or unsupported history cannot continue', () => {
  const original = make(...dual)
  for (const mutate of [
    v => { v.id = 'elsewhere' }, v => { delete v.engineV2 }, v => { v.engineV2.checksum = 'replaced' },
    v => { v.records[1].speaker = '旁人' }, v => { v.records[2].private = true },
    v => { v.spokenEdits[0].priorRevision++ }, v => { v.spokenEdits.splice(0, 1) },
    v => { v.spokenEdits[0].manual = true }, v => { v.outline[0].label = '不同的主题' },
    v => { v.outline[0].points.reverse() }, v => { v.outline[0].pointSources[0] = 1 },
  ]) {
    const v = original.save()
    mutate(v)
    const t = desk(v)
    assert.doesNotMatch(JSON.stringify(t.say('春季支出更正为75元。')), /75元/u, String(mutate))
    assert.ok(!t.live.spokenEdits.some(e => e.at === 3), String(mutate))
    t.held(3, /75元/u)
  }
  for (const i of [0, 1, 2]) {
    const s = desk(original.save())
    s.say(note)
    s.replace(i, {})
    assert.doesNotMatch(JSON.stringify(s.say('春季支出更正为76元。')), /37元|41元|76元/u)
    s.held(2, /37元|41元|76元/u)
  }
})

const periods = ['2022年2月至2023年9月东区水费为18万元', '2024年4月至2025年8月西区水费为18万元']
const pair = periods.join('，') + '。'
const reviseWest = '2024年4月至2025年8月西区水费更正为29万元。'
const revised = [periods[0], periods[1].replace('18万', '29万')]

test('two period titles cover disjoint exact spans before and after reopening, with no stale sibling detail', () => {
  const original = make(pair)
  const s = desk(original.save())
  for (const t of [original, s]) {
    const shown = t.project()
    assert.deepEqual(texts(shown), periods)
    assert.ok(shown.every(c => !c.detail))
    const spans = periods.map(p => sentenceRef(t.live.records[0], t.journal.rows[0], p))
    assert.ok(spans[0].end < spans[1].start)
    assert.deepEqual(spans.map(span => pair.slice(span.start, span.end)), periods)
  }
  const first = s.project()
  const updated = s.say(reviseWest)
  assert.deepEqual(texts(updated), revised)
  assert.deepEqual(ids(updated), ids(first))
  assert.deepEqual(s.links(revised[0]), [0])
  assert.deepEqual(s.links(revised[1]), [1, 0])
  assert.ok(!JSON.stringify(updated).includes(periods[1]))
  s.held(1, /29万元/u)
  const t = desk(s.save())
  assert.deepEqual(texts(t.project()), revised)
  for (const quote of [pair, '刚才提到' + pair]) assert.deepEqual(texts(t.say(quote)), revised)
  assert.equal(t.live.records[0].text, pair)
  assert.doesNotMatch(JSON.stringify(t.replace(0, { private: true })), /18万元|29万元/u)
})

test('a shortened day interval remains literal through a reverse double and a second visit', () => {
  const a = '2024年3月6日至4月12日北岸客流', b = '2024年8月1日至9月10日北岸客流'
  const first = [a + '为35人', b + '为38人']
  const original = make(first.join('，') + '。')
  assert.deepEqual(texts(original.project()), first)
  const t = desk(original.save())
  const next = t.say(b + '更正为47人，' + a + '更正为39人。')
  assert.deepEqual(texts(next), [a + '为39人', b + '为47人'])
  assert.deepEqual(t.links(next[1].text), [1, 0])
  const s = desk(t.save())
  const last = s.say(a + '更正为52人。')
  assert.deepEqual(texts(last), [a + '为52人', b + '为47人'])
  assert.doesNotMatch(JSON.stringify(last), /35人|38人|39人/u)
  assert.deepEqual(texts(desk(s.save()).project()), texts(last))
})

test('an earlier one-point archive may recover the second original only with complete matching evidence', () => {
  const source = make(pair)
  const b = source.live.outline[0]
  // Shape of a previously saved one-point excerpt. Recompute the actual
  // envelope instead of editing a checksum or adding a trusted flag.
  b.points = [periods[0]]
  b.pointSources = [0]
  delete b.excerptClosed
  source.project()
  for (const extra of [true, false]) {
    const s = desk(source.save())
    if (extra) s.say(note)
    const cards = s.say(reviseWest)
    assert.deepEqual(texts(cards), [...revised, ...(extra ? ['展馆照明已经全部安装'] : [])])
    assert.deepEqual(texts(desk(s.save()).project()), texts(cards))
    s.held(extra ? 2 : 1, /29万元/u)
  }
  for (const mutate of [v => { delete v.engineV2 }, v => { v.records[0].private = true },
    v => { v.records[0].speaker = '小赵' }, v => { v.engineV2.sources[0][1]++ }]) {
    const copy = source.save()
    mutate(copy)
    const s = desk(copy)
    assert.doesNotMatch(JSON.stringify(s.say(reviseWest)), /29万元/u)
    assert.ok(!s.live.spokenEdits?.length)
  }
})

test('a linked manual transcript edit keeps its new literal ranges but cannot donate the former version', () => {
  const s = desk(make(pair).save())
  s.project()
  const newPair = pair.replace('西区水费为18', '西区水费为26')
  const actual = s.revise(0, newPair)
  const wanted = [periods[0], periods[1].replace('18万', '26万')]
  assert.deepEqual(texts(actual), wanted)
  assert.equal(sentenceRef(s.live.records[0], s.journal.rows[0], wanted[1]).revision, 2)
  assert.deepEqual(texts(desk(s.save()).project()), wanted)
  assert.ok(!s.say(reviseWest).some(c => c.text.includes('29万元')))
  assert.ok(!s.live.spokenEdits?.length)
  for (const fields of [{}, { text: '无关的新发言。' }, { text: periods.slice().reverse().join('，') + '。' }]) {
    const other = desk(make(pair).save())
    other.project()
    assert.doesNotMatch(JSON.stringify(other.replace(0, fields)), /18万元/u)
    assert.ok(!other.say(reviseWest).some(c => c.text.includes('29万元')))
  }
})

test('swapped titles stay withheld after saving again, and no stale report can fall back to revision one', () => {
  for (const f of [make(...dual), make(pair, reviseWest)]) {
    const s = desk(f.save())
    s.project()
    const b = s.live.outline[0]
    b.points.reverse()
    b.pointSources.reverse()
    assert.doesNotMatch(JSON.stringify(s.project()), /37元|41元|29万元/u)
    assert.doesNotMatch(JSON.stringify(desk(s.save()).project()), /37元|41元|29万元/u)
  }
  const normal = desk(make(...dual).save())
  normal.project()
  normal.replace(0, {})
  normal.held(2, /37元|41元/u)
  const dated = desk(make(pair).save())
  dated.project()
  dated.replace(0, {})
  dated.held(0, /18万元/u)
})

test('a missing period, owner, sign, speaker or scale never selects the other dated title', () => {
  for (const [text, extra] of [
    ['西区水费更正为29万元。'], ['2024年4月至2025年8月水费更正为29万元。'],
    [reviseWest.replace('29万元', '29元')], [reviseWest.replace('29万元', '29')],
    [reviseWest, { speaker: '其他人' }], [reviseWest, { speaker: '' }],
    [reviseWest, { private: true }], [reviseWest, { speakerReview: true }],
  ]) {
    const s = desk(make(pair).save())
    assert.doesNotMatch(JSON.stringify(s.say(text, extra)), /29万?元/u, text)
    assert.ok(!s.live.spokenEdits?.length, text)
  }
  const signed = desk(make(pair.replace('西区水费为18', '西区水费为-18')).save())
  assert.deepEqual(texts(signed.say(reviseWest)), [periods[0], periods[1].replace('18万', '-18万')])
  assert.ok(!signed.live.spokenEdits?.length)
})

test('uncertain, invalid, repeated or mismatched quantities cannot create two verified ranges', () => {
  for (const text of [
    pair.replace('4月', '14月'), pair.replace('2025年', '2020年'), pair.replace('2022年', '估计2022年'),
    pair.replace('西区', '他们'), pair.replace('西区', '西区可能'), pair.replace('西区水费为18万元', '西区水费为18元'),
    periods[0] + '，' + periods[0] + '。', pair.slice(0, -1) + '吗？', '比如' + pair,
  ]) {
    const s = make(text)
    const points = s.live.outline.flatMap(b => b.points)
    assert.ok(points.filter(p => sentenceRef(s.live.records[0], s.journal.rows[0], p)).length < 2, text)
  }
})

test('a precise period cannot replace an omitted property, even after the first valid change', () => {
  const a = '2020年至2022年北区展览预算为19万元'
  const b = '2023年至2025年南区展览预算为23万元'
  const source = make(a + '，' + b + '。')
  for (const shortened of ['南区', '南区展览']) {
    const s = desk(source.save())
    const change = '2023年至2025年' + shortened + '更正为39万元。'
    assert.deepEqual(texts(s.say(change)), [a, b])
    assert.ok(!s.live.spokenEdits?.length)
    const t = desk(source.save())
    const updated = t.say('2023年至2025年南区展览预算更正为32万元。')
    assert.deepEqual(texts(updated), [a, b.replace('23万', '32万')])
    assert.deepEqual(texts(t.say(change)), texts(updated))
    assert.equal(t.live.spokenEdits.length, 1)
  }
})

test('single-line receipts reject an altered event order, property, source version or clock before any edit', () => {
  const original = make('南楼运费为15元。', '南楼运费更正为34元。')
  for (const opened of [false, true]) {
    for (const mutate of [
      (v,e) => { e.version = 50 }, (v,e) => { e.attribute = '收入' }, (v,e) => { e.time = '去年' },
      (v,e) => { e.priorRevision++ }, (v,e) => { e.sourceId = 'r6' },
      v => { v.engineV2.checksum = 'changed' }, v => { v.records[0].at = '03:21' },
    ]) {
      const t = desk(original.save())
      if (opened) t.project()
      mutate(t.live, t.live.spokenEdits[0])
      assert.doesNotMatch(JSON.stringify(t.project()), /34元/u, String(mutate))
      assert.doesNotMatch(JSON.stringify(t.say('南楼运费更正为52元。')), /34元|52元/u)
      assert.equal(t.live.spokenEdits.length, 1)
      t.held(1, /34元|52元/u)
    }
    const t = desk(original.save())
    if (opened) t.project()
    t.replace(0, {})
    assert.equal(t.journal.rows[0].revision, 2)
    assert.doesNotMatch(JSON.stringify(t.say('南楼运费更正为52元。')), /34元|52元/u)
    assert.equal(t.live.spokenEdits.length, 1)
    t.held(1, /34元|52元/u)
  }
})

test('a linked ordinary transcript replacement of a local command stands alone and stays on the canvas', () => {
  const f = make('南区发了22箱。', '东区发了22箱。', '东区发更正为42箱，南区发更正为35箱。')
  const s = desk(f.save())
  assert.deepEqual(texts(s.project()), ['南区发了35箱', '东区发了42箱'])
  const note = '展品已经运到会场'
  assert.deepEqual(texts(s.revise(2, note + '。')), [note])
  assert.deepEqual(s.links(note), [2])
  for (const t of [s, desk(s.save())]) {
    assert.deepEqual(texts(t.project()), [note])
    t.held(2, /展品已经运到会场|22箱|35箱|42箱/u)
  }
  assert.doesNotMatch(JSON.stringify(s.say('撤回上一句。')), /展品已经运到会场|22箱|35箱|42箱/u)
  for (const text of ['仓库新增82箱。', '这可能是误传。', '保密不要上屏。']) {
    const t = desk(f.save())
    t.project()
    const cards = t.revise(2, text)
    assert.doesNotMatch(JSON.stringify(cards), /22箱|35箱|42箱|82箱|误传|保密/u)
  }
  const pending = desk(f.save())
  assert.deepEqual(texts(pending.revise(2, note + '。')), [])
  const stale = desk(f.save())
  stale.project()
  assert.deepEqual(texts(stale.replace(2, { text: note + '。' })), [])
})
