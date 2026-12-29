import assert from 'node:assert/strict'
import test from 'node:test'
import { currentReport, reportSource } from '../src/ai.js'
import { liveMarkdown } from '../src/live.js'
import { canvasData } from '../src/sessions.js'
import { topicStructure } from '../src/topicFlow.js'
import { minutes } from '../server/minutes.js'

const spoken = { text: '在老街搭一个雨棚。', speaker: '发言人甲', at: '01:42' }
const review = { text: '留给复听的山谷', at: '01:33', to: '01:45' }
const title = '老街散步'
const outline = [{ label: '老街', points: ['在老街搭一个雨棚'] }]
const session = {
  id: 'private-notebook', title, records: [spoken], outline, sources: { 老街: [0] },
  reviews: [review], desk: { notes: '迷雾山花', ideas: [] },
}

for (const flag of ['private', 'withdrawn', 'partial', 'draft', 'provisional', 'speakerReview',
  'captionCheck', 'gapReview', 'repair', 'final']) {
  test('local ' + flag + ' stays out of public minutes and model output', async t => {
    const restricted = { text: '绿茶南街', speaker: '枫叶', [flag]: flag !== 'final' }
    const input = {
      ...session, records: [restricted, spoken],
      outline: [...outline, { label: '南街', points: [restricted.text] }],
      sources: { 南街: [0], 老街: [1] }, subtitle: restricted.text,
      coverSource: { title: restricted.text, license: 'CC0', source: 'https://example.com/' },
    }
    const safe = reportSource(input)
    assert.deepEqual(safe.rows, [spoken])
    assert.deepEqual(safe.indices, [1])
    const md = liveMarkdown(input)
    assert.match(md, /雨棚/)
    assert.doesNotMatch(JSON.stringify(safe) + md, /绿茶|南街|山谷|迷雾|枫叶/)
    const archive = canvasData(input)
    assert.deepEqual(archive.records, input.records)
    assert.deepEqual(archive.reviews, input.reviews)
    assert.equal(archive.desk.notes, input.desk.notes)
    let sent = false
    t.mock.method(globalThis, 'fetch', async () => { sent = true })
    await assert.rejects(minutes({}, { title, records: input.records }), /待核/)
    assert.equal(sent, false)
  })
}

test('withdrawing the only record never turns its remaining outline into a public speech', () => {
  for (const records of [[{ ...spoken, withdrawn: true }], [spoken, { text: '撤回上一句。' }]]) {
    const input = { ...session, records, title: '雨棚', subtitle: '在老街搭一个雨棚' }
    assert.deepEqual(reportSource(input).rows, [])
    assert.doesNotMatch(liveMarkdown(input), /雨棚|撤回|山谷/)
  }
})

test('explicit public manual outline remains available, restricted and pending branches stay local', () => {
  const input = { title, records: [], outline: [...outline,
    { label: '落叶', points: ['银杏树'], private: true },
    { label: '夏雨', points: ['保密安排'] },
  ] }
  assert.equal(reportSource(input).rows.length, 1)
  assert.match(liveMarkdown(input), /老街搭/)
  assert.doesNotMatch(liveMarkdown(input), /银杏|落叶|夏雨|保密/)
  assert.equal(reportSource({ ...input, needsReview: true }).rows.length, 0)
})

test('hidden attributions do not reappear via speaker fields or old bylines', () => {
  const input = { ...session, desk: { hideNames: true }, records: [{ ...spoken, speaker: '叶芷' }],
    outline: [{ label: '叶芷·1', from: '叶芷', points: ['在老街搭一个雨棚'] }] }
  assert.equal(reportSource(input).rows[0].speaker, '')
  assert.doesNotMatch(liveMarkdown(input), /叶芷/)
  assert.match(liveMarkdown(input), /雨棚/)
})

test('recording may continue during the preview but a correction or privacy change invalidates it', () => {
  const source = reportSource(session)
  const current = input => currentReport(source, reportSource({ ...session, ...input }))
  assert.equal(current({ records: [spoken, { text: '下周再来看看。' }] }), true)
  assert.equal(current({ records: [spoken, { text: '撤回上一句。' }] }), false)
  assert.equal(current({ records: [{ ...spoken, text: '改成周二。' }] }), false)
  assert.equal(current({ records: [{ ...spoken, speaker: '其他人' }] }), false)
  assert.equal(current({ records: [{ ...spoken, at: '02:15' }] }), false)
  assert.equal(current({ hideNames: true }), false)
  assert.equal(current({ id: 'different-session' }), false)
  assert.equal(current({ title: '变化了' }), false)
})

test('compact AI citation numbers still identify the original public position after filtering', () => {
  const text = '演出提前半小时结束'
  const input = { title, records: [{ text: '我保密。', private: true }, { text: '最终决定' + text + '。' }],
    outline: [{ label: '演出时间', points: [text] }], sources: { 演出时间: [1] } }
  input.aiReport = { stamp: reportSource(input).stamp, decisions: [{ text, refs: [1] }] }
  assert.deepEqual(topicStructure(input).decisions, [0])
  input.aiReport.decisions[0].refs = [2]
  assert.deepEqual(topicStructure(input).decisions, [])
})
