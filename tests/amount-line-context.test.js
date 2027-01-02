import assert from 'node:assert/strict'
import test from 'node:test'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { readCorrections } from '../src/engine/spokenCommands.js'
import { originalTotal } from '../src/engine/documentTotal.js'
import { describeAmount } from '../src/engine/spokenValues.js'
import { modelSource } from '../src/legacyPublication.js'

const document = '这张运输发票的金额为九十二元。'
const canonical = '发票，合计92元'
const inspect = '咱们核实一下明细。'
const detail = '第一笔是十八元。'
const peer = '第二笔四十元。'
const edit = '第一笔更正为十九元。'

function replay(lines) {
  const stream = streamProjector('whisper-speakers')
  const frames = lines.map((line, i) => {
    const event = typeof line === 'string' ? { final: line } : line
    const { graph } = stream.advance({ speaker: 1, time: 1000 * i + 750, at: i, to: i + 0.7, ...event })
    return graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
      .find(p => p.performance?.kind === 'receipt')?.performance
  })
  return { live: stream.session(), frames }
}

function denied(lines) {
  const { live, frames } = replay(lines)
  assert.equal(live.spokenEdits?.length || 0, 0)
  assert.equal(modelSource(live).available(lines.length - 1), false)
  if (lines.at(-1) === edit) assert.ok(!frames.at(-1)?.items.some(item => item.value === '19'))
}

test('单据明细 · 口述金额与口语核对可独立出现，行号修订不重算主额', () => {
  for (const header of [canonical, '这张发票的金额是92元', document]) {
    for (const check of [[], ['核对明细'], [inspect]]) {
      const lines = [header, ...check, detail, peer, edit]
      const { live, frames } = replay(lines)
      const last = frames.at(-1)
      assert.equal(readCorrections(live.records, lines.length - 1).commands.length, 1)
      assert.deepEqual(live.spokenEdits?.map(e => [e.priorRef, e.at, e.value]), [[1 + check.length, lines.length - 1, '19']])
      assert.equal(last.owner, frames[0].owner)
      assert.equal(last.action, 'revise')
      assert.equal(last.main, '92')
      assert.deepEqual(last.items.map(it => it.value), ['19', '40'])
      assert.deepEqual(live.records.map(r => r.text), lines)
    }
  }
})

test('单据明细 · 只认已陈述的同币种行，不用金额选择同值的另一项', () => {
  const lines = ['这份工程结算单的金额为140美元', '请查看一下分项', '第四项26美元', '第五项26美元', '第五项修正为31美元']
  const { live } = replay(lines)
  assert.deepEqual(live.spokenEdits?.map(e => [e.priorRef, e.at, e.value]), [[3, 4, '31']])
  assert.ok(live.outline.flatMap(b => b.points).includes(lines[2]))
  for (const ambiguous of ['第六项改为31美元', '第五项改为31元', '第五项改为31', '第五项改为31美元吗？',
    '“第五项改为31美元”只是引述']) denied([...lines.slice(0, -1), ambiguous])
})

test('单据明细 · 普通金额不取得总额授权，核对语不为总额补证', () => {
  const text = document.slice(0, -1)
  assert.equal(originalTotal(text, describeAmount(text, true), { text: document }), false)
  for (const intro of [[document], [document, inspect], [canonical, inspect]])
    denied([...intro, detail, peer, '总金额更正为八十元'])
})

test('单据明细 · 不能越过另一单、同名同币单、无关核对、插话或受限行', () => {
  for (const gap of [document, '这张运输发票的金额为七十元', '这份账单的金额是92元',
    '我们核对一下另一张发票的明细', '我们核对一下明细吗？', '我们核对一下人员安排',
    '这张发票的明细是反例', '上一句不要公开。', '撤回上一句。',
    { final: peer, speaker: 2 }, { final: peer, private: true }, { final: peer, withdrawn: true },
    { final: peer, draft: true }, '第二笔' + '８'.repeat(5) + '元'])
    denied([document, inspect, detail, gap, edit])
  for (const header of ['这张发票和收据的金额是92元', '这张待核发票的金额是92元', '可能这张发票的金额为92元',
    '这张发票的金额为92元吗？', '“这张发票的金额为92元”仅为引述', '这张发票的金额为92美元',
    '这张作废发票的金额为92元', '这张示例发票的金额为92元', '这张收据加发票的金额为92元',
    { final: document, private: true }, { final: document, withdrawn: true }])
    denied([header, inspect, detail, peer, edit])
  for (const flags of [{ private: true }, { withdrawn: true }, { speakerReview: 'change' }])
    denied([document, inspect, { final: detail, ...flags }, peer, edit])
})

test('单据明细 · 修订后撤回或禁止公开，修订值随即退出原图', () => {
  for (const cancel of ['撤回上一句。', '上一句不要公开。', '撤销这次修改']) {
    const { live, frames } = replay([document, inspect, detail, peer, edit, cancel])
    assert.equal(frames.at(-2)?.action, 'revise')
    assert.ok(!frames.at(-1)?.items.some(it => it.value === '19'))
    assert.equal(modelSource(live).available(4), false)
  }
})
