import assert from 'node:assert/strict'
import test from 'node:test'
import { createShadow } from '../src/engine/adapters.js'
import { spokenRevision } from '../src/engine/spokenEdits.js'
import { legacyProjection, modelSource, publicImageTerm } from '../src/legacyPublication.js'
import { publicReport, transcriptTopics } from '../src/publicReport.js'
import { contextPayload } from '../src/asrSession.js'

function sample({ text = '北湾库存18箱', quote = '北湾销售更正为47箱', speaker = '甲' } = {}) {
  const turn = text => ({ text: text + '。', speaker: '甲', recorded: true })
  const records = [turn('北湾销售26箱'), { ...turn(text), speaker }, turn('桃源销售26箱'), turn(quote)]
  const live = { id: 'detail-A', speech: 'aliyun', writer: 'deepseek', title: '现场记录',
    records, outline: [
      { topicId: 't1', label: '北湾', points: ['北湾销售26箱'], pointSources: [0] },
      { topicId: 't2', label: '桃源', points: ['桃源销售26箱'], pointSources: [2] },
    ], sources: { 北湾: [0], 桃源: [2] } }
  const journal = createShadow(live.id)
  journal.sync(records)
  const revision = spokenRevision(live, [3], journal.rows)
  assert.equal(revision?.spokenEdits?.length, 1)
  Object.assign(live, revision)
  const b = live.outline[0]
  b.points.push('北湾库存18箱')
  b.pointSources.push(1)
  live.sources.北湾.push(1)
  live.photos = { 北湾: { src: 'asset-private', note: 'speaker-note' } }
  function expose() {
    const legacy = legacyProjection(live, journal.rows)
    return { legacy, fields: [legacy.fallback.outline, publicReport(live).outline, modelSource(live).outline,
      transcriptTopics(live), contextPayload(live).outline].map(o => JSON.stringify(o)) }
  }
  return { b, live, journal, expose, turn }
}
function check(t, expected) {
  const { legacy, fields } = t.expose()
  for (const out of fields) {
    assert.equal(out.includes('北湾库存18箱'), expected, out)
    assert.doesNotMatch(out, /北湾销售26箱|北湾销售47箱|asset-private|speaker-note/u)
  }
  if (!expected) return
  const reduced = legacy.fallback.outline.find(b => b.topicId === 't1')
  assert.deepEqual(reduced.points, ['北湾库存18箱'])
  assert.deepEqual(reduced.pointSources, [1])
  assert.deepEqual(legacy.fallback.sources.北湾, [1])
  assert.equal(publicImageTerm(legacy, '北湾'), false)
  assert.deepEqual(legacy.fallback.photos, {})
  assert.doesNotMatch(JSON.stringify(legacy.fallback.spokenEdits || []), /北湾销售/u)
  assert.equal(t.live.outline[0].points.length, 2)
}

test('同题某项改口后仅保留独立可证的原话，旧更正、图片和来源均不外带', () => {
  const t = sample()
  check(t, true)
  t.b.pointSources[0] = 2
  check(t, true)
  assert.ok(t.live.photos.北湾)
})
test('同题真值需独立原句、明确属性、当前来源、相同说话人与场次', () => {
  for (const text of ['据说北湾库存18箱', '北湾库存18箱尚未确认', '北湾库存18箱吗', '桃源库存18箱'])
    check(sample({ text }), false)
  check(sample({ speaker: '丙' }), false)
  for (const alter of [
    t => { t.live.id = 'detail-B' },
    t => { t.b.pointSources[1] = 0 },
    t => { t.live.sources.北湾 = [0, 3] },
    t => { t.live.hideNames = true },
    t => { t.live.needsReview = true },
    t => { t.live.summaryReview = true },
    t => { t.live.outline.push({ topicId: 't3', label: '北湾', points: ['尚待核实'], pointSources: [2] }) },
    t => { t.live.outline.push({ topicId: 't1', label: '重复', points: ['尚待核实'], pointSources: [2] }) },
    t => { t.live.spokenEdits[0].sourceId = 'r1' },
    t => { t.live.spokenEdits[0].manual = true },
    t => { t.live.spokenEdits = structuredClone(t.live.spokenEdits) },
    t => { t.live.records[1].text = '北湾库存17箱。' },
    t => { t.live.records.push(t.turn('北湾库存52箱')); t.journal.sync(t.live.records) },
  ]) {
    const t = sample()
    alter(t)
    check(t, false)
  }
})
test('原句或改口过期时，不复用兄弟项的保留权限', () => {
  for (const i of [0, 1, 3]) for (const field of ['speakerReview', 'private', 'imported', 'replayed', 'withdrawn',
    'partial', 'provisional', 'draft', 'review', 'captionCheck']) {
    const t = sample()
    t.live.records[i][field] = true
    check(t, false)
  }
  const t = sample()
  check(t, true)
  t.live.records[1].private = true
  check(t, false)
})
