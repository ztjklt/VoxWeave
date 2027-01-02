import assert from 'node:assert/strict'
import test from 'node:test'
import { hintRouting } from '../scripts/check-hint-routing.mjs'
import { termPreview } from '../src/launchReview.js'
import { presentationHintList } from '../src/presentationMaterials.js'
import { glossary, publicHints } from '../src/terms.js'

test('02c · 开场预览、语音首帧、实际请求与收音状态逐项一致', async () => {
  const report = await hintRouting()
  assert.deepEqual(report.failures, [])
  assert.equal(report.initial.length, 98)
  assert.equal(report.changes.length, 65)
  const rows = [...report.initial, ...report.changes]
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length)
  for (const group of ['add', 'remove', 'switch', 'loss', 'restart', 'local-reconnect']) {
    assert.equal(report.changes.filter((row) => row.id.startsWith(group + '-')).length, 10)
  }
  for (const row of report.initial) {
    assert.equal(row.received.action, 'run-task')
    assert.equal(row.received.prompt, row.received.expected)
    assert.deepEqual(row.preview.words, row.expected)
    assert.deepEqual(
      row.received.words,
      row.preview.instant.map(([length, digest]) => [length, digest, 5]),
    )
  }
  assert.doesNotMatch(
    JSON.stringify(report),
    /[\p{Script=Han}/]|CloudDeck|North Pier|Amber Bay|Bearer|task_id|api_key|authorization/iu,
  )
})

test('受限别名不能经同名旧授权带回，独立手选项和原文不受影响', () => {
  const doc = {
    terms: [
      { name: 'North Pier', selected: true, quickGranted: true, reading: '北岸' },
      { name: '北峰', selected: true, reading: 'bei feng' },
      { name: '明灯', selected: true, quickGranted: true, reading: '谷里' },
      { name: '谷里', selected: false, excluded: true },
    ],
  }
  const before = structuredClone(doc)
  const list = presentationHintList(doc, 'NORTH   PIER=不要发送,轻帆')
  assert.deepEqual(list, { hints: '轻帆,北峰,bei feng', exceeded: [], withheld: 3 })
  assert.deepEqual(doc, before)
  assert.equal(publicHints('飞舟=飞周/仅本机,星原'), '星原')
  assert.equal(glossary('飞舟=飞周/仅本机,星原').correct('飞周'), '飞周')
  assert.equal(glossary('辰星=晨星,宸星=晨星').correct('晨星'), '晨星')
})

test('手填别名保留本机校对，跨行的手选标准名不会失去优先级', () => {
  const list = presentationHintList(
    { terms: [{ name: 'amber bay', selected: true }] },
    'Amber  Bay=琥珀湾\r南站=楠占',
  )
  assert.deepEqual(termPreview(list.hints).hotwords, ['Amber Bay', '南站'])
  assert.equal(glossary(list.hints).correct('楠占在琥珀湾'), '南站在Amber Bay')
})

test('被遮蔽项目和已选同名词不冲突，长词只作文字提示', () => {
  const long = '月'.repeat(16)
  const state = termPreview('已隐藏,严禁外传,' + long + ',=本机写法', ['西山=本机别名', '未公开'])
  assert.deepEqual(state.textOnly, [long])
  assert.deepEqual(state.hotwords, ['已隐藏'])
  assert.equal(state.excluded.length, 4)
  assert.doesNotMatch(JSON.stringify(state), /严禁外传|本机写法|本机别名|未公开/u)
  assert.match(state.excluded[0].reason, /第 2 项/u)
  assert.match(state.excluded[1].reason, /标准/u)
})
