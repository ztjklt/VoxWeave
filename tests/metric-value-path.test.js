import assert from 'node:assert/strict'
import test from 'node:test'
import { createShadow } from '../src/engine/adapters.js'
import { checkedOutline } from '../src/engine/claimChecks.js'
import { pointEvidence } from '../src/engine/evidence.js'
import { fastMetric, metricForPoint } from '../src/engine/metrics.js'
import { planField } from '../src/engine/plan.js'
import { projectStage, screenSources } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { convertsExactly, describeAmount, measures, readAmount, sameFact } from '../src/engine/spokenValues.js'
import { pairCorrectionSources } from '../src/engine/valueProjection.js'
import { snapshotFor, readSnapshot } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { stageView } from '../src/editorial.js'
import { legacyProjection, modelSource } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'
import { contextPayload } from '../src/asrSession.js'

// Artificial recorded finals. Keep the journal separate from the private
// records, as the ordinary excerpt path does. No provider or microphone.
function desk(speech = 'aliyun') {
  const live = {
    id: 'counter', title: '现场', speech, writer: 'excerpt', theme: 'ink',
    records: [], outline: [], sources: {},
  }
  const shadow = createShadow(live.id, () => 0)
  let projection, plan
  function say(text, flags) {
    const at = live.records.length
    const row = { recorded: true, speaker: '讲者甲', text, ...flags }
    live.records = [...live.records, row]
    shadow.sync(live.records)
    const next = recordedExcerpt(live, row, at, shadow.rows)
    if (!next.reason && !next.revisit) Object.assign(live, next)
    projection = projectStage(stageView(live), shadow, {}, projection)
    plan = planField(projection.graph, plan, null, {}, at * 50)
    const item = plan.graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
      .find(p => p.id === plan.targetId)
    const view = screenSources(live, shadow.rows)
    return { at, next, projection, plan, item, view }
  }
  return { live, shadow, say }
}

function accepted(text, point) {
  const { live, shadow, say } = desk()
  say(text)
  const start = text.indexOf(point)
  assert.ok(start >= 0)
  const outline = [{ label: '客流', points: [point] }]
  const audit = { accepted: [{ ref: 0, start, end: start + point.length }] }
  return checkedOutline({ ...live, outline: [] }, [0], { outline, audit }, shadow.rows, outline, new Set())
}

test('完整量词贯穿数值匹配、逐字证据与图表，不能以短单位冒充原话', () => {
  for (const unit of ['人', '人次', '万人', '万人次', '次', '千米', '千克', '万元']) {
    const text = '北段客流67' + unit
    assert.deepEqual(measures(text + '，另计18份。'), ['67' + unit, '18份'])
    assert.equal(readAmount(text)?.unit, unit)
  }
  for (const [unit, shortened] of [['人次', '人'], ['万人次', '万人']]) {
    const point = '北段客流67' + unit
    assert.equal(accepted(point + '。', point).length, 1)
    assert.equal(accepted(point + '。', '北段客流67' + shortened).length, 0)
    assert.equal(accepted('去年' + point + '。', point).length, 0)
    assert.equal(accepted('预计' + point + '。', point).length, 0)
    const pair = fastMetric({ text: '北段客流从49' + unit + '升至67' + unit + '，增加18' + unit })
    assert.deepEqual(pair?.mark, { kind: 'pair', a: 49, b: 67, unit })
    assert.deepEqual(metricForPoint(pair.label, pair.text)?.mark, pair.mark)
    assert.equal(fastMetric({ text: '北段客流从49' + unit + '升至67' + shortened }), null)
    assert.equal(fastMetric({ text: '北段客流从49' + unit + '升至67' + unit + '，增加18' + shortened }), null)
  }
  assert.ok(convertsExactly(readAmount('0.057万人次'), readAmount('570人次')))
  assert.equal(convertsExactly(readAmount('0.057万人次'), readAmount('570人')), false)
  assert.equal(convertsExactly(readAmount('0.057万人次'), readAmount('571人次')), false)
  assert.equal(sameFact(describeAmount('北段客流23人'), describeAmount('北段客流23人次')), false)
})

const west = '西廊流量从63人次升至92人次。'
const east = '东廊流量从63人次升至92人次。'
const correction = '更正为87人次。'
test('单值按主体、量词和时段分别绑定，交换顺序后仍可追到两次发言', () => {
  for (const [prefix, peer] of [
    ['西廊客流', '东廊客流52人次'], ['西廊客流', '西廊客流52人'],
    ['今年西廊客流', '去年西廊客流52人次'],
  ]) for (const ref of [0, 1]) {
    const { say, shadow } = desk()
    const facts = [peer]
    facts.splice(ref, 0, prefix + '52人次')
    for (const fact of facts) say(fact + '。')
    const { projection } = say(prefix + '改为68人次。')
    const entries = pointEvidence(projection, shadow.rows)
    assert.deepEqual(entries.find(x => x.label === prefix + '68人次')?.links,
      [{ index: 2, role: '更正' }, { index: ref, role: '原话' }])
    assert.deepEqual(entries.find(x => x.label === peer)?.links, [{ index: 1 - ref, role: '原话' }])
    assert.ok(!entries.some(x => x.label === facts[ref]))
  }
  const { say, live } = desk()
  say('西廊客流52人次。')
  say('东廊客流52人次。')
  const held = say('更正为68人次。')
  assert.equal(held.next.choices?.length, 2)
  assert.deepEqual(live.outline.flatMap(b => b.points), ['西廊客流52人次', '东廊客流52人次'])
  assert.equal(modelSource(live).available(2), false)
})

test('录音定稿的连续更正保持原卡、原主体和完整单位，三次旧差额都撤下', () => {
  const { live, shadow, say } = desk()
  say('先说入口安排。')
  const initial = say(west)
  assert.equal(initial.plan.nextAt, null)
  assert.equal(initial.item?.mark?.unit, '人次')
  assert.equal(initial.item.deltaLabel, '增加29人次')
  let last
  for (const n of [87, 81, 59]) {
    last = say('更正为' + n + '人次。')
    assert.equal(last.plan.targetId, initial.plan.targetId)
    assert.equal(last.plan.nextAt, null)
    assert.deepEqual(last.item.mark, { kind: 'pair', a: 63, b: n, unit: '人次' })
    assert.ok(last.next.revisit)
    assert.equal(modelSource(live, shadow.rows).available(last.at), false)
  }
  assert.equal(last.item.deltaLabel, '减少4人次')
  assert.doesNotMatch(JSON.stringify(last.plan.graph), /(?:92|87|81|29|24|18)人次|更正为/u)
  const proof = (session, rows) => pairCorrectionSources(session, rows, last.view, last.at)
  assert.deepEqual(proof(live, shadow.rows), [
    { index: 4, role: '更正' }, { index: 3, role: '前次更正' },
    { index: 2, role: '前次更正' }, { index: 1, role: '原话' },
  ])
  assert.equal(proof({ ...live, id: 'other' }, shadow.rows), undefined)
  assert.equal(proof(live, shadow.rows.map(r => ({ ...r }))), undefined)
  assert.equal(live.records[1].text, west)
  for (const out of [modelSource(live), contextPayload(live), legacyProjection(live).fallback, publicReport(live)])
    assert.doesNotMatch(JSON.stringify(out), /更正为|(?:92|87|81|59)人次/u)
  const saved = canvasData(structuredClone({ ...live, engineV2: snapshotFor(live, shadow) }))
  const reopened = createShadow(saved.id, () => 0)
  const snapshot = readSnapshot(saved, saved.engineV2)
  assert.ok(snapshot)
  reopened.sync(saved.records, [], { restoring: true, snapshot })
  const restored = screenSources(saved, reopened.rows)
  assert.deepEqual(pairCorrectionSources(saved, reopened.rows, restored, last.at), proof(live, shadow.rows))
  const graph = JSON.stringify(projectStage(stageView(saved), reopened).graph)
  assert.match(graph, /减少4人次/u)
  assert.doesNotMatch(graph, /(?:92|87|81|29|24|18)人次/u)
  assert.equal(modelSource(saved, reopened.rows).available(last.at), false)
  const removed = say('撤回上一句。')
  assert.doesNotMatch(JSON.stringify(removed.plan.graph), /(?:92|87|81|59)人次/u)
})

test('两张同值卡只按完整对象更新，误指、歧义及陈旧的图表标签都不能覆盖', () => {
  const { say } = desk('whisper')
  say(west)
  const second = say(east)
  const fixed = say('东廊流量修正为87人次。')
  assert.equal(fixed.plan.targetId, second.plan.targetId)
  assert.deepEqual([...fixed.view.metrics.values()].map(m => [m.label, m.mark.b]), [
    ['西廊流量', 92], ['东廊流量', 87],
  ])
  for (const text of [correction, '西廊流量修正为87人次。', '流量修正为87人次。']) {
    const d = desk()
    d.say(west)
    d.say(east)
    const held = d.say(text)
    assert.notEqual(held.view.choices?.get(2), 'local')
    assert.doesNotMatch(JSON.stringify(held.plan.graph), /87人次/u)
    assert.equal(modelSource(d.live, d.shadow.rows).available(2), false)
  }
  const left = fastMetric({ text: west }), right = fastMetric({ text: east })
  assert.equal(fastMetric({ text: correction }, { text: east }, right, left), null)
  assert.equal(metricForPoint(left.label, east), null)
  assert.equal(metricForPoint('西廊占比', '东廊占比72%'), null)
  assert.equal(metricForPoint('东廊占比', '东廊占比72%')?.mark.value, 72)
  const stale = { ...right, mark: { ...right.mark, a: 43 } }
  assert.equal(fastMetric({ text: correction }, { text: east }, stale), null)
})

test('来源过期、不同讲者、保留语气、缺失或冲突单位都不授权成对更新', () => {
  for (const [text, flags] of [
    [correction, { speaker: '讲者乙' }], [correction, { private: true }], [correction, { partial: true }],
    [correction, { provisional: true }], [correction, { imported: true }], [correction, { replayed: true }],
    ['更正为87人。'], ['更正为87。'], ['假如更正为87人次。'], ['据说更正为87人次。'], ['改：87人次。'],
  ]) {
    const { say } = desk()
    say(west)
    const out = say(text, flags)
    assert.notEqual(out.view.choices?.get(1), 'local')
    assert.equal(out.view.metrics.has(1), false)
  }
  const d = desk()
  d.say(west)
  const out = d.say(correction)
  d.live.records[0] = { ...d.live.records[0] }
  d.shadow.sync(d.live.records)
  assert.equal(pairCorrectionSources(d.live, d.shadow.rows, out.view, 1), undefined)
  assert.equal(screenSources(d.live, d.shadow.rows).metrics.has(1), false)
  const prior = { text: '冷却时间从90分钟升至2小时。' }
  assert.equal(fastMetric({ text: '更正为3。' }, prior, fastMetric(prior)), null)
})

test('跨单位时长只按明确说出的终值单位更正，首值保留原单位', () => {
  for (const [text, fix, caption, scale, difference] of [
    ['冷却时间从90分钟升至2小时。', '更正为1.25小时。', '从90分钟降至1.25小时', 75, '减少15分钟'],
    ['冷却时间从2小时降至90分钟。', '更正为135分钟。', '从2小时升至135分钟', 135, '增加15分钟'],
  ]) {
    const d = desk()
    const first = d.say(text)
    const next = d.say(fix)
    assert.equal(next.item?.id, first.item?.id)
    assert.equal(next.item?.text, caption)
    assert.equal(next.item?.mark?.b, scale)
    assert.equal(next.item?.deltaLabel, difference)
  }
  const { say } = desk()
  say('冷却时间从90分钟升至2小时。')
  assert.equal(say('更正为3分钟。').view.metrics.has(1), false)
})

test('量词、明确对象和更正均不授权五位数，模型、识别提示、纪要和图表保持空缺', () => {
  for (const value of ['53482', '５３４８２', '53 482', '53\u200b482', '53\ufe0f482', '５３٤８２']) {
    const text = '站台流量从47人次升至' + value + '人次。'
    assert.equal(fastMetric({ text }), null)
    assert.equal(metricForPoint('站台流量', text), null)
    for (const input of [text, '西廊流量更正为' + value + '人次。']) {
      const d = desk()
      d.say(west)
      const out = d.say(input)
      assert.equal(out.view.metrics.has(1), false)
      assert.equal(modelSource(d.live, d.shadow.rows).available(1), false)
      for (const exit of [modelSource(d.live), contextPayload(d.live), publicReport(d.live),
        legacyProjection(d.live).fallback, out.projection.graph])
        assert.doesNotMatch(JSON.stringify(exit).normalize('NFKC').replace(/[\s\p{Default_Ignorable_Code_Point}]/gu, ''),
          /53\p{Nd}82|站台流量/u)
    }
  }
})
