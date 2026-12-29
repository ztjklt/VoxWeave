import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { closingSummary } from '../src/engine/closingSummary.js'
import { projectStage } from '../src/engine/project.js'
import { spokenRevision } from '../src/engine/spokenEdits.js'
import { stageView } from '../src/editorial.js'
import { mergeTopics } from '../src/topicFlow.js'

const record = text => ({ text: text + '。', speaker: '同一讲者', recorded: true })
function start() {
  const live = {
    id: 'continued', speech: 'aliyun', writer: 'deepseek', title: '交流',
    records: [record('朝禾采购14台'), record('西岭采购14台')],
    outline: [
      { topicId: 't1', label: '朝禾', points: ['朝禾采购14台'], pointSources: [0] },
      { topicId: 't2', label: '西岭', points: ['西岭采购14台'], pointSources: [1] },
    ],
    sources: { 朝禾: [0], 西岭: [1] },
  }
  const journal = createShadow(live.id)
  journal.sync(live.records)
  function append(text, label) {
    const ref = live.records.push(record(text)) - 1
    journal.sync(live.records)
    const change = label
      ? mergeTopics(live, [{ label, points: [text], pointSources: [ref] }], [ref])
      : spokenRevision(live, [ref], journal.rows)
    assert.ok(change?.outline, text)
    Object.assign(live, change)
  }
  return { live, journal, append }
}
function read(live, journal = createShadow(live.id)) {
  journal.sync(live.records)
  const p = projectStage(stageView(live), journal)
  const visible = p.graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(i => i.text)))
  return { visible, closing: closingSummary(p, journal.rows) }
}

test('两笔同值采购轮流改口，保留更正当时各自有据的版本，重开只看最后一版', () => {
  const { live, journal, append } = start()
  for (const [text, first, second] of [
    ['朝禾调整为18台，西岭不变', 18, 14],
    ['朝禾不变，西岭改成24台', 18, 24],
    ['朝禾调整为21台，西岭不变', 21, 24],
    ['西岭改为26台', 21, 26],
    ['西岭不变，朝禾改成22台', 22, 26],
  ]) {
    append(text)
    const expected = ['朝禾采购' + first + '台', '西岭采购' + second + '台']
    for (const view of [read(live, journal), read(structuredClone(live))]) {
      assert.deepEqual(view.visible.slice().sort(), expected.slice().sort())
      for (const point of expected) assert.ok(JSON.stringify(view.closing).includes(point))
    }
  }
})
test('同一主体在后文新增独立的属性，不应导致此前无歧义的更正消失', () => {
  const { live, journal, append } = start()
  append('朝禾调整为18台，西岭不变')
  append('朝禾产量31台', '朝禾')
  const { visible } = read(live, journal)
  assert.ok(visible.includes('朝禾采购18台'))
  assert.ok(visible.includes('朝禾产量31台'))
  assert.ok(!visible.includes('朝禾采购14台'))
})
test('后续简短更正不得绕过此前已撤回、变版或伪造的同一条修订链', () => {
  for (const mutate of [
    s => { s.records[0].withdrawn = true },
    s => { s.records[1].private = true },
    s => { s.records[1].speakerReview = '短句' },
    s => { s.records[1].speaker = '另一位' },
    s => { s.records[2].text = '如果' + s.records[2].text },
    s => { s.records[2].text = s.records[2].text.replace('。', '吗？') },
    s => { s.spokenEdits[0].priorRevision++ },
    s => { s.spokenEdits[0].version++ },
    s => { s.spokenEdits[0].quote = '调整为18台' },
    s => { s.spokenEdits[0].pointId = 't2/0' },
    s => { s.spokenEdits[0].subject = '西岭' },
    s => { s.spokenEdits.reverse() },
  ]) {
    const { live, journal, append } = start()
    append('朝禾调整为18台，西岭不变')
    append('朝禾改为21台')
    mutate(live)
    for (const view of [read(live, journal), read(structuredClone(live))])
      assert.doesNotMatch(JSON.stringify(view), /朝禾采购(?:14|18|21)台/u, mutate.toString())
  }
})
