import test from 'node:test'
import assert from 'node:assert/strict'
import { canvasBackup, readCanvasBackup } from '../src/backupFile.js'
import { liveBudget, reserveLive } from '../src/liveBudget.js'
import { mockCredential } from './fixtures/privacy.js'

const entry = {
  id: 'unique',
  title: '备份示范',
  speech: 'whisper-speakers',
  writer: 'deepseek',
  outline: [{ label: '甲', points: ['修订结果'] }],
  sources: { 甲: [0] },
  records: [{ id: 'evidence', at: '00:11', text: '修订结果', heard: '先前原话' }],
  corrected: true,
  pendingBatches: [[0]],
  positions: { 'evidence': { x: 11, y: -8 } },
  desk: { notes: '这是本机专用的私密备注' },
  writingBudget: reserveLive(liveBudget(25), 'outline'),
  recordNow: true,
  autoArt: true,
  artGrant: { provider:'gemini' },
  canvasFill: { photos:true },
  apiKey: mockCredential(),
}
const example = 'a sample password entirely for testing'
test('private backup restores an independent inert copy with the confirmed contents and paid count', async () => {
  const file = await canvasBackup(entry, example)
  assert.equal((await file.text()).includes(entry.desk.notes), false)
  const a = await readCanvasBackup(file, example)
  const b = await readCanvasBackup(file, example)
  assert.notEqual(a.id, b.id)
  assert.notEqual(a.id, entry.id)
  for (const key of ['records', 'positions', 'sources', 'outline', 'corrected', 'pendingBatches'])
    assert.deepEqual(a[key], entry[key])
  assert.equal(a.desk.notes, entry.desk.notes)
  assert.equal(a.autoArt, false)
  assert.equal(a.writingBudget.paused, true)
  assert.equal(a.writingBudget.counts.outline, 1)
  for (const k of ['canvasFill', 'artGrant', 'apiKey', 'recordNow']) assert.equal(a[k], undefined)
})
test('failure is explicit and never becomes a new empty canvas', async () => {
  const file = await canvasBackup(entry, example)
  await assert.rejects(readCanvasBackup(file, 'incorrect test input'), /口令/)
  await assert.rejects(readCanvasBackup(file.slice(0, file.size - 40), example), /现有画布未更改/)
  await assert.rejects(readCanvasBackup(new Blob(['ordinary file']), example), /现有画布未更改/)
  await assert.rejects(canvasBackup(entry, '  '), /口令/)
  await assert.rejects(canvasBackup({ ...entry, records: [null] }, example), /不完整/)
})
