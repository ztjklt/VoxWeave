import test from 'node:test'
import assert from 'node:assert/strict'
import { legacyProjection, presenterSourceNotes } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'

test('待核说明只挂在本机当前原话上，既有更正选项和原始记录不变', () => {
  const rows = [
    { text: '第一条。', recorded: true }, { text: '第二条。', recorded: true },
    { text: '第三条。', recorded: true }, { text: '第四条。', recorded: true, private: true },
  ]
  const original = JSON.stringify(rows)
  const choices = { reason: '请选择正确的对象', choices: [{ label: '选项一' }] }
  const existing = new Map([[rows[2], choices]])
  const pending = new Map([[0, 'quotation'], [1, 'charge'], [2, 'charge'], [3, 'charge'], [4, 'charge']])
  const notes = presenterSourceNotes(rows, pending, existing)
  assert.equal(notes.size, 3)
  assert.ok(notes.get(rows[0]).reviewOnly && notes.get(rows[0]).reason.includes('转述'))
  assert.ok(notes.get(rows[1]).reviewOnly && notes.get(rows[1]).reason.includes('费用'))
  assert.equal(notes.get(rows[2]), choices)
  assert.equal(existing.size, 1)
  assert.equal(JSON.stringify(rows), original)
  assert.equal(presenterSourceNotes(rows, null, existing), existing)
  assert.equal(presenterSourceNotes(rows, null, null), null)
})

test('重新打开未核摘录只提示讲者，手工确认后的原提纲按既有规则处理', () => {
  const live = {
    id: 'notes', title: '现场摘录', speech: 'aliyun', writer: 'excerpt',
    records: [
      { text: '工作人员说排查结束。', recorded: true, at: '00:00', to: '00:03', speaker: '' },
      { text: '不用再次检查现场。', recorded: true, at: '00:04', to: '00:06', speaker: '' },
    ],
    outline: [{ label: '片段 1', from: '记录', points: ['不用再次检查现场'], pointSources: [1] }],
    sources: { '片段 1': [1] },
  }
  const v = legacyProjection(live)
  const notes = presenterSourceNotes(live.records, v.pendingClaims, null)
  assert.equal(notes.size, 1)
  assert.ok(notes.get(live.records[1]).reviewOnly)
  assert.equal(v.available(1), false)
  assert.ok(!JSON.stringify(publicReport(live)).includes('待核对'))
  const approved = legacyProjection({ ...live, corrected: true })
  assert.equal(presenterSourceNotes(live.records, approved.pendingClaims, null), null)
  assert.equal(approved.available(1), true)
})
