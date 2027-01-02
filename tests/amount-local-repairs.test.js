import test from 'node:test'
import assert from 'node:assert/strict'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { pointEvidence } from '../src/engine/evidence.js'
import { projectStage } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { currentPoints } from '../src/engine/spokenEdits.js'
import { readSnapshot, snapshotFor } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { legacyProjection, modelSource } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'
import { contextPayload } from '../src/asrSession.js'
import { liveMarkdown } from '../src/live.js'

function session(saved) {
  const live = saved || { id: 'local-repairs', speech: 'whisper-speakers', writer: 'excerpt',
    theme: 'ink', title: '现场', records: [], outline: [], sources: {} }
  const journal = createShadow(live.id)
  if (saved) journal.sync(live.records, [], { restoring: true, snapshot: readSnapshot(live, live.engineV2) })
  let frame
  const project = () => {
    frame = projectStage(stageView(live), journal, { editorProjection: legacyProjection }, frame)
    return frame.graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
  }
  const say = (text, extra = {}) => {
    const row = { text, recorded: true, speaker: '主讲', ...extra }
    const records = [...live.records, row], at = records.length - 1
    journal.sync(records)
    const early = modelSource({ ...live, records }, journal.rows).available(at)
    const change = recordedExcerpt(live, row, at, journal.rows)
    Object.assign(live, { records, outline: change.outline, sources: change.sources })
    if (change.spokenEdits) live.spokenEdits = change.spokenEdits
    const cards = project()
    return { ...change, early, cards, texts: cards.map(c => c.text) }
  }
  const withheld = (at, pattern) => {
    for (const rows of [undefined, journal.rows]) {
      for (const exit of [modelSource(live, rows), legacyProjection(live, rows)]) {
        assert.equal(exit.available(at), false)
        const { records, outline } = exit.fallback || exit
        assert.doesNotMatch(JSON.stringify([records.map(r => r.text), outline]), pattern)
      }
    }
    assert.ok(!publicReport(live).indices.includes(at))
    for (const out of [publicReport(live), contextPayload(live), liveMarkdown(live)])
      assert.doesNotMatch(JSON.stringify(out), pattern)
  }
  return { live, journal, say, project, withheld,
    links: text => pointEvidence(frame, journal.rows).find(p => p.label === text)?.links.map(l => l.index),
    save: () => canvasData(structuredClone({ ...live, engineV2: snapshotFor(live, journal, [], [], frame) })) }
}

test('a retrospective correction repeats the full action and literal unit, leaving the other point untouched', () => {
  for (const [name, other, unit] of [
    ['西岭寄', '南桥捐', '箱'], ['Old Town买', 'New Town卖', '本'], ['托运花', '邮寄花', '块钱'],
  ]) {
    const s = session(), first = name + '了31' + unit, peer = other + '了31' + unit
    s.say(first + '。')
    const before = s.say(peer + '。')
    const r = s.say(name + '纠正为47' + unit + '。')
    assert.equal(r.early, false)
    assert.deepEqual(r.texts, [name + '了47' + unit, peer])
    assert.deepEqual(r.cards.map(c => c.id), before.cards.map(c => c.id))
    assert.deepEqual(s.links(r.texts[0]), [2, 0])
    assert.equal(s.live.records[0].text, first + '。')
    const reopened = session(s.save())
    assert.deepEqual(reopened.project().map(c => c.text), r.texts)
    for (const t of [s, reopened]) t.withheld(2, /47/u)
    assert.deepEqual(s.say('刚才提到' + first + '。').texts, r.texts)
    assert.deepEqual(currentPoints(s.live, [{ label: '迟到', points: [first, peer] }])[0].points, [peer])
  }
})

test('repeated explicit counts retain their unit and source across a separate cue and two more revisions', () => {
  for (const unit of ['幅', '枚', '封']) {
    const s = session()
    s.say('春季入藏数量为17' + unit + '。')
    const peer = '冬季入藏数量为17' + unit
    s.say(peer + '。', { speaker: '另一位' })
    s.say('我更正一下。')
    const split = s.say('春季入藏数量29' + unit + '。')
    assert.equal(split.early, false)
    assert.deepEqual(split.texts, ['春季入藏数量为29' + unit, peer])
    s.say('春季入藏数量修正为34' + unit + '。')
    const result = s.say('春季入藏数量更正为42' + unit + '。')
    assert.deepEqual(result.texts, ['春季入藏数量为42' + unit, peer])
    assert.deepEqual(s.links(result.texts[0]), [5, 4, 3, 2, 0])
    const copy = session(s.save())
    assert.deepEqual(copy.project().map(c => c.text), result.texts)
    for (const t of [s, copy]) for (const i of [3,4,5]) t.withheld(i, /29|34|42/u)
  }
})

test('a completed action cannot silently select a similarly named point or a withdrawn source', () => {
  const a = '北路收了13件。', b = '北路收为19件。'
  for (const [first, second, extra] of [[a,b], [b,a], [a,a], [a,a,{private:true}], [a,b,{withdrawn:true}]]) {
    const s = session()
    s.say(first)
    s.say(second, extra)
    const r = s.say('北路收更正为25件。')
    assert.ok(!r.spokenEdits)
    assert.ok(!r.texts.some(text => text.includes('25件')))
    s.withheld(2, /25件/u)
  }
  for (const [old, command] of [
    ['树林知了19只','树林知更正为23只'], ['南楼订了19张','南楼更正为23张'],
    ['摊位交了19份','摊位交更正为23'], ['摊位交了19份','摊位交更正为23件'],
    ['摊位交了19份','摊位交从18份更正为23份'], ['摊位交了19份','摊位交更正为1,230份'],
    ['摊位交了19份','如果摊位交更正为23份'], ['摊位交了19份','摊位交更正为23份吗？'],
    ['摊位交了19份','摊位交更正为23份，先别动'], ['摊位交了19份','摊位交更正为23份，另一项改为'],
    ['南区展览数量为19幅','南区展览数量更正为23封'], ['南区展览数量为19幅','数量更正为23幅'],
    ['南区展览数量为19幅','南区展览数量更正为-23幅'], ['南区展览数量为19幅','南区展览数量更正为23100幅'],
    ['南区展览数量为19幅','南区展览数量更正为23.5幅'], ['场地净额为-19元','场地净额更正为23元'],
    ['场地净额为-19元','场地净额更正为+23'], ['温室实测为-19℃','温室实测更正为23℃'],
  ]) {
    const s = session()
    s.say(old + '。')
    const result = s.say(command + '。')
    assert.ok(!result.spokenEdits, command)
    assert.equal(modelSource(s.live).available(1), false, command)
  }
})

test('speaker, journal and archive changes cannot authorize a restricted repair', () => {
  const original = '春季入藏数量为17枚。', change = '春季入藏数量更正为26枚。'
  for (const flags of [{ speaker: '乙' }, { private: true }, { withdrawn: true }, { speakerReview: 'uncertain' },
    { draft: true }, { imported: true }, { replayed: true }, { hidden: true }, { unverified: true }]) {
    for (const prior of [false, true]) {
      const s = session()
      s.say(original, prior ? flags : {})
      const r = s.say(change, prior ? {} : flags)
      assert.ok(!r.spokenEdits, JSON.stringify([prior, flags]))
    }
  }
  for (const speaker of ['', ' ', '\u200b']) {
    const s = session()
    s.say(original, { speaker })
    assert.ok(!s.say(change, { speaker }).spokenEdits)
  }
  const s = session()
  s.say(original)
  s.say(change)
  assert.deepEqual(s.say('春季入藏数量更正为33枚。').texts, ['春季入藏数量为33枚'])
  for (const mutate of [
    v => { v.id = 'elsewhere' }, v => { v.records[0].private = true },
    v => { v.records[1].speaker = '另一位' }, v => { v.records[1].withdrawn = true },
    v => { v.records[0].text = '春季入藏数量为18枚。' }, v => { v.spokenEdits[0].sourceId = 'r99' },
    v => { v.spokenEdits[1].slot++ }, v => { v.spokenEdits[0].unit = '元' },
    v => { delete v.spokenEdits[0].localRepair }, v => { delete v.engineV2 },
    v => { v.writer = 'deepseek' }, v => { v.speech = 'aliyun' },
  ]) {
    const copy = s.save()
    mutate(copy)
    const t = session(copy)
    assert.doesNotMatch(JSON.stringify(t.project()), /26枚|33枚/u, String(mutate))
    t.withheld(2, /26枚|33枚/u)
  }
})

test('a restored canvas can continue a verified repair without first opening a report', () => {
  const s = session()
  s.say('春季入藏数量为17枚。')
  s.say('春季入藏数量更正为26枚。')
  const saved = s.save()
  const journal = createShadow(saved.id)
  journal.sync(saved.records, [], { restoring: true, snapshot: readSnapshot(saved, saved.engineV2) })
  const frame = projectStage(stageView(saved), journal)
  assert.match(JSON.stringify(frame.graph), /26枚/u)
  const record = { text: '春季入藏数量更正为39枚。', recorded: true, speaker: '主讲' }
  const records = [...saved.records, record]
  journal.sync(records)
  const step = recordedExcerpt(saved, record, 2, journal.rows)
  const live = { ...saved, records, ...step }
  const next = projectStage(stageView(live), journal, {}, frame)
  assert.match(JSON.stringify(next.graph), /39枚/u)
  assert.doesNotMatch(JSON.stringify(next.graph), /17枚|26枚/u)
  assert.equal(modelSource(live).available(2), false)
  records[0] = { ...records[0] }
  journal.sync(records)
  assert.doesNotMatch(JSON.stringify(projectStage(stageView(live), journal).graph), /39枚/u)
})

test('one superseded member retires a whole instruction at transcript exits without hiding the other card', () => {
  for (const reverse of [false, true]) {
    const s = session()
    s.say('南库支出为19元。')
    const old = s.say('北库支出为19元。')
    const parts = ['南库支出更正为27元','北库支出更正为35元']
    const command = (reverse ? parts.reverse() : parts).join('，') + '。'
    assert.deepEqual(s.say(command).texts, ['南库支出为27元','北库支出为35元'])
    const half = s.say('北库支出更正为46元。')
    assert.deepEqual(half.texts, ['南库支出为27元','北库支出为46元'])
    assert.deepEqual(half.cards.map(c => c.id), old.cards.map(c => c.id))
    assert.deepEqual(s.links(half.texts[0]), [2, 0])
    assert.deepEqual(s.links(half.texts[1]), [3, 2, 1])
    for (const t of [s, session(s.save())]) {
      t.withheld(2, /35元/u)
      assert.deepEqual(t.project().map(c => c.text), half.texts)
      assert.equal(t.live.records[2].text, command)
      const later = t.say('北库支出更正为51元，南库支出更正为62元。')
      assert.deepEqual(later.texts, ['南库支出为62元','北库支出为51元'])
      t.withheld(2, /27元|35元|46元/u)
      t.withheld(3, /27元|35元|46元/u)
      const echo = '南库支出为27元，北库支出为35元'
      assert.deepEqual(t.say(echo + '。').texts, later.texts)
      assert.deepEqual(currentPoints(t.live, [{ label: '迟到', points: [echo] }]), [])
      t.withheld(5, /27元|35元|46元/u)
    }
  }
})

test('a repeated peer remains part of the atomic evidence, without duplicating either point', () => {
  for (const reverse of [false, true]) {
    const s = session()
    s.say('港区租金为16元。')
    s.say('林区租金为16元。')
    const changed = s.say('林区租金更正为29元，港区租金更正为23元。')
    const parts = ['港区租金更正为33元', '林区租金更正为29元']
    const r = s.say((reverse ? parts.reverse() : parts).join('，') + '。')
    assert.deepEqual(r.texts, ['港区租金为33元', '林区租金为29元'])
    assert.deepEqual(r.cards.map(c => c.id), changed.cards.map(c => c.id))
    assert.deepEqual(s.links(r.texts[1]), [3,2,1])
    s.withheld(2, /23元/u)
    const copy = session(s.save())
    assert.deepEqual(copy.project().map(c => c.text), r.texts)
    assert.deepEqual(copy.say('林区租金更正为47元。').texts, ['港区租金为33元','林区租金为47元'])
    copy.withheld(3, /23元|29元/u)
    const altered = s.save()
    altered.records[1].private = true
    assert.doesNotMatch(JSON.stringify(session(altered).project()), /23元|29元|33元/u)
  }
})

test('two count or action repairs can reverse order three times, never publishing the local instruction', () => {
  for (const [a, b, suffix, unit] of [['东区入库数量','西区入库数量','为','封'], ['东区卖','西区卖','了','件']]) {
    const s = session()
    const values = (x, y) => [a + suffix + x + unit, b + suffix + y + unit]
    const [first, peer] = values(12,12)
    s.say(first + '。')
    const start = s.say(peer + '。')
    for (const [i, x, y] of [[0,23,24], [1,43,44], [2,53,54]]) {
      const parts = [a + '更正为' + x + unit, b + '更正为' + y + unit]
      const r = s.say((i % 2 ? parts.reverse() : parts).join('，') + '。')
      assert.deepEqual(r.texts, values(x, y))
      assert.deepEqual(r.cards.map(c => c.id), start.cards.map(c => c.id))
      assert.equal(r.early, false)
      s.withheld(i + 2, /(?:23|24|43|44|53|54)[件封]/u)
      assert.deepEqual(session(s.save()).project().map(c => c.text), r.texts)
    }
    assert.deepEqual(s.links(values(53,54)[0]), [4,3,2,0])
    assert.deepEqual(s.links(values(53,54)[1]), [4,3,2,1])
    assert.deepEqual(s.say(a + '更正为61' + unit + '，' + b + '更正为72吨。').texts, values(53,54))
    assert.equal(s.live.spokenEdits.length, 6)
    const altered = s.save()
    altered.spokenEdits.splice(3,1)
    assert.doesNotMatch(JSON.stringify(session(altered).project()), /(?:23|24|43|44|53|54)[件封]/u)
  }
})

test('a repeated amount written differently keeps its actual spelling, and a missing sign holds both', () => {
  for (const [original, repeat] of [['十六件','16件'], ['＋16件','+16件'], ['负十六件','-16件']]) {
    const s = session()
    s.say('东部订单为' + original + '。')
    s.say('西部订单为19件。')
    const r = s.say('东部订单更正为' + repeat + '，西部订单更正为36件。')
    assert.deepEqual(r.texts, ['东部订单为' + original, '西部订单为36件'])
    assert.deepEqual(session(s.save()).project().map(c => c.text), r.texts)
    s.withheld(2, /36件/u)
  }
  for (const incomplete of ['16件', '+16', '16', '-16元']) {
    const s = session()
    s.say('东部变化为-16件。')
    s.say('西部变化为+19件。')
    const r = s.say('东部变化更正为' + incomplete + '，西部变化更正为+36件。')
    assert.ok(!r.spokenEdits)
    assert.deepEqual(r.texts, ['东部变化为-16件', '西部变化为+19件'])
    s.withheld(2, /36件/u)
  }
})

test('a verified full predicate may intervene, while a retraction or disavowal invalidates a local repair', () => {
  for (const next of ['那只是个例子。', '刚才那次更正是错误示范。', '取消这次修改。', '撤回上一句。']) {
    const s = session()
    s.say('港口运了13箱。')
    s.say('港口运更正为21箱。')
    s.say('港口运了更正为25箱。')
    assert.deepEqual(s.say('港口运更正为32箱。').texts, ['港口运了32箱'])
    assert.doesNotMatch(JSON.stringify(s.say(next).cards), /13箱|21箱|25箱|32箱/u)
    s.withheld(3, /13箱|21箱|25箱|32箱/u)
    assert.doesNotMatch(JSON.stringify(session(s.save()).project()), /13箱|21箱|25箱|32箱/u)
  }
})

test('a pronoun, a possible example or multiple owners cannot identify a completed action', () => {
  for (const name of ['那个', '他们', '有人', '某人', '谁来', '他会', '猜测甲方', '原话甲方', '上组',
    '第一项', '两个小组各', '甲方和乙方', '一个组', '本次', '甲方或乙方']) {
    const s = session()
    s.say(name + '交了16件。')
    const result = s.say(name + '交更正为21件。')
    assert.ok(!result.spokenEdits, name)
    assert.equal(result.early, false)
    s.withheld(1, /21件/u)
  }
})

test('changing the slot and point id together cannot move a repair to a sibling', () => {
  const s = session()
  s.say('北区交了19件。')
  s.say('西区交了19件。')
  assert.deepEqual(s.say('北区交更正为26件。').texts, ['北区交了26件','西区交了19件'])
  for (const mutate of [
    v => { const e = v.spokenEdits[0]; e.slot = 1; e.pointId = e.topicId + '/1' },
    v => { v.outline[0].pointSources.reverse() },
  ]) {
    const copy = s.save()
    mutate(copy)
    const t = session(copy)
    assert.doesNotMatch(JSON.stringify(t.project()), /26件/u)
    t.withheld(2, /26件/u)
  }
})

test('a delayed outline cannot republish the retired clause of a two-target instruction', () => {
  const s = session()
  s.say('南路租金为19元。')
  s.say('北路租金为18元。')
  const a = '南路租金更正为25元', b = '北路租金更正为35元'
  s.say(a + '，' + b + '。')
  const changed = s.say('北路租金更正为57元。')
  const next = '下月北路租金为35元'
  for (const stale of [b, a + '，' + b, b + '，' + a, '刚才提到' + b, '原话' + b, '北路租金为35元']) {
    assert.deepEqual(currentPoints(s.live, [{ label: stale, points: [next] }]), [])
    const delayed = [{ label: '补录', points: [stale, next], pointSources: [2, 4] }]
    assert.deepEqual(currentPoints(s.live, delayed), [{ label: '补录', points: [next], pointSources: [4] }])
  }
  assert.deepEqual(s.say('刚才提到' + b + '。').texts, changed.texts)
  s.withheld(4, /35元/u)
  // Only a new explicit correction may reinstate an earlier number.
  const fresh = s.say('北路租金修正为35元。')
  assert.deepEqual(fresh.texts, ['南路租金为25元', '北路租金为35元'])
  assert.deepEqual(s.links(fresh.texts[1]), [5, 3, 2, 1])
})
