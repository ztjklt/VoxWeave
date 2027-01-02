import assert from 'node:assert/strict'
import test from 'node:test'
import { directSpeech, subjectPreview } from '../src/motion/director.js'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { recordGesture } from '../src/motion/recordGesture.js'
import { receiptFace } from '../src/motion/receipt.js'
import { partPose } from '../src/motion/partScore.js'

const opening = '这是电子账单，有一笔83.40元的支出。'
const check = '请仔细核查这份账单。'
const missed = '咱们从先前的流水中还是找不到。'
const rows = (...lines) => lines.map((value, i) => ({
  id: 'line' + i, role: 'claim', ...(typeof value === 'string' ? { text: value } : value),
}))

test('查阅只移动当前画面的重点，单据和上一动作保持不变', () => {
  const input = rows(opening, check, missed)
  const prior = Object.freeze({ id: input[1].id, owner: input[0].id, kind: 'receipt', label: '电子账单',
    action: 'inspect', main: '83.40', items: [], accent: '核查', lookup: '', inspectIndex: null })
  for (const [text, accent] of [
    [missed, '先前的流水'], ['我在过去的记录里也搜不到。', '过去的记录'],
    ['查记录', '查记录'], ['我们来查一下记录。', '查一下记录'], ['我正在翻阅以往的流水。', '翻阅以往的流水'],
  ]) {
    const next = recordGesture(prior, rows(opening, check, text), true)
    assert.deepEqual(next, { ...prior, id: input[2].id, accent })
    assert.equal(receiptFace(next).status, accent)
    assert.ok(partPose(next, { age: 0.7 }).lens > 0)
    assert.equal(partPose(next, { still: true }).lens, 0)
  }
  assert.equal(recordGesture(prior, input, false), undefined)
  for (const line of ['我从往日流水里查不到这个联系人。', '她说查记录。', '不要查记录。', '先查聊天记录。',
    '要是查不到呢？', '历史记录里搜不到。', '我查过付款记录。', '查记录，改口了。', '查询记录。', '搜索记录。']) {
    assert.equal(recordGesture(prior, rows(opening, check, line), true), undefined)
  }
  for (const i of [0, 1, 2]) for (const field of ['private', 'hidden', 'manual', 'recorded', 'withdrawn',
    'speaker', 'imported', 'replayed', 'redacted', 'provisional', 'noRecordGesture']) {
    const updated = structuredClone(input)
    updated[i][field] = true
    assert.equal(recordGesture(prior, updated, true), undefined)
  }
  assert.equal(recordGesture(prior, rows(opening, '请核对这份账单的地址。', missed), true), undefined)
  assert.equal(recordGesture(prior, rows(opening, '核查这张收据。', missed), true), undefined)
  assert.equal(recordGesture({ ...prior, owner: 'other' }, input, true), undefined)
})

function stage(items, verify) {
  const graph = {
    theme: 'ink', sceneMode: 'talk', narrated: true, engineVersion: 2, activeId: items.at(-1).id,
    branches: [{ id: 'b', label: '片段 1', groups: [{ id: 'g', label: '', items }] }],
  }
  stagePerformances(graph, items.map(p => p.id), undefined, undefined, verify)
  return graph
}
const points = graph => graph.branches[0].groups[0].items

test('明确核对整张单据后，公开编排只演出查阅范围，镜头不把它认作查询结论', () => {
  for (const [intro, inspect, line, emphasis] of [
    [opening, check, missed, '先前的流水'],
    ['看这张超市小票，金额9元。', '我们核对这张小票。', '我在过去的记录里也搜不到。', '过去的记录'],
    ['这张发票合计6元。', '逐笔检查这张发票。', '现在查一下记录。', '查一下记录'],
  ]) {
    const input = rows(intro, inspect, line)
    const [first, prior, current] = directSpeech(input)
    assert.equal(current?.id, input[2].id)
    assert.equal(current.owner, first.owner)
    assert.equal(current.action, 'inspect')
    assert.equal(current.main, prior.main)
    assert.equal(current.lookup, '')
    assert.deepEqual(current.items, [])
    const graph = stage(input)
    assert.equal(points(graph)[2].actorId, first.owner)
    for (const simpleMotion of [false, true]) {
      const world = layoutField(graph, { simpleMotion })
      const shot = world.byId.get(world.activeId).performance
      assert.equal(shot.id, current.id)
      assert.equal(shot.owner, first.owner)
      assert.equal(shot.phrase, line)
      assert.equal(receiptFace(shot).status, emphasis)
      assert.ok(partPose(shot, { age: 0.6 }).lens > 0)
      assert.equal(partPose(shot, { still: true }).lens, 0)
    }
  }
})

test('临时查阅不替后一句指定金额归属，只有明示付款列表才接回单据', () => {
  const input = rows(opening, check, missed, '第一笔十元。')
  assert.equal(directSpeech(input).some(s => s.items.length), false)
  const full = rows(opening, check, missed, '查到三笔付款。', '第一笔十元。')
  const shots = directSpeech(full)
  assert.deepEqual(shots.slice(0, 3), directSpeech(input.slice(0, 3)))
  assert.equal(shots.at(-1).owner, input[0].id)
  assert.equal(shots.at(-1).items[0].value, '10')
  assert.equal(shots.at(-1).lookup, '')
  assert.equal(directSpeech(rows(opening, check, missed, '回到这份账单。')).at(-1).action, 'return')
})

test('查阅必须有唯一对象、相邻整句与可靠来源，拒绝跨人、隐私、改口、引述和另有所指', () => {
  for (const lines of [
    [opening, missed], [opening, '检查这张账单的寄件地址。', missed],
    [opening, '核对这张发票。', missed], [opening, check, '插一句。', missed],
    ['一张收据合计7元。', opening, check, missed],
    ...['我在聊天记录里找不到。', '我从之前的流水里找不到邮件。', '先别查记录。',
      '“查记录”是原话。', '他说要查记录。', '这句保密，查记录。', '不对，先不查记录。',
      '也许在历史记录中查不到。', '我查一下通讯录。', '查记录吗？', '我查了这份报告。']
      .map(line => [opening, check, line]),
  ]) {
    const input = rows(...lines)
    assert.ok(!directSpeech(input).some(s => s.id === input.at(-1).id && s.kind === 'receipt'), lines.at(-1))
  }
  for (const i of [0, 1, 2]) {
    for (const flag of [{ private: true }, { withdrawn: true }, { imported: true }, { replayed: true },
      { recorded: true }, { speaker: '甲' }, { manual: true }, { partial: true }, { speakerReview: 'uncertain' }]) {
      const input = rows(opening, check, missed)
      Object.assign(input[i], flag)
      assert.ok(!directSpeech(input).some(s => s.id === input[2].id))
      assert.equal(points(stage(input))[2].actorId, undefined)
    }
  }
  const hidden = rows(opening, check, { text: missed, detail: '她说过“' + missed + '”' })
  assert.equal(points(stage(hidden))[2].actorId, undefined)
  assert.equal(subjectPreview('receipt', missed, missed), '')
})

test('连续口述须经来源确认才显示查询结果，下一次更正不能沿用旧结果或旧行', () => {
  const input = rows(opening, check, missed)
  assert.equal(points(stage(input, () => false))[2].actorId, undefined)
  const verified = points(stage(input, () => true))[0].performance
  assert.equal(verified.lookup, '找不到')
  assert.equal(receiptFace(verified).status, '找不到')
  const corrected = directSpeech(rows(opening, check, missed, '金额更正为85元。'), undefined, () => true).at(-1)
  assert.equal(corrected.action, 'revise')
  assert.equal(corrected.lookup, '')
  const graph = stage(rows(opening, '第一笔三元。', '第二笔五元。', '核对第一笔明细。', '第二笔更正为九元。'))
  const shot = points(graph)[0].performance
  assert.equal(shot.inspectIndex, null)
  assert.deepEqual(shot.changed, [1])
  assert.deepEqual(partPose(shot, { age: 0 }).rows.map(r => r.mark), [0, 1])
})

test('原位撤回或更换来源时，旧查阅和旧关联都退出', () => {
  for (const at of [0, 1, 2]) {
    const input = rows(opening, check, missed)
    const graph = stage(input)
    const original = points(graph)[0].performance
    assert.equal(original.id, input[2].id)
    points(graph)[at].withdrawn = true
    stagePerformances(graph, input.map(p => p.id))
    assert.equal(points(graph)[2].actorId, undefined)
    assert.ok(!points(graph).some(p => p.performance?.kind === 'receipt' && p.performance.id === input[2].id))
    if (at === 0) assert.equal(points(graph)[0].performance, undefined)
  }
  const listed = rows(opening, check, missed, '查到三笔付款。')
  const extended = stage(listed)
  points(extended)[2].withdrawn = true
  stagePerformances(extended, listed.map(p => p.id))
  assert.equal(points(extended)[2].actorId, undefined)
  assert.equal(points(extended)[3].actorId, undefined)

  const input = rows(opening, check, missed)
  const graph = stage(input, () => true)
  stagePerformances(graph, input.map(p => p.id), undefined, undefined, () => false)
  assert.equal(points(graph)[2].actorId, undefined)
  assert.equal(points(graph)[0].performance.id, input[1].id)
  assert.equal(points(graph)[0].performance.lookup, '')
  stagePerformances(graph, input.map(p => p.id), undefined, undefined, () => true)
  assert.equal(points(graph)[2].performance, undefined)
  assert.equal(points(graph)[2].actorId, input[0].id)
})
