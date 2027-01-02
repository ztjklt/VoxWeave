import assert from 'node:assert/strict'
import test from 'node:test'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { collect } from '../src/live.js'

function replay(rows, service = 'whisper') {
  const stream = streamProjector(service)
  for (const [i, item] of rows.entries()) {
    stream.advance({
      id: 'amount' + i,
      time: i * 1800 + 800,
      at: i * 1.8,
      to: i * 1.8 + 0.7,
      ...(typeof item === 'string' ? { final: item } : item),
    })
  }
  const session = stream.session()
  return {
    records: session.records,
    points: session.outline.flatMap(b => b.points),
    edits: session.spokenEdits || [],
  }
}

test('段末反复说同一完整事实只留一个公开对象，校正后仍保留原始发言', () => {
  const spoken = ['准备工作已经做好', '今天例会在下午三点', '北库库存18件', '北库库存18件。', '北库库存18件', '北库库存改为19件']
  for (const service of ['whisper', 'aliyun']) {
    const result = replay(spoken, service)
    assert.deepEqual(result.records.map(a => a.text), spoken)
    assert.deepEqual(result.points.filter(x => x.includes('北库')), ['北库库存19件'])
    assert.equal(result.edits.length, 1)
    assert.equal(result.edits[0].priorRef, 2)
    assert.equal(result.edits[0].at, 5)
  }
})

test('不能把不同说话人或未经核准的旧片段当作同一条已经发表的原话', () => {
  const row = { recorded: true, text: '东库库存16箱', speaker: '甲' }
  const block = { label: '第一组', from: '甲', points: ['已经盘点', '今天开门', row.text], pointSources: [0, 1, 2] }
  const outline = [block]
  const next = previous => collect(outline, row, [{}, {}, previous, row], 3)
  assert.equal(next(row).length, 1)
  for (const changes of [
    { private: true }, { withdrawn: true }, { speakerReview: true }, { captionCheck: true },
    { text: '东库库存16箱吗？' }, { speaker: '乙' }, { imported: true }, { draft: true },
  ]) assert.equal(next({ ...row, ...changes }).length, 2, JSON.stringify(changes))
})

test('完整原句里给出的单据、总数和币种可以绑定到后一句明确更正，不能用明细计算', () => {
  for (const [document, edit, expected] of [
    ['打开一份报销单，共计145元', '总额改成155元。', '打开一份报销单，共计155元'],
    ['报价单，总计368元', '总价改为388元', '报价单，总计388元'],
    ['这张账单，总额28元', '合计更正为32元', '这张账单，总额32元'],
    ['展示这张发票，合计92元', '总额更正为93元', '展示这张发票，合计93元'],
  ]) {
    const lines = [document, '第二项金额25元', edit]
    const result = replay(lines)
    assert.deepEqual(result.records.map(a => a.text), lines)
    assert.deepEqual(result.points, [expected, lines[1]])
    assert.equal(result.edits.length, 1)
    const { before, after, priorRef, at } = result.edits[0]
    assert.deepEqual([before, after, priorRef, at], [document, expected, 0, 2])
  }
})

test('有另一个单据、换题、私人或换人时，不能拿最后一张单据猜总额', () => {
  const intro = '展示这张发票，合计92元'
  const command = '总额更正为93元'
  for (const lines of [
    ['这张收据，合计63元', intro, command],
    [intro, '这张清单，合计90元', command],
    [intro, '下一张发票第一项2元', command],
    [intro, '下面说另一个项目', command],
    [intro, { private: true, final: '第一笔40元' }, command],
    [intro, { withdrawn: true, final: '第一笔40元' }, command],
    [{ final: intro, speaker: 1 }, { final: command, speaker: 2 }],
  ]) {
    const result = replay(lines,'whisper-speakers')
    assert.deepEqual(result.edits, [], JSON.stringify(lines))
    assert(!result.points.some(text => text.includes('93元')))
  }
})

test('带有保留、转述、不同单位、数量级的改口不改变金额', () => {
  const intro = '展示这张发票，合计92元'
  for (const command of [
    '总额改为96人', '总额改为8万元', '总额改为数字96元左右', '总额改为金额大概是90元',
    '如果总额改为80元。', '总额改为90元吗？', '“总额改为90元”是引述',
  ]) {
    const result = replay([intro, command])
    assert.equal(result.edits.length, 0, command)
    assert.equal(result.points[0], intro, command)
    if (!command.includes('引述')) assert.deepEqual(result.points, [intro], command)
  }
})
