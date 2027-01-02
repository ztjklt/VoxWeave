import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { planField } from '../src/engine/plan.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { directSpeech, subjectPreview } from '../src/motion/director.js'
import { directWorkflow } from '../src/motion/workflow.js'
import { receiptFace } from '../src/motion/receipt.js'
import { searchesBill } from '../src/motion/billSearch.js'

const opening = '这张发票的总额是九十二元。'
const check = '我们仔细检查这张发票。'
const missing = '从往日的流水里找不到。'
const table = '我在报名表格里查不到这笔付款。'
const points = graph => graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
const compact = graph => layoutField(stabilizeField(graph), { simpleMotion: true })

function perform(lines, flags = {}) {
  const live = streamProjector('whisper-speakers')
  let plan
  return lines.map((final, i) => {
    const at = i * 2, time = at * 1000 + 1600
    const { graph } = live.advance({ final, speaker: 2, at, to: at + 1.4, time, ...flags[i] })
    plan = planField(graph, plan, null, { sessionId: 'demo' }, time)
    const world = compact(plan.graph)
    return { plan, stage: points(graph).find(p => p.id === graph.activeId)?.performance,
      simple: world.byId.get(world.activeId)?.performance }
  })
}

test('明确检查整张单据后，同人连续定稿才可在原物上演出未查到', () => {
  const [first, second, third, removed] = perform([opening, check, missing, '撤回上一句。'])
  for (const view of ['stage', 'simple']) {
    assert.equal(second[view].action, 'inspect')
    assert.equal(receiptFace(second[view]).status, '检查')
    assert.equal(third[view]?.owner, first[view].owner)
    assert.equal(third[view].main, '92')
    assert.equal(receiptFace(third[view]).status, '找不到')
    assert.notEqual(removed[view]?.id, third[view].id)
  }
  assert.ok(!points(removed.plan.graph).some(p => p.id === third.stage.id || p.performance?.lookup))
  assert.equal(third.plan.action, 'hold')
  assert.ok(searchesBill(directSpeech([{ id: 'a', text: check }])[0]))
})

test('切到表中查付款不改旧发票，随后明确查询同表在两种视图保持同一物件', () => {
  const [, prior, switched, next] = perform([opening, '核对这张发票。', table, '我查询这张表格。'])
  assert.equal(switched.stage?.kind, 'document')
  assert.equal(subjectPreview('receipt', table, table), '')
  const old = points(next.plan.graph).find(p => p.id === prior.stage.owner)
  assert.deepEqual(old.performance, prior.stage)
  for (const view of ['stage', 'simple']) {
    assert.equal(switched[view]?.label, '报名表格')
    assert.equal(next[view]?.owner, switched.stage.owner)
    assert.equal(next[view]?.action, 'inspect')
    assert.equal(next[view].accent, '查询')
    assert.equal(next[view].main, undefined)
  }
  const graph = structuredClone(next.plan.graph)
  points(graph).find(p => p.id === next.stage.id).paperBlank = true
  assert.equal(compact(graph).byId.get(next.stage.owner)?.performance, undefined)
})

test('无来源、换人、换票及从属对象不能把查找结果写回旧票', () => {
  const rows = [opening, check, missing].map((text, id) => ({ id: String(id), text }))
  assert.ok(!directSpeech(rows).some(s => s.lookup))
  const changed = perform([opening, check, missing], { 2: { speaker: 3 } }).at(-1)
  assert.ok(!points(changed.plan.graph).some(p => p.performance?.lookup))
  for (const text of ['检查这张发票的寄件地址。', '我核查这张收据。', '他转述说要检查这张发票。']) {
    const shots = directSpeech([rows[0], { ...rows[1], text }, rows[2]], undefined, () => true)
    assert.ok(!shots.some(s => s.lookup), text)
  }
  const other = directSpeech([{ ...rows[0], text: '这张电子账单共四十元。' },
    { ...rows[1], text: '核对这张信用卡账单。' }, rows[2]], undefined, () => true)
  assert.equal(other[1].owner, rows[1].id)
  assert.equal(other[1].main, '')
})

test('文档否定不演出，另一个同名文档须另起主体', () => {
  const shots = directWorkflow([
    { id: 'a', text: '我打开了实验报告。' },
    { id: 'b', text: '我查询另一份实验报告。' },
    { id: 'c', text: '我没检查这份报告。' },
  ])
  assert.deepEqual(shots.map(s => [s.id, s.owner]), [['a', 'a'], ['b', 'b']])
})

test('文档范围内的付款不是旧票据的明细，背景语气也不能替后一句续接', () => {
  for (const target of ['那时我正在查看实验报告中的付款明细。', '在报名表格里的付款查不到。']) {
    const rows = [opening, '核对这张发票。', target, '第一笔十一元。'].map((text, id) => ({ id, text }))
    assert.deepEqual(directSpeech(rows).map(s => s.id), [0, 1])
  }
})
