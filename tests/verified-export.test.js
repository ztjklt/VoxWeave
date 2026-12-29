import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { spokenRevision } from '../src/engine/spokenEdits.js'
import { legacyProjection, modelSource, publicImageTerm } from '../src/legacyPublication.js'
import { publicMap } from '../src/publicMap.js'
import { publicReport, transcriptTopics } from '../src/publicReport.js'
import { contextPayload } from '../src/asrSession.js'

const row = text => ({ text, speaker: '讲者甲', recorded: true })
function make() {
  const live = {
    id: 'active-example', writer: 'deepseek', speech: 'aliyun', title: '采购会',
    outline: [
      { topicId: 't1', label: '青峰', points: ['青峰采购31件'], pointSources: [0] },
      { topicId: 't2', label: '河湾', points: ['河湾采购31件'], pointSources: [1] },
    ],
    records: [row('青峰采购31件。'), row('河湾采购31件。')],
    sources: { 青峰: [0], 河湾: [1] },
    photos: { 青峰: { src: 'data:image/png;base64,TWFu', caption: '本机图片名' } },
    citations: { 青峰: { point: 0, name: '旧图片旁注' } },
  }
  const journal = createShadow(live.id)
  journal.sync(live.records)
  const revise = text => {
    const i = live.records.push(row(text)) - 1
    journal.sync(live.records)
    const change = spokenRevision(live, [i], journal.rows)
    assert.ok(change?.outline)
    Object.assign(live, change)
  }
  revise('河湾不变，青峰改成43件。')
  return { live, journal, revise }
}
function inspect(live, journal) {
  const before = structuredClone(live)
  const desk = legacyProjection(live, journal?.rows)
  const exits = [
    publicMap(desk.fallback, false), publicReport(live),
    modelSource(live), transcriptTopics(live), contextPayload(live),
  ].map(value => JSON.stringify(value))
  assert.deepEqual(live, before)
  return { desk, exits }
}

test('同值异主体更正后只恢复有据的现值与原题名，不恢复旧原文、旧图及权限', () => {
  const { live, journal, revise } = make()
  for (const [latest, source] of [['青峰采购43件', 2], ['青峰采购52件', 3]]) {
    if (source === 3) revise('青峰调整为52件。')
    const { desk, exits } = inspect(live, journal)
    for (const out of exits) {
      assert.ok(out.includes(latest) && out.includes('河湾采购31件'))
      assert.doesNotMatch(out, /青峰采购31件|本机图片名|旧图片旁注|active-example/u)
      if (source === 3) assert.doesNotMatch(out, /43件/u)
    }
    assert.equal(publicImageTerm(desk, '青峰'), false)
    assert.deepEqual(desk.fallback.sources.青峰, [source])
    assert.equal(modelSource(live).available(0), false)
    assert.equal(modelSource(live).available(source), true)
  }
})
test('旧版无版本绑定的自动更正保留本地原稿，不把过渡更正句当现值发送', () => {
  const { live, revise } = make()
  revise('青峰改为52件。')
  const copy = structuredClone(live)
  const { exits } = inspect(copy)
  for (const text of exits) assert.doesNotMatch(text, /青峰采购52件|青峰采购31件|43件/u)
  assert.ok(copy.records[2].text.includes('43件'))
  assert.equal(copy.outline[0].points[0], '青峰采购52件')
})
test('原句版本、主体、私密范围或场次改变时不能借标题继续发出已更正的大纲', () => {
  for (const change of [
    s => { s.id = 'elsewhere' },
    s => { s.spokenEdits[0].priorRevision++ },
    s => { s.spokenEdits[0].topicId = 't2' },
    s => { s.spokenEdits[0].manual = true },
    s => { s.outline[0].pointSources = [1] },
    s => { s.sources.青峰 = [1, 2] },
    s => { s.records[0].private = true },
    s => { s.records[1].withdrawn = true },
    s => { s.records[2].speakerReview = '待核' },
    s => { s.records[2].text = '有人说' + s.records[2].text },
    s => { s.records[0].text = '青峰采购12345件。' },
    s => { s.desk = { hideNames: true } },
  ]) {
    const { live, journal } = make()
    change(live)
    for (const out of inspect(live, journal).exits)
      assert.doesNotMatch(out, /青峰采购43件|青峰采购31件|12345件/u, change.toString())
  }
})
