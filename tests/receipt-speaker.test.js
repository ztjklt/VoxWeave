import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { receiptReadout } from '../src/motion/partScore.js'
import { performanceText } from '../src/motion/performanceStill.js'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'

const header = '今天的账单合计92元。'
const first = '第一笔38元。'
const second = '第二笔54元。'
function project(lines, flags = {}, route = 'whisper-speakers') {
  const stream = streamProjector(route)
  const frames = lines.map((final, i) => {
    const at = i * 2
    const { graph } = stream.advance({ id: 'ticket' + i, final, at, to: at + 1, time: at * 1000 + 1120,
      speaker: 2, ...flags[i] })
    const nodes = graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
    const receipts = nodes.map(p => p.performance).filter(p => p?.kind === 'receipt')
    return { graph, receipts, words: nodes.map(p => p.text).join(' ') }
  })
  return frames.at(-1)
}
const values = shot => shot.items.map(r => r.value)

const preface = '进门时正好碰见会计，大家一起在柜台前找到了上个月归档的那摞蓝色凭证。大厅里一片安静。'
const payment = '翻出来两笔支出，第一笔38元，付款时间在下午两点整。'
const labels = '一个38元的玻璃水壶，一个54元的陶瓷杯子。'

test('同一段定稿有多句话，保留有来源的完整明细，后面报品名时不重记第一笔', () => {
  const spoken = preface + payment
  const { receipts: [start], words, graph } = project([header, spoken])
  assert.ok(!words.includes('蓝色凭证'))
  assert.equal(start.action, 'expand')
  assert.deepEqual(values(start), ['38'])
  assert.doesNotMatch(JSON.stringify(graph), /receiptExcerpt|sourceId|蓝色凭证/)
  const { receipts: [bill] } = project([header, spoken, labels])
  assert.equal(bill.owner, start.owner)
  assert.deepEqual(values(bill), ['38', '54'])
  assert.deepEqual(bill.items.map(r => r.label), ['玻璃水壶', '陶瓷杯子'])
  assert.equal(receiptReadout(bill).subtotal, '92')
})

test('摘句不能跨说话人、另单、转述、假设、重复或后文撤销来认定金额', () => {
  for (const qualifier of ['这是另一张收据。', '听人说。', '假设情况如下。', '这里是一个例子。',
    '他告诉我。', '还有76元。', '前面说错了。', '不要展示。']) {
    const { receipts: [bill] } = project([header, preface + qualifier + payment])
    assert.deepEqual(values(bill), [], qualifier)
  }
  for (const tail of [payment, '刚才说错了。', '这些只是举例。', '这笔作废。']) {
    const { receipts } = project([header, preface + payment + tail])
    assert.ok(!receipts.some(bill => values(bill).includes('38')), tail)
  }
  for (const options of [{speaker:3}, {speaker:null}, {private:true}]) {
    const { receipts: [bill] } = project([header, preface + payment, labels], { 1:options })
    assert.deepEqual(values(bill), [])
  }
})

test('同一人明确说出第几笔，较晚到达的定稿仍按讲话顺序入账', () => {
  for (const extra of [{}, { time: 21400 }, { at: 21, to: 22, time: 22200 }]) {
    const { receipts: [bill], graph } = project([header, first, second], { 2: extra })
    assert.deepEqual(values(bill), ['38', '54'])
    assert.equal(receiptReadout(bill).subtotal, '92')
    assert.doesNotMatch(JSON.stringify(graph), /sourceId|receiptSource|sameLineSpeaker|beginMs|endMs/)
  }
})

test('明细有序号也不能把另一位、待分人或私密发言之后的金额追加到旧单', () => {
  for (const speaker of [3, null]) {
    for (const i of [1, 2]) {
      const { receipts: [bill], words } = project([header, first, second].slice(0, i + 1), { [i]: { speaker } })
      assert.deepEqual(values(bill), i === 1 ? [] : ['38'])
      if (speaker) assert.ok(words.includes(i === 1 ? '38' : '54'))
      assert.notEqual(receiptReadout(bill).subtotal, '92')
    }
  }
  for (const gap of [{ private: true }, { speaker: 3 }, { speaker: null }]) {
    const { receipts: [bill], graph } = project([header, first, '我们再看看清单。', second], { 2: gap })
    assert.deepEqual(values(bill), ['38'])
    assert.ok(!JSON.stringify(performanceText(bill, '')).includes('54'))
    if (gap.private) assert.ok(!JSON.stringify(graph).includes('我们再看看清单'))
  }
})

test('全程单通道无身份仍可列出原话的序号，不推算说话人的小计', () => {
  const { receipts: [bill] } = project([header, first, second], { 0: { speaker: null },
    1: { speaker: null }, 2: { speaker: null } }, 'whisper')
  assert.deepEqual(values(bill), ['38', '54'])
  assert.equal(receiptReadout(bill).subtotal, undefined)
  assert.doesNotMatch(JSON.stringify(performanceText(bill, '')), /已列小计/)
})

test('本地文字试讲可按原句列出明细，不能推算小计或与录音合在一起', () => {
  function rehearse(flags = {}) {
    const points = [header, first, second]
    const live = {
      id: 'typed', title: '明细', theme: 'ink', speech: 'local', writer: 'excerpt',
      records: points.map((text, i) => ({ text, ...flags[i] })),
      outline: [{ label: '本期支出', from: '记录', points, pointSources: [0, 1, 2] }],
      sources: { 本期支出: [0, 1, 2] }, sceneMode: 'auto', motionSession: true,
    }
    const shadow = createShadow(live.id, () => 0)
    shadow.sync(live.records, [{ label: live.outline[0].label }])
    const { graph } = projectStage(stageView(live), shadow, { playable: () => false })
    const nodes = graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
    return nodes.map(p => p.performance).find(p => p?.kind === 'receipt')
  }
  const typed = rehearse()
  assert.deepEqual(values(typed), ['38', '54'])
  assert.equal(receiptReadout(typed).subtotal, undefined)
  assert.doesNotMatch(JSON.stringify(performanceText(typed, '')), /已列小计/)
  for (const index of [0, 1, 2]) {
    const mixed = rehearse({ [index]: { recorded: true, at: '00:03', to: '00:04' } })
    assert.deepEqual(values(mixed), index === 2 ? ['38'] : [])
    assert.equal(receiptReadout(mixed).subtotal, undefined)
  }
})
