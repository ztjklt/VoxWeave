import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField } from '../src/fieldLayout.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'
import { planField } from '../src/engine/plan.js'
import { pictureFor, retainedPicture } from '../src/motion/album.js'
import { clockSubject } from '../src/motion/pictureNames.js'
import { directSpeech, subjectPreview } from '../src/motion/director.js'

const bill = '这张账单合计四十七元。'
const inspect = '请核对这张账单。'
const miss = '历史记录里搜不到。'
const items = graph => graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
const active = graph => items(graph).find(p => p.id === graph.activeId)
const shown = graph => {
  const map = layoutField(graph, { simpleMotion: true })
  return map.byId.get(map.activeId)?.performance
}
function run(lines, flags = {}) {
  const stream = streamProjector('whisper-speakers')
  let plan
  return lines.map((final, i) => {
    const { graph } = stream.advance({
      id: 'test-' + i, final, speaker: 2, at: i * 2, to: i * 2 + 1.5, time: 2000 * i + 1600, ...flags[i],
    })
    plan = planField(graph, plan, null, { sessionId: 'test' }, 2000 * i)
    return { graph, plan, session: stream.session() }
  })
}

test('记录检索里的“历史”不借用时钟，真实钟表和历史叙述仍可单独入画', () => {
  for (const text of [miss, '搜索历史中也找不到。', '历史聊天记录中搜不到。', '历史流水里查不到。', '历史记录已不存在。']) {
    assert.equal(clockSubject(text, '历史', text.indexOf('历史')), false, text)
    assert.notEqual(pictureFor(text)?.word, '历史', text)
    assert.equal(retainedPicture(text, text, { word: '历史', picture: 'clock' }), false, text)
  }
  assert.equal(retainedPicture('历史', miss, { word: '历史', picture: 'clock' }), false)
  assert.equal(clockSubject(miss, '历史记录', 0), false)
  const text = '历史记录里找不到，时钟还在走。'
  assert.equal(pictureFor(text)?.word, '时钟')
  // Only the first clause survived the excerpt. Detail may veto, never donate, a subject.
  assert.equal(shown(run([bill, inspect, text]).at(-1).graph), undefined)
  assert.equal(shown(run([bill, inspect, '历史记录里看到了时钟。']).at(-1).graph)?.word, '时钟')
  assert.equal(pictureFor('历史记录着这座城市的变迁。')?.word, '历史')
  const purchase = '第一笔是时钟十二元。'
  const [, prior, last] = run([bill, inspect, purchase])
  assert.equal(shown(last.plan.graph).owner, shown(prior.plan.graph).owner)
  assert.equal(shown(last.plan.graph).items[0].value, '12')
  assert.equal(retainedPicture(purchase, purchase, { word: '时钟', picture: 'clock' }), true)
})

test('无宾语的检索仅让镜头留在已核实的唯一单据，下一笔不继承归属', () => {
  for (const query of [miss, '以往的流水中还是查不到。']) {
    const [, prior, third, next] = run([bill, inspect, query, '第一笔十六元。'])
    const receipt = shown(prior.plan.graph)
    assert.equal(receipt.kind, 'receipt')
    assert.equal(receipt.action, 'inspect')
    assert.equal(third.plan.targetId, receipt.owner)
    assert.equal(third.plan.action, 'hold')
    assert.equal(third.plan.effects.art, null)
    assert.equal(third.plan.nextAt, null)
    assert.deepEqual(shown(third.plan.graph), receipt)
    assert.equal(third.plan.graph.livePointId, third.graph.activeId)
    assert.equal(active(third.graph).text, query.slice(0, -1))
    assert.equal(active(third.graph).actorId, undefined)
    const quote = active(third.graph).performance
    if (quote) assert.ok(quote.quotation && quote.owner === third.graph.activeId)
    assert.deepEqual(items(next.graph).find(p => p.id === receipt.owner).performance, active(prior.graph).performance)
    assert.equal(settle(third.graph, third.plan).targetId, receipt.owner)
  }
})

test('否认存在不能变成对账动作或时钟', () => {
  const ok = '核对这张账单，金额不存在任何问题。'
  assert.equal(directSpeech([{ id: 1, text: bill }, { id: 2, text: ok }]).at(-1).action, 'inspect')
  const contrast = '账单不存在但墙上有时钟。'
  assert.equal(pictureFor(contrast)?.word, '时钟')
  assert.equal(directSpeech([{ id: 1, text: bill }, { id: 2, text: contrast }]).length, 1)
  for (const text of [
    '这张账单根本不存在。', '这张账单，根本不存在。', '请核对不存在的账单。',
    '历史记录里不存在这张账单。', '时钟已经不存在。', '这里不存在时钟。',
  ]) {
    assert.equal(subjectPreview('receipt', text, text), '', text)
    const rows = [bill, inspect, text].map((text, id) => ({ id, text }))
    assert.equal(directSpeech(rows).some(s => s.id === 2), false, text)
    const { graph } = run([bill, inspect, text]).at(-1)
    assert.equal(active(graph)?.actorId, undefined, text)
    assert.ok(!['clock', 'ledger'].includes(shown(graph)?.picture), text)
  }
})

// Let the normal reading delay expire before distinguishing a real hold
// from a pending move to the new utterance.
function settle(graph, previous, viewport) {
  const options = { sessionId: 'test' }
  const first = planField(graph, previous, viewport, options, 15000)
  return planField(graph, first, viewport, options, 30000)
}

test('说话人、停顿、归属、转述或新对象存疑时，镜头不会锁回单据', () => {
  for (const [lines, flags] of [
    ...[{ speaker: null }, { speaker: 4 }, { speakerReview: 'uncertain' }, { at: 10, to: 11, time: 11300 }]
      .map(patch => [[bill, inspect, miss], { 2: patch }]),
    [[bill, inspect, miss], { 0: { speaker: 5 } }],
    [[bill, inspect, miss], { 0: { speaker: null }, 1: { speaker: null }, 2: { speaker: null } }],
    [[bill, inspect, '补充这一点。', miss], { 2: { private: true } }],
    [['看看这张账单。', inspect, miss]],
    [['她说这张账单合计四十七元。', inspect, miss]],
    [['这张账单和另外一张账单合计四十七元。', inspect, miss]],
    [['另一张收据合计三元。', bill, inspect, miss]],
    ...['历史记录里搜不到这封信。', '她说历史记录里找不到。', '历史记录里不存在。', '在通讯录里找不到。']
      .map(text => [[bill, inspect, text]]),
  ]) {
    const { graph, plan } = run(lines, flags).at(-1)
    assert.equal(settle(graph, plan).targetId, graph.activeId, JSON.stringify([lines, flags]))
    assert.equal(active(graph)?.actorId, undefined)
    assert.ok(!items(graph).some(p => p.performance?.lookup))
    assert.notEqual(shown(graph)?.word, '历史')
  }
})

test('静止取景不能抢回手动选择，也不会随图复制、重开或跨场恢复', () => {
  const [first, prior, third] = run([bill, inspect, miss])
  const { graph } = third
  assert.equal(settle(graph, first.plan).targetId, graph.activeId)
  const edited = run(['这张账单合计三十九元。', inspect]).at(-1)
  assert.equal(settle(graph, edited.plan).targetId, graph.activeId)
  const locked = planField(graph, prior.plan, null, { sessionId: 'test', manual: true }, 6000)
  assert.equal(locked.locked, true)
  assert.equal(settle(graph, locked).targetId, graph.activeId)
  assert.equal(settle(graph, prior.plan, { focusId: graph.activeId }).targetId, graph.activeId)
  assert.equal(settle(structuredClone(graph), prior.plan).targetId, graph.activeId)
  assert.equal(settle(graph, null).targetId, graph.activeId)
  assert.equal(planField(graph, prior.plan, null, { sessionId: 'elsewhere' }).targetId, graph.activeId)
})

test('原话不变但来源失效时不能复用已经批准的取景', () => {
  const [, prior, { session }] = run([bill, inspect, miss])
  for (const change of [{ speaker: '发言人5' }, { speaker: '' }, { speakerReview: 'uncertain' },
    { private: true }, { withdrawn: true }, { imported: true }, { replayed: true }, { recorded: false }]) {
    const shadow = createShadow(session.id, () => 0)
    function project(s, previous) {
      shadow.sync(s.records)
      return projectStage(stageView(s, true), shadow, {}, previous)
    }
    const before = project(session)
    const held = settle(before.graph, prior.plan)
    assert.equal(held.targetId, prior.plan.targetId)
    const records = session.records.map((r, i) => i === 1 ? { ...r, ...change } : r)
    const { graph } = project({ ...session, records }, before)
    const after = settle(graph, held)
    assert.notEqual(after.targetId, held.targetId, JSON.stringify(change))
    assert.equal(after.targetId, graph.activeId ?? null, JSON.stringify(change))
  }
})

test('交易用作检索范围或另一个搜索对象时，不把命中状态或后续金额写回前一张单', () => {
  for (const text of [
    '交易历史里搜不到。', '支付历史记录中查不到。', '历史记录里搜不到订单。',
    '历史记录里搜不到那张账单。', '我在支付记录中也找不到另一笔付款。',
  ]) {
    assert.equal(subjectPreview('receipt', text, text), '', text)
    const [, prior, third, last] = run([bill, inspect, text, '第一笔十二元。'])
    const original = active(prior.graph)
    assert.equal(active(third.graph).actorId, undefined, text)
    assert.equal(settle(third.graph, third.plan).targetId, third.graph.activeId, text)
    assert.deepEqual(items(last.graph).find(p => p.id === original.id).performance, original.performance, text)
  }
  for (const text of ['这张账单里查不到。', '这条交易在历史记录里查不到。', '从历史记录里一直搜不到。']) {
    const { graph } = run([bill, inspect, text]).at(-1)
    assert.equal(shown(graph)?.lookup, text.match(/[查搜找]不到/u)[0])
  }
})
