import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { spokenRevision } from '../src/engine/spokenEdits.js'
import { readSnapshot, snapshotFor } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { publicMap } from '../src/publicMap.js'
import { legacyProjection, modelSource, publicImageTerm } from '../src/legacyPublication.js'
import { publicReport, transcriptTopics } from '../src/publicReport.js'
import { contextPayload } from '../src/asrSession.js'

function saved(order, amend) {
  const state = {
    id: 'pair-example', title: '交流', writer: 'deepseek', speech: 'aliyun',
    records: [
      '汀兰里程2.7公里', '竹海里程2.7公里', order ? '竹海不变，汀兰改为3.2公里' : '汀兰改为3.2公里，竹海不变',
    ].map(text => ({ recorded: true, speaker: '讲者乙', text: text + '。' })),
    outline: [
      { topicId: 't1', label: '汀兰', points: ['汀兰里程2.7公里'], pointSources: [0] },
      { topicId: 't2', label: '竹海', points: ['竹海里程2.7公里'], pointSources: [1] },
    ],
    sources: { 汀兰: [0], 竹海: [1] },
    photos: { 竹海: { caption: '本机相册备注', src: 'data:image/png;base64,b2xk' } },
  }
  const original = createShadow(state.id)
  original.sync(state.records)
  Object.assign(state, spokenRevision(state, [2], original.rows))
  state.records.push({ recorded: true, speaker: '讲者乙', text: '周末验收。' })
  state.spokenEdits.push({
    editSession: state.id, kind: 'value', topicId: 't1', slot: 1, version: 2,
    at: 3, priorRef: 1, pointId: 't1/0',
  })
  amend?.(state)
  const current = createShadow(state.id)
  current.sync(state.records)
  const live = canvasData(structuredClone({ ...state, engineV2: snapshotFor(state, current) }))
  const journal = createShadow(live.id)
  journal.sync(live.records, [], { restoring: true, snapshot: readSnapshot(live, live.engineV2) })
  return { live, journal }
}

function check({ live, journal }, visible) {
  const before = structuredClone(live)
  const view = legacyProjection(live, journal.rows)
  const outputs = [
    publicMap(view.fallback, false), publicReport(live).outline, modelSource(live).outline,
    contextPayload(live).outline, transcriptTopics(live),
  ]
  for (const exit of outputs) {
    const text = JSON.stringify(exit)
    assert.equal(text.includes('竹海里程2.7公里'), visible)
    assert.doesNotMatch(text, /汀兰里程|本机相册备注|pair-example|editSession/u)
  }
  assert.equal(publicImageTerm(view, '竹海'), false)
  assert.equal(view.allowed('竹海'), false)
  if (visible) {
    assert.deepEqual(view.fallback.sources.竹海, [1])
    assert.equal(view.fallback.sources.汀兰, undefined)
    assert.deepEqual([0, 1, 2].map(view.available), [false, true, false])
  }
  assert.deepEqual(live, before)
}

test('只留有独立完整原文的未改项目，短名仍不授权搜图', () => {
  for (const order of [false, true]) {
    const sample = saved(order)
    check(sample, true)
    check(sample, true)
  }
})
test('同名、异场、过期、私有或后续归属不确定时，不能补回短题名', () => {
  for (const amend of [
    s => { s.id = 'another-session' },
    s => { delete s.spokenEdits[0].editSession },
    s => { s.spokenEdits[1].editSession = 'earlier-session' },
    s => { s.spokenEdits[0].sourceId = 'r21' },
    s => { s.spokenEdits[1].topicId = 't2' },
    s => { s.spokenEdits[1].before = s.outline[1].points[0] },
    s => { s.outline.push({ ...s.outline[1], topicId: 't3' }) },
    s => { s.outline[1].pointSources = [0] },
    s => { s.outline[1].private = true },
    s => { s.records[1].withdrawn = true },
    s => { s.records[1].speakerReview = true },
    s => { s.records[1].speaker = '另一人' },
    s => { s.records[1].private = true },
    s => { s.records[3].text = '竹 海还有变更。' },
    s => { s.records[3].text = '后面的数字有误。' },
    s => { s.records[3].text = '后面那笔改为十七公里。' },
  ]) check(saved(true, amend), false)
})
test('以相同文字重新修订后，不可由打开时的旧上下文复活', () => {
  for (const i of [0, 1, 2]) {
    const sample = saved(false)
    check(sample, true)
    sample.live.records[i] = { ...sample.live.records[i] }
    sample.journal.sync(sample.live.records)
    check(sample, false)
  }
})
