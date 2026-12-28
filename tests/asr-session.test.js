import test from 'node:test'
import assert from 'node:assert/strict'
import { allowedBeat, contextPayload } from '../src/asrSession.js'
import { transcribeFile } from '../src/recording.js'
import { glossary } from '../src/terms.js'

test('解码和动画共用公开来源，撤回、匿名待核对和疑似口误不得进入下一句上下文', () => {
  const session = {
    animation: true,
    writer: 'excerpt',
    records: [
      { text: '展馆周末延长开放时间' },
      { text: '先公布五百人的限额' },
      { text: '撤回上一句。' },
      { text: '计划另开售票厅', speakerReview: 'restart' },
      { text: '保密内容不要上屏' },
      { text: '再开一个出口', private: true },
      { text: '明年开业', repair: { falseStart: true } },
    ],
    outline: [
      { label: '开放时间', points: ['周末延长'] },
      { label: '售票厅', points: ['计划增设'] },
      { label: '限额', points: ['五百人'] },
    ],
    sources: { 开放时间: [0], 售票厅: [3], 限额: [1] },
    desk: { notes: '讲者备忘' },
  }
  const payload = contextPayload(session, '示例词', 'ink')
  assert.deepEqual(payload.recent, [{ text: session.records[0].text }])
  assert.deepEqual(payload.outline, [session.outline[0]])
  assert.doesNotMatch(JSON.stringify(payload), /讲者备忘|售票|限额|开业|出口|保密/)
  assert.equal(allowedBeat(session.records[0], { ...session, records: [] }, 0), false)
  for (const [i, row] of session.records.entries())
    assert.equal(allowedBeat(row, session, i), i === 0, '来源 ' + i)
  assert.equal(allowedBeat({ text: '更改后的另一个数值' }, session, 0), false)
  assert.equal(allowedBeat(session.records[0], { ...session, needsReview: true }, 0), false)
  assert.equal(allowedBeat(session.records[0], { ...session, animation: false }, 0), false)
})

test('提纲很长时仍能更新自选术语和最近发言，单帧不超大小限制', () => {
  const records = Array.from({ length: 5 }, (_, i) => ({ text: '发言'.repeat(55) + i }))
  const outline = Array.from({ length: 12 }, (_, i) => ({
    label: '可回访的发言主题' + i,
    points: ['保留观点'.repeat(10), '相关语句'.repeat(10)],
  }))
  const hints = '术语表'.repeat(200)
  const payload = contextPayload({ records, outline }, hints, 'ink')
  assert.ok(JSON.stringify(payload).length <= 1900)
  assert.equal(payload.hints, hints)
  assert.deepEqual(payload.recent, records.slice(-3))
  assert.ok(payload.outline.length && payload.outline.length < 12)
})

test('缺少本次录音许可时，在读取文件、解码或建立云端转写连接前拒绝导入', async () => {
  const file = { size: 1, arrayBuffer: () => assert.fail('未经授权读取录音') }
  const message = await new Promise((finish) => transcribeFile(file, 'aliyun', '', assert.fail, finish))
  assert.match(message, /确认.*百炼/)
})

test('含特殊字符的技术别名按字面匹配，已确认的较长名称不拆分替换', () => {
  const book = glossary('阿尔法=A.B/阿尔发，阿尔发实验室，A.B.C')
  assert.equal(book.correct('阿尔发实验室与阿尔发'), '阿尔发实验室与阿尔法')
  assert.equal(book.correct('A.B.C，A.B，AXB'), 'A.B.C，阿尔法，AXB')
})
