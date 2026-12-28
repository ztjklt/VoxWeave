import test from 'node:test'
import assert from 'node:assert/strict'
import { localCard } from '../src/engine/liveTurns.js'
import { literalTurn, mergeTopics } from '../src/topicFlow.js'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'

const note = '2018年的时候国务院已经出了一个文件就会加强对滨海湿地的保护'
const fixed = note.replace('2018', '2017')
const correction = '口误，刚才不是2018年，是2017年。'
const oldPoint = '2018年国务院发文加强滨海湿地保护'
const newPoint = oldPoint.replace('2018', '2017')
const row = (text, extra) => ({ text, recorded: true, speaker: '发言人3', ...extra })
const session = () => ({
  id: 'policy', title: '现场记录', writer: 'qwen', speech: 'whisper-speakers',
  theme: 'ink', outline: [], sources: {}, records: [],
})
function publish(s, text, extra) {
  const ref = s.records.push(row(text, extra)) - 1
  const card = localCard(s, [ref])
  assert.ok(card)
  Object.assign(s, mergeTopics(s, [card], [ref]))
}
function visible(s) {
  const adapter = createShadow(s.id)
  adapter.sync(s.records)
  const { graph } = projectStage(stageView(s), adapter)
  return graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items.map((i) => i.text)))
}

test('同人明确收回旧年后即时停显，完整重述才绑定新来源', () => {
  const s = session()
  publish(s, note)
  const topicId = s.outline[0].topicId
  assert.deepEqual(visible(s), [oldPoint])
  s.records.push(row(correction))
  assert.deepEqual(visible(s), [])
  assert.ok(literalTurn(s, s.records[1], 1))
  assert.equal(s.records[0].text, note)
  assert.equal(s.outline[0].points[0], oldPoint)
  s.records[1] = row(correction, { withdrawn: true })
  assert.deepEqual(visible(s), [oldPoint])
  s.records[1] = row(correction)
  publish(s, fixed)
  assert.deepEqual(visible(s), [newPoint])
  assert.equal(s.outline[0].topicId, topicId)
  assert.deepEqual(s.outline[0].pointSources, [2])
  assert.deepEqual(s.sources.政策变化, [2])
  assert.equal(s.records.length, 3)
  Object.assign(s, mergeTopics(s, [localCard(s, [2])], [2]))
  assert.deepEqual(s.outline[0].points, [newPoint])
})

test('独立发布、不同事件、不同部门及其他政策的来源保留', () => {
  const s = session()
  publish(s, note.replace('国务院', '市政府'))
  publish(s, note.replace('滨海湿地', '土地'))
  publish(s, note)
  s.records.push(row(correction))
  publish(s, fixed)
  assert.deepEqual(s.outline[0].points, ['2018年市政府发文加强滨海湿地保护', '2018年国务院发文加强土地保护', newPoint])
  assert.deepEqual(s.sources.政策变化, [0, 1, 4])
  const separate = session()
  publish(separate, note)
  publish(separate, fixed)
  assert.deepEqual(visible(separate), [oldPoint, newPoint])
  const different = session()
  publish(different, note)
  different.records.push(row(correction))
  publish(different, fixed.replace('国务院', '市政府'))
  assert.deepEqual(different.outline[0].pointSources, [0, 2])
  assert.deepEqual(visible(different), ['2017年市政府发文加强滨海湿地保护'])
})

test('新年份有独立原声支持时保留其来源，重复处理不复活被撤年份', () => {
  const s = session()
  publish(s, fixed)
  publish(s, note)
  s.records.push(row(correction))
  publish(s, fixed)
  assert.deepEqual(visible(s), [newPoint])
  assert.deepEqual(s.outline[0].pointSources, [0])
  assert.deepEqual(s.sources.政策变化, [0, 3])
  Object.assign(s, mergeTopics(s, [localCard(s, [3])], [3]))
  assert.deepEqual(visible(s), [newPoint])
})

test('未指明旧年、来源有歧义或两句不相邻时不自动撤年', () => {
  for (const candidate of [
    row('刚才说错了，是2017年'), row('不是2018年，是2017年吗？'), row('口误，不是2019年，是2017年'),
    row(correction, { speaker: '发言人1' }), row(correction, { partial: true }),
    row(correction, { private: true }), row(correction, { speakerReview: 'unknown' }),
  ]) {
    const s = session()
    publish(s, note)
    s.records.push(candidate)
    assert.deepEqual(stageView(s).outline[0].points, [oldPoint], candidate.text)
  }
  for (const alter of [
    (s) => s.records.push(row('我接着讲下一个文件')),
    (s) => { delete s.outline[0].pointSources },
    (s) => { s.outline[0].pointSources.push(0); s.outline[0].points.push('同段另一条政策') },
    (s) => { s.outline.push({ label: '另一项政策', points: ['同段的另一个结论'] }); s.sources.另一项政策 = [0] },
    (s) => { s.records[0] = row(note, { speaker: '' }) },
  ]) {
    const s = session()
    publish(s, note)
    alter(s)
    s.records.push(row(correction))
    assert.ok(stageView(s).outline[0].points.includes(oldPoint))
  }
})
