import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { legacyProjection, modelSource, presenterSourceNotes } from '../src/legacyPublication.js'

function sample() {
  const records = ['海湾访客改为54人。','西岸明天集中排练。']
    .map(text => ({ text, speaker: '丙', recorded: true }))
  const live = { id: 'voice-check', records, speech: 'whisper-speakers', writer: 'deepseek', title: '活动',
    outline: [{ topicId: 't1', label: '海湾访客', points: [records[0].text], pointSources: [0] }],
    sources: { 海湾访客: [0] } }
  const adapter = createShadow(live.id)
  adapter.sync(records)
  const check = () => {
    const view = legacyProjection(live, adapter.rows)
    return { outbound: modelSource(live, adapter.rows),
      notes: presenterSourceNotes(records, view.pendingClaims, new Map()), view }
  }
  return { live, adapter, records, check }
}
test('拟送原话与当前版本或署名不一致时隔离那一行，讲者仍能核对原件', () => {
  for (const fields of [{ text: '海湾访客改为63人。' }, { speaker: '丁' }]) {
    const { records, check } = sample()
    records[0] = { ...records[0], ...fields }
    const { outbound, notes, view } = check()
    assert.equal(outbound.available(0), false)
    assert.equal(outbound.available(1), true)
    assert.doesNotMatch(JSON.stringify([outbound, view.fallback]), /海湾|54人|63人/u)
    const issue = notes.get(records[0])
    assert.equal(issue?.reviewOnly, true)
    assert.doesNotMatch(issue.reason, /海湾|54人|63人|丙|丁/u)
    const other = records.map(r => ({ ...r }))
    assert.equal(presenterSourceNotes(other, view.pendingClaims, new Map()).size, 0)
    assert.ok(records[0].text.includes('海湾访客'))
  }
})
test('原件在当前版本中重新确认后恢复同场公开许可，私密和待核行依然不发', () => {
  const { records, check, adapter } = sample()
  records[0] = { ...records[0], text: '海湾访客改为63人。' }
  assert.equal(check().outbound.available(0), false)
  adapter.sync(records)
  const { outbound, notes } = check()
  assert.equal(outbound.available(0), true)
  assert.equal(notes.has(records[0]), false)
  for (const fields of [{ private: true }, { withdrawn: true }, { speakerReview: '请核对' }]) {
    records[0] = { ...records[0], ...fields }
    adapter.sync(records)
    assert.equal(check().outbound.available(0), false)
  }
})
