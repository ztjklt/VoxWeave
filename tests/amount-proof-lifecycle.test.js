import assert from 'node:assert/strict'
import { test } from 'node:test'
import { appendExcerpt } from '../src/corrections.js'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { audienceMap } from '../src/engine/audienceMap.js'
import * as sections from '../src/engine/longSession.js'
import { currentQuote, directoryQuotes } from '../src/engine/sessionAtlas.js'
import { atlasInput, graphStream } from './fixtures/long-graph.js'
import { pointEvidence } from '../src/engine/evidence.js'
import { planField } from '../src/engine/plan.js'
import { projectStage } from '../src/engine/project.js'
import { publicationRights, revoked } from '../src/engine/publication.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { readSnapshot, snapshotFor } from '../src/engine/storage.js'
import { restoreValueSources, screenValuePhotos, valueArchiveFields, valueCorrectionPatch } from '../src/engine/valueRestore.js'
import { identifyTopics } from '../src/topicFlow.js'
import { legacyProjection, modelSource } from '../src/legacyPublication.js'
import { publicReport, transcriptTopics } from '../src/publicReport.js'
import { publicMap } from '../src/publicMap.js'
import { publicHistory, sceneAllowed } from '../src/publicHistory.js'
import { snapshot } from '../src/playbook.js'
import { reportSource, currentReport } from '../src/ai.js'
import { contextPayload } from '../src/asrSession.js'
import { liveMarkdown } from '../src/live.js'
import { canvasData } from '../src/sessions.js'

// Synthetic recorded finals only. The old shape is built by the ordinary
// single-excerpt selector, using the same real snapshot and restore code.
const line = text => ({ text, speaker: '主讲', recorded: true })
const items = frame => frame.graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
const titles = frame => items(frame).map(p => p.text).filter(Boolean)
const ids = frame => items(frame).filter(p => p.text).map(p => p.id)
const number = /(?:16|23|36|47|58|62|85)万元/u
const note = '展馆照明已经安装完毕'
const image = 'data:image/png;base64,QUJDREU='

function desk(data) {
  let live = data || { id: 'synthetic-ledger', writer: 'excerpt', speech: 'whisper-speakers',
    title: '工作交流', theme: 'ink', records: [], sources: {}, outline: [], autoArt: false }
  const book = createShadow(live.id)
  const topics = () => live.outline.map(({ topicId: id, label }) => ({ id, label }))
  if (data) restoreValueSources(live, book)
  let frame
  const show = () => (frame = projectStage(screenValuePhotos(stageView(live)), book, {}, frame))
  function say(text, fields, single = false) {
    const r = { ...line(text), ...fields }, at = live.records.length, records = [...live.records, r]
    book.sync(records, topics())
    const change = single
      ? appendExcerpt(live.outline, live.sources, r, at, records)
      : recordedExcerpt(live, r, at, book.rows)
    live = { ...live, records, sources: change.sources,
      outline: single ? identifyTopics(change.outline, live.outline) : change.outline,
      ...(change.spokenEdits && { spokenEdits: change.spokenEdits }) }
    return show()
  }
  function revise(index, text) {
    live = { ...live, ...valueCorrectionPatch(live, { index, text, speaker: live.records[index].speaker }, book.rows) }
    book.sync(live.records, topics())
    return show()
  }
  function save() {
    const data = { ...live, ...valueArchiveFields(live, book.rows) }
    const engineV2 = snapshotFor(data, book, [], [], frame)
    const copy = canvasData(structuredClone({ ...data, engineV2 }))
    assert.ok(readSnapshot(copy, copy.engineV2))
    return copy
  }
  const links = label => pointEvidence(frame, book.rows).find(p => p.label === label)?.links.map(l => l.index)
  const rights = () => publicationRights(live, frame, book.rows, false)
  return { say, show, save, revise, links, rights, book, get live() { return live }, get frame() { return frame } }
}

function exits(s) {
  const live = s.live
  const out = { report: publicReport(live), markdown: liveMarkdown(live), context: contextPayload(live),
    preview: reportSource(live), topics: transcriptTopics(live) }
  for (const rows of [undefined, s.book.rows]) {
    const key = rows ? 'journal' : 'file'
    const v = legacyProjection(stageView(live), rows)
    const { records, outline, spokenEdits } = v.fallback
    out[key] = { model: modelSource(live, rows), records, outline, spokenEdits,
      map: publicMap(v.fallback, false), history: publicHistory(v, live.desk?.history) }
  }
  return out
}

function withheld(s, pattern) {
  const frame = s.show()
  const values = { ...exits(s), graph: frame.graph, evidence: pointEvidence(frame, s.book.rows),
    phone: audienceMap({ infinite: { graph: frame.graph } }),
    fallback: [frame.fallback.records, frame.fallback.spokenEdits, publicMap(frame.fallback, false)] }
  for (const [key, value] of Object.entries(values))
    assert.doesNotMatch(JSON.stringify(value), pattern, key)
}

const pairs = [
  ['2020年至2022年东楼采购预算', '2023年至2024年西楼采购预算'],
  ['2021年2月至2022年9月东区采购预算', '2024年4月至2025年8月西区采购支出', '；'],
  ['2022年1月2日至4月12日北岸成本', '2023年2月1日至5月11日北岸成本'],
  ['2020年2月29日至3月8日场地费用', '2024年2月29日至3月8日场地费用', '；'],
  ['2020年3月11日图书馆设备采购预算', '2020年3月11日图书馆设备采购支出'],
  ['2024年3月6日至12日东区运费', '2024年8月1日至10日西区运费', '；'],
  ['2022年5月至2023年6月南桥工程预算列', '2022年5月至2023年6月南桥工程成本列'],
  ['2023年9月6日到10月21日场馆费用', '2024年8月1日到10月21日场馆费用', '；'],
  ['2021年1月1日至2022年2月2日北路收入', '2022年3月2日至2023年5月8日北路收入'],
  ['2024年3月6日东区采购预算这一列', '2024年8月1日西区采购预算这一列'],
]
const undo = ['撤回上一句。', '上一句别上屏。', '刚才那次更正是口误。', '这次更正先别用。', '更正作废。']

function sequence([a, b, sep = '，', predicate = '为']) {
  const display = (x, y) => [a + predicate + x + '万元', b + predicate + y + '万元']
  const commands = [b + '更正为36万元。', a + '改成47万元，' + b + '更正为58万元。', a + '更正为62万元。']
  return { source: display(16, 23).join(sep) + '。', commands, display }
}

function exercise(spec, single, index) {
  const { source, commands, display } = sequence(spec)
  const before = desk()
  const first = before.say(source, undefined, single)
  assert.equal(titles(first).length, single ? 1 : 2)
  assert.ok(legacyProjection(before.live, before.book.rows).available(0))
  let s = desk(before.save())
  const preview = reportSource(s.live)
  assert.ok(preview.indices.includes(0))
  let identity
  for (const [i, expect] of [display(16, 36), display(47, 58), display(62, 58)].entries()) {
    if ((i + index) % 2) s.show()
    const frame = s.say(commands[i])
    assert.deepEqual(titles(frame), expect)
    assert.equal(new Set(ids(frame)).size, 2)
    identity ??= ids(frame)
    assert.deepEqual(ids(frame), identity)
    assert.deepEqual(s.links(expect[0]), [[0], [2, 0], [3, 2, 0]][i])
    assert.deepEqual(s.links(expect[1]), [[1, 0], [2, 1, 0], [2, 1, 0]][i])
    const old = [/23万元/u, /(?:16|23|36)万元/u, /(?:16|23|36|47)万元/u][i]
    assert.doesNotMatch(JSON.stringify([frame.graph, audienceMap({ infinite: { graph: frame.graph } })]), old)
    assert.doesNotMatch(JSON.stringify(exits(s)), number)
    assert.equal(currentReport(preview, reportSource(s.live)), false)
    s = desk(s.save())
    assert.deepEqual(titles(s.show()), expect)
    assert.deepEqual(ids(s.frame), identity)
  }
  assert.equal(s.live.spokenEdits.length, 4)
  const prior = s.rights()
  s.say(undo[index % undo.length])
  assert.ok(revoked(prior, s.rights()))
  withheld(s, number)
  s = desk(s.save())
  withheld(s, number)
  assert.deepEqual(s.live.records.slice(0, 4).map(r => r.text), [source, ...commands])
  s.say(note + '。')
  assert.deepEqual(titles(s.frame), [note])
  assert.ok(liveMarkdown(s.live).includes(note))
  s.say('未核实的内容为85万元。', { checking: true })
  s = desk(s.save())
  withheld(s, /(?:16|23|36|47|58|62|85)万元|未核实的内容/u)
  assert.deepEqual(titles(s.frame), [note])
}

for (const single of [true, false]) for (const [index, spec] of pairs.entries())
  test((single ? '旧单摘录 ' : '双标题 ') + (index + 1) + ' · 三次更正、逐轮重开、撤回、续讲和复核',
    () => exercise(spec, single, index))

for (const [i, spec] of [
  ['2021年2月1日东区预算', '2024年4月11日西区预算'],
  ['东楼采购预算', '西楼采购支出'],
  ['东楼采购预算这一列', '西楼采购支出这一列'],
  ['2024年东楼采购预算', '2025年西楼采购支出'],
  ['2024年1月至3月东区物料费用', '2025年1月至3月东区物料费用'],
  ['2024年上半年东区物料费用', '2025年上半年东区物料费用'],
  [...pairs[0], '。', '是'], [...pairs[0], '，', '：'],
].entries()) test('相邻金额的完整列名和分隔符 ' + (i + 1), () => exercise(spec, false, i))

test('同步后首屏前同字换行不能继承凭据，正常的冷开更正仍能生效', () => {
  const f = desk()
  f.say('南路电费为15元。')
  f.say('南路电费更正为34元。')
  const next = '南路电费更正为52元。'
  for (const index of [0, 1]) for (const readFirst of [false, true]) {
    const s = desk(f.save())
    s.live.records[index] = { ...s.live.records[index] }
    if (readFirst) assert.doesNotMatch(JSON.stringify(exits(s)), /(?:15|34)元/u)
    assert.deepEqual(titles(s.show()), [])
    assert.deepEqual(titles(s.say(next)), [])
    assert.equal(s.live.spokenEdits.length, 1)
    withheld(desk(s.save()), /(?:15|34|52)元/u)
  }
  const control = desk(f.save())
  assert.deepEqual(titles(control.say(next)), ['南路电费为52元'])
  assert.deepEqual(control.links('南路电费为52元'), [2, 1, 0])
})

test('档案失效或更正日志丢失后，后续更正和重新封装均不能恢复旧数', () => {
  const { source, commands } = sequence(pairs[0])
  const f = desk()
  for (const text of [source, ...commands]) f.say(text)
  for (const mutate of [
    v => { delete v.engineV2 }, v => { v.engineV2.checksum = 'stale' },
    v => { v.records[1].at = '10:03' }, v => { v.records[1].checking = true },
    v => { v.outline[0].pointSources.reverse() }, v => { delete v.spokenEdits },
    v => { v.spokenEdits.splice(2, 1) }, v => { v.spokenEdits[1].priorRevision++ },
  ]) {
    const s = desk(f.save())
    mutate(s.live)
    assert.deepEqual(titles(s.show()), [], String(mutate))
    s.say(pairs[0][1] + '更正为85万元。')
    assert.deepEqual(titles(s.frame), [], String(mutate))
    assert.doesNotMatch(JSON.stringify(exits(s)), number)
    const again = desk(s.save())
    assert.deepEqual(titles(again.show()), [], String(mutate))
    assert.doesNotMatch(JSON.stringify(exits(again)), number)
  }
})

test('撤回后不允许沿用旧图、历史镜头、旧报告或待校对的替代字幕', () => {
  const { source, commands } = sequence(pairs[0])
  const f = desk()
  f.say(source)
  const label = f.live.outline[0].label
  f.live.photos = { [label]: { src: image, anchor: f.live.outline[0].points[0], caption: '旧图标记' } }
  const card = { kind: 'illustration', text: source, source: '原文', img: image, theme: 'ink' }
  const shot = snapshot(card, { indices: [0] }, f.live, f.live.records, 101)
  f.live.desk = { history: [shot] }
  const s = desk(f.save())
  assert.ok(JSON.stringify(s.show().graph).includes(image))
  const before = legacyProjection(stageView(s.live), s.book.rows)
  assert.equal(publicHistory(before, s.live.desk.history).length, 1)
  const prior = reportSource(s.live)
  for (const command of commands) {
    s.say(command)
    assert.equal(titles(s.frame).length, 2)
    assert.doesNotMatch(JSON.stringify(s.frame.graph), /QUJDREU=/u)
  }
  s.say('撤销这次修改。')
  s.say('尚待核实的运费是85万元。', { captionCheck: true })
  for (const current of [s, desk(s.save())]) {
    withheld(current, /(?:16|23|36|47|58|62|85)万元|QUJDREU=|旧图标记|尚待核实/u)
    assert.equal(currentReport(prior, reportSource(current.live)), false)
    assert.equal(current.live.desk.history.length, 1)
    for (const rows of [undefined, current.book.rows]) {
      const v = legacyProjection(stageView(current.live), rows)
      assert.deepEqual(publicHistory(v, current.live.desk.history), [])
      assert.equal(sceneAllowed(v, shot.scene, shot.ids), false)
    }
  }
})

test('只接受明确同一笔和同一单位，保留负号、顺序、非指令和未定稿边界', () => {
  const [a,b] = pairs[0]
  const { source, commands } = sequence(pairs[0])
  const f = desk()
  f.say(source)
  for (const [text, fields] of [
    [b.replace('预算', '') + '更正为85万元。'], [b + '更正为85元。'], [b + '更正为85。'],
    ['西楼采购预算更正为85万元。'], ['2023年至2024年预算更正为85万元。'],
    [a + '改为85万元，' + b + '改为85元。'], [a + '改为85万元，' + a + '改为47万元。'],
    [b + '更正为85万元。', { nameEdited: true }], [b + '更正为85万元。', { heard: '不同内容' }],
    ...['checking', 'speakerReview', 'captionCheck', 'partial', 'draft', 'unverified', 'private', 'replayed']
      .map(field => [b + '更正为85万元。', { [field]: true }]),
    [b + '更正为85万元。', { speaker: '其他人' }], [b + '更正为85万元。', { speaker: '' }],
  ]) {
    const s = desk(f.save())
    s.say(text, fields)
    assert.ok(!s.live.spokenEdits?.length, text)
    assert.doesNotMatch(JSON.stringify([s.frame.graph, exits(s)]), /85万?元/u, text)
  }
  const signed = desk()
  signed.say(source.replace('23万元', '-23万元'))
  signed.say(commands[0])
  assert.equal(signed.live.spokenEdits, undefined)
  assert.ok(titles(signed.frame).includes(b + '为-23万元'))
  for (const [text, fields] of [
    ['这次更正先别用。', { speaker: '其他人' }], ['更正作废吗？'], ['“更正作废”只是例子。'],
    ['更正作废。', { partial: true }], ['更正作废。', { replayed: true }],
  ]) {
    const s = desk(f.save())
    s.say(commands[0])
    assert.ok(titles(s.say(text, fields)).includes(b + '为36万元'), text)
  }
})

test('手工对调两列后依新原话重建范围，第二版原话不能继承口头更正权限', () => {
  const [a,b] = pairs[0]
  const { source, commands } = sequence(pairs[0])
  const wanted = [b + '为82万元', a + '为17万元']
  const f = desk()
  f.say(source)
  const s = desk(f.save())
  assert.deepEqual(titles(s.revise(0, wanted.join('，') + '。')), wanted)
  for (const t of [s, desk(s.save())]) {
    assert.deepEqual(titles(t.show()), wanted)
    for (const p of wanted) assert.deepEqual(t.links(p), [0])
    assert.equal(t.book.rows[0].revision, 2)
    assert.doesNotMatch(JSON.stringify(t.frame.graph), /16万元|23万元/u)
    assert.deepEqual(titles(t.say(commands[0])), wanted)
    assert.ok(!t.live.spokenEdits?.length)
    t.say('撤回上一句。')
    assert.doesNotMatch(JSON.stringify(exits(t)), /36万元/u)
  }
})

test('未标记的旧文件没有恢复凭据，不能重新授权改口或用下一次保存补证', () => {
  for (const count of [1, 2]) {
    const f = desk()
    f.say('东门运费为16万元。')
    if (count === 2) f.say('东门运费更正为36万元。')
    const raw = f.save()
    delete raw.engineV2
    delete raw.guardSources
    const s = desk(canvasData(raw))
    s.say('东门运费更正为85万元。')
    assert.equal(s.live.spokenEdits?.length || 0, count - 1)
    for (const current of [s, desk(s.save())]) {
      assert.doesNotMatch(JSON.stringify([current.show().graph, exits(current)]), /36万元|85万元/u)
    }
    const later = desk(s.save())
    later.say('东门运费更正为89万元。')
    assert.doesNotMatch(JSON.stringify([later.frame.graph, exits(later)]), /36万元|85万元|89万元/u)
  }
})

test('仅重存也不能让新校验和掩盖已经失效的数值来源', () => {
  const f = desk()
  f.say('西侧冷库费用为16万元。')
  f.say('西侧冷库费用更正为36万元。')
  for (const alter of [
    v => { v.engineV2.checksum = 'invalid' }, v => { delete v.engineV2 },
    v => { v.records[0] = { ...v.records[0] } }, v => { v.records[1].at = '00:26' },
  ]) {
    const current = desk(f.save())
    alter(current.live)
    const copy = desk(current.save())
    withheld(copy, number)
    assert.equal(current.live.spokenEdits[0].valueReview, undefined)
    assert.equal(copy.live.spokenEdits[0].valueReview, true)
  }
})

test('冷开后校对原命令为普通文字，只能在本机按新版本回看，撤回后消失', () => {
  const f = desk()
  f.say('南区发了22箱。')
  f.say('东区发了22箱。')
  f.say('东区发更正为42箱，南区发更正为35箱。')
  const s = desk(f.save())
  assert.deepEqual(titles(s.revise(2, note + '。')), [note])
  for (const t of [s, desk(s.save())]) {
    assert.deepEqual(titles(t.show()), [note])
    assert.deepEqual(t.links(note), [2])
    assert.doesNotMatch(JSON.stringify(exits(t)), /22箱|35箱|42箱|展馆照明/u)
    t.say('撤回上一句。')
    withheld(t, /22箱|35箱|42箱|展馆照明/u)
  }
})

test('循真实分节目录回看，只摘可定位的原话，撤回并冷开后不再返回旧读数', () => {
  const { session, shadow } = graphStream(81)
  const { source, commands, display } = sequence(pairs[0])
  let s = desk(canvasData(structuredClone({ ...session, engineV2: snapshotFor(session, shadow) })))
  function directory() {
    const frame = s.show()
    const chosen = items(frame).find(p => p.text?.includes('万元')) || items(frame).at(-1)
    const input = atlasInput({ session: s.live, shadow: s.book }, frame, sections, chosen.id)
    assert.ok(input.section.total > 1)
    return { quote: currentQuote(input), found: directoryQuotes(input, { query: '万元' }) }
  }
  s.say(source)
  const first = directory()
  assert.equal(first.quote.text, display(16, 23)[0])
  assert.deepEqual(first.found.entries.map(e => e.text), display(16, 23))
  s.say(commands[0])
  assert.deepEqual(directory().found.entries.map(e => e.text), [display(16, 36)[0], '36万元'])
  s.say(commands[1])
  // The existing literal-only directory rejects a reconstructed compound
  // command. The two evidence links remain available on the local graph.
  assert.equal(directory().found.total, 0)
  assert.deepEqual(s.links(display(47, 58)[1]), [83, 82, 81])
  s.say(commands[2])
  const latest = directory()
  assert.equal(latest.quote, null)
  assert.deepEqual(latest.found.entries.map(e => [e.number, e.text, e.correction]),
    [[85, '62万元', display(62, 58)[0]]])
  s.say('撤回上一句。')
  assert.equal(directory().found.total, 0)
  s = desk(s.save())
  const reopened = directory()
  assert.equal(reopened.found.total, 0)
  assert.doesNotMatch(JSON.stringify([reopened, s.frame.graph]), number)
})

// Keep the original three addresses and two orders of thirteen mutations.
for (const [name, subject] of [['owner', '西楼'], ['partial', '西楼采购'], ['complete', '西楼采购预算']]) {
  test('29 例 · ' + name, () => {
    const f = desk()
    f.say('2020年至2022年东楼采购预算为12万元，2023年至2024年西楼采购预算为16万元。')
    const s = desk(f.save())
    const shown = titles(s.say('2023年至2024年' + subject + '更正为19万元。'))
    if (name === 'complete') assert.ok(shown.includes('2023年至2024年西楼采购预算为19万元'))
    else assert.ok(!s.live.spokenEdits?.length)
  })
}
const changes = {
  checksum: v => { v.engineV2.checksum = 'bad' }, manual: (v, e) => { e.manual = true },
  timestamp: v => { v.records[0].at = '12:22' }, slot: (v, e) => { e.slot = 2 },
  version: (v, e) => { e.version = 113 }, speaker: v => { v.records[1].speaker = '另一位' },
  prior: (v, e) => { e.priorRevision = 3 }, point: (v, e) => { e.pointId += '-other' },
  oldValue: (v, e) => { e.oldValue = '14' }, source: (v, e) => { e.sourceId = 'r10' },
  replaced: v => { v.records[0] = { ...v.records[0] } }, sourceAt: (v, e) => { e.at = 0 },
  key: (v, e) => { e.attribute = '其它' },
}
for (const start of ['cold', 'project']) for (const [name, alter] of Object.entries(changes))
  test('29 例 · ' + start + ' · ' + name, () => {
    const f = desk()
    f.say('西楼电费为15元。')
    f.say('西楼电费更正为34元。')
    const s = desk(f.save())
    if (start === 'project') s.show()
    alter(s.live, s.live.spokenEdits[0])
    const initial = titles(s.show())
    const final = titles(s.say('西楼电费更正为52元。'))
    assert.equal(s.live.spokenEdits.length, 1)
    assert.deepEqual(initial, [])
    assert.deepEqual(final, [])
    assert.equal(modelSource(s.live).available(1), false)
  })

test('重开后新收到的定稿也要核验记录对象、日志对象、时刻、顺序和归属', () => {
  const old = desk()
  old.say('楼梯修缮费用为16万元。')
  old.say('楼梯修缮费用更正为36万元。')
  for (const alter of [
    v => { v.records[2] = { ...v.records[2] } },
    (v, rows) => { rows[2] = { ...rows[2] } },
    (v, rows) => { rows[2].seq = 88 },
    v => { v.records[2].at = '04:32' },
    v => { v.spokenEdits[1] = { ...v.spokenEdits[1] } },
    v => {
      const b = v.outline[0]
      v.sources['调换的题名'] = v.sources[b.label]
      delete v.sources[b.label]
      b.label = '调换的题名'
    },
  ]) {
    const s = desk(old.save())
    assert.deepEqual(titles(s.say('楼梯修缮费用更正为47万元。')), ['楼梯修缮费用为47万元'])
    alter(s.live, s.book.rows)
    assert.deepEqual(titles(s.show()), [])
    assert.doesNotMatch(JSON.stringify(exits(s)), number)
    assert.deepEqual(titles(s.say('楼梯修缮费用更正为58万元。')), [])
    assert.equal(s.live.spokenEdits.length, 2)
    withheld(desk(s.save()), number)
  }
})

test('已撤回的读数不能因撤回句重新待校对或重复到达而复活', () => {
  const { source, commands, display } = sequence(pairs[0])
  const before = desk()
  for (const text of [source, ...commands]) before.say(text)
  for (const change of [
    s => { s.live.records.at(-1).checking = true },
    s => { s.live.records.at(-1).text = '这段资料需要核对。' },
    s => s.say(source), s => s.say(display(62, 58).reverse().join('，') + '。'),
    s => s.say('刚才说过' + display(47, 58)[0] + '。'),
  ]) {
    const s = desk(before.save())
    s.say('撤回上一句。')
    change(s)
    withheld(s, number)
    const t = desk(s.save())
    withheld(t, number)
    assert.deepEqual(titles(t.say('会场供电费用为84万元。')), ['会场供电费用为84万元'])
  }
})

test('日期和栏名的反例不产生第二个受证标题，也不能借同额的邻列授权', () => {
  const { source } = sequence(pairs[0])
  for (const text of [
    '2023年2月29日至3月1日南门收入为16万元，2024年2月28日至3月1日北门收入为23万元。',
    '2024年1月至12月东站费用为16万元，2025年6月至3月东站费用为23万元。',
    '东站费用为16万元，东站费用：23万元。', '东站费用为16万元，北站费用为23元。',
    '东站费用为16万元，北站费用约为23万元。', '东站费用为16万元，另一笔为23万元。',
    '有人说' + source, source.replace('16万元', '16至18万元'), source.replace('。', '吗？'),
  ]) assert.ok(titles(desk().say(text)).length < 2, text)
  const s = desk()
  const exact = '2025年4月1日东城采购预算为16万元，2025年4月1日东城采购支出为16万元。'
  const pair = titles(s.say(exact))
  assert.equal(pair.length, 2)
  const t = desk(s.save())
  for (const request of ['2025年4月1日东城采购更正为85万元。', '东城采购支出改为85万元。',
    '2025年4月1日支出改为85万元。', '2025年4月1日东城采购支出从16改为85万元。']) {
    assert.deepEqual(titles(t.say(request)), pair)
    assert.ok(!t.live.spokenEdits?.length)
  }
  assert.deepEqual(titles(t.say('2025年4月1日东城采购支出更正为47万元。')),
    [pair[0], pair[1].replace('16万元', '47万元')])
})

test('两次定稿分开说，两笔同属一条改口时撤回不保留旧报价', () => {
  for (const index of [1, 4, 9]) {
    const spec = pairs[index]
    const { commands, display } = sequence(spec)
    let s = desk()
    for (const point of display(16, 23)) {
      s.say(point + '。')
      s = desk(s.save())
    }
    assert.deepEqual(titles(s.show()), display(16, 23))
    const identity = ids(s.frame)
    for (const [i, expected] of [display(16, 36), display(47, 58), display(62, 58)].entries()) {
      const old = [/23万元/u, /(?:16|23|36)万元/u, /(?:16|23|36|47)万元/u][i]
      assert.deepEqual(titles(s.say(commands[i])), expected)
      for (const t of [s, desk(s.save())]) {
        assert.deepEqual(titles(t.show()), expected)
        assert.deepEqual(ids(t.frame), identity)
        assert.doesNotMatch(JSON.stringify([t.frame.graph, exits(t)]), old)
      }
      s = desk(s.save())
    }
    s.show()
    assert.deepEqual(s.links(display(62, 58)[0]), [4, 3, 0])
    assert.deepEqual(s.links(display(62, 58)[1]), [3, 2, 1])
    s.say('这次更正先别用。')
    withheld(s, number)
    withheld(desk(s.save()), number)
  }
})

test('没有更正日志的双列失去原始凭据，另存不能把缺失的依据补回来', () => {
  const f = desk()
  const { source, commands } = sequence(pairs[0])
  f.say(source)
  for (const mode of ['legacy', 'guard', 'record', 'time', 'checksum', 'missing', 'rename', 'topic', 'label', 'envelope']) {
    const raw = f.save()
    if (mode === 'legacy' || mode === 'guard') delete raw.engineV2
    if (mode === 'legacy') delete raw.guardSources
    const s = desk(canvasData(raw))
    if (mode === 'record') s.live.records[0] = { ...s.live.records[0] }
    if (mode === 'time') s.live.records[0].at = '04:12'
    if (mode === 'checksum') s.live.engineV2.checksum = 'bad'
    if (mode === 'envelope') s.live.engineV2 = { ...s.live.engineV2 }
    if (mode === 'missing') {
      delete s.live.engineV2
      delete s.live.guardSources
    }
    const b = s.live.outline[0]
    if (mode === 'rename') b.from = '另一人'
    if (mode === 'topic') b.topicId = 't4'
    if (mode === 'label') {
      s.live.sources['另一个题目'] = s.live.sources[b.label]
      delete s.live.sources[b.label]
      b.label = '另一个题目'
    }
    assert.doesNotMatch(JSON.stringify(exits(s)), number, mode)
    withheld(s, number)
    const r = desk(s.save())
    withheld(r, number)
    r.say(commands[0])
    assert.ok(!r.live.spokenEdits?.length, mode)
    r.say('撤回上一句。')
    withheld(desk(r.save()), number)
    assert.equal(s.live.outline[0].valueReviewRefs, undefined)
  }
})

test('旧图和待核对的字幕在原有公开入口也要随撤回消失', () => {
  const f = desk()
  const { source, commands } = sequence(pairs[1])
  f.say(source)
  const b = f.live.outline[0]
  f.live.photos = { [b.label]: { src: image, anchor: b.points[1], caption: '旧图标记' } }
  const s = desk(f.save())
  assert.ok(JSON.stringify(projectStage(stageView(s.live), s.book).graph).includes(image))
  for (const command of commands) s.say(command)
  s.say('刚才那次更正是口误。')
  s.say('尚未校对的内容是85万元。', { checking: true })
  s.live.title = '尚未校对的内容是85万元'
  s.live.subtitle = pairs[1][0] + '为62万元'
  for (const current of [s, desk(s.save())]) {
    const plain = stageView(current.live)
    const frame = projectStage(plain, current.book)
    const views = [frame.graph, frame.fallback.photos, frame.fallback.title, frame.fallback.subtitle, exits(current)]
    for (const rows of [undefined, current.book.rows]) {
      const { photos, cover, records, outline } = legacyProjection(plain, rows).fallback
      views.push({ photos, cover, records, outline })
    }
    assert.doesNotMatch(JSON.stringify(views), /(?:16|23|36|47|58|62|85)万元|QUJDREU=|旧图标记|尚未校对/u)
  }
})

test('把原始首句改成没有对象的数值指令，不能当作独立报价导出', () => {
  const f = desk()
  const { source, commands } = sequence(pairs[1])
  f.say(source)
  const s = desk(f.save())
  s.revise(0, commands[0])
  assert.equal(s.live.records[0].text, commands[0])
  assert.equal(s.book.rows[0].revision, 2)
  assert.ok(!s.live.spokenEdits?.length)
  withheld(s, number)
  withheld(desk(s.save()), number)
})

test('没有凭据的旧档不能给后来同名的报价让位，独立新定稿仍可更正', () => {
  const f = desk()
  f.say('东岸采购预算为16万元。')
  for (const name of ['西岸', '东岸']) {
    const raw = f.save()
    delete raw.guardSources
    delete raw.engineV2
    const s = desk(canvasData(raw))
    s.say(name + '采购预算为28万元。')
    const frame = s.say(name + '采购预算更正为46万元。')
    if (name === '西岸') {
      assert.ok(titles(frame).includes('西岸采购预算为46万元'))
      assert.deepEqual(s.links('西岸采购预算为46万元'), [2, 1])
    } else {
      assert.ok(!s.live.spokenEdits?.length)
      assert.doesNotMatch(JSON.stringify([frame.graph, exits(s)]), /46万元/u)
    }
    s.say('东岸采购预算更正为83万元。')
    assert.doesNotMatch(JSON.stringify([s.frame.graph, exits(s)]), /83万元/u)
  }
  const now = desk()
  now.say('北岸运费为16万元。')
  now.live.saving = true
  assert.deepEqual(titles(now.say('北岸运费更正为32万元。')), ['北岸运费为32万元'])
})

test('同一张百分比图三次连改，撤回后画布规划和手机图都不能再出现旧刻度', () => {
  let s = desk(), plan, id
  for (const [index, n] of [16, 36, 47, 62].entries()) {
    const frame = s.say('西门完成率' + (index ? '更正为' : '为') + n + '%。')
    plan = planField(frame.graph, plan, null, {}, 100 * index)
    assert.ok(audienceMap({ infinite: plan }).nodes.some(p => p.label.endsWith(n + '%')))
    const marks = items(plan).filter(p => p.mark)
    assert.equal(marks.length, 1)
    id ??= marks[0].id
    assert.equal(marks[0].id, id)
    assert.deepEqual(marks[0].mark, { kind: 'percent', value: n })
    s = desk(s.save())
    assert.deepEqual(items(s.show()).filter(p => p.mark).map(p => p.mark.value), [n])
  }
  s.say('更正作废。')
  s.say('西门完成率更正为85%。', { captionCheck: true })
  for (const t of [s, desk(s.save())]) {
    withheld(t, /(?:16|36|47|62|85)%/u)
    plan = planField(t.frame.graph, plan, null, {}, 500)
    assert.deepEqual(items(plan).filter(p => p.mark), [])
    assert.doesNotMatch(JSON.stringify([plan.graph, audienceMap({ infinite: plan })]), /完成率|"kind":"percent"/u)
  }
})

test('隐私撤回在公开日志中是空行，后来进入复核或换词也不能恢复被撤数字', () => {
  const f = desk()
  const { source, commands } = sequence(pairs[0])
  for (const text of [source, ...commands]) f.say(text)
  for (const text of ['上一句别上屏。', '刚才那句撤回。', '上一句不要公开。']) {
    const s = desk(f.save())
    s.say(text)
    assert.equal(s.book.rows.at(-1).text, '')
    withheld(s, number)
    const before = desk(s.save())
    before.live.records.at(-1).text = '我需要核对一下资料。'
    withheld(before, number)
    s.live.records.at(-1).checking = true
    withheld(s, number)
    const current = desk(s.save())
    withheld(current, number)
    assert.equal(current.live.spokenEdits.at(-1).valueReview, true)
    assert.equal(current.live.records.at(-1).text, text)
    assert.deepEqual(titles(current.say(note + '。')), [note])
  }
})

test('同一讲者明确要求上一句不写入报告或不外传，旧份和指令都不再进入公共内容', () => {
  const f = desk()
  f.say('北区运费为16万元。')
  f.say('北区运费更正为32万元。')
  assert.ok(publicReport(f.live).rows.some(r => r.text.includes('32万元')))
  for (const text of ['上句话别写到报告里。', '刚才的数字不要写进纪要。', '别把上句话发给别人。',
    '请勿将上次的更正列入会议纪要。']) {
    const s = desk(f.save())
    s.say(text)
    for (const t of [s, desk(s.save())]) {
      withheld(t, /(?:16|32)万元|别写到|不要写进|发给别人|列入会议纪要/u)
      assert.equal(t.live.records.at(-1).text, text)
    }
  }
  for (const [text, fields] of [
    ['上句话别写到报告里。', { speaker: '来宾' }], ['上句话别写到报告里。', { partial: true }],
    ['“上一句别写进报告”是一个例子。'], ['下一句别写进报告。'], ['上句话别写进报告吗？'],
    ['这笔钱先撤回来。'],
  ]) {
    const s = desk(f.save())
    assert.ok(titles(s.say(text, fields)).includes('北区运费为32万元'), text)
    assert.ok(!s.live.spokenEdits[0].valueReview)
  }
})
