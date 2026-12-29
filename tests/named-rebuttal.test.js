import test from 'node:test'
import assert from 'node:assert/strict'
import { projectKnowledge } from '../src/engine/project.js'

function twoSides(heard, first, second, change = {}) {
  const rows = [{ text: heard, sourceId: 'one', speaker: '甲', revision: 1, order: 1, ...change }]
  const points = [first, second].map((text, i) => ({ text, id: 'c' + i, refs: ['one'] }))
  const topics = [{ id: 't', label: '讨论意见', refs: ['one'], points }]
  return projectKnowledge({ rows, topics, base: { title: '讨论' }, now: 1000 })
}
const a = '有人认为机械设备已经停机'
const b = '我们不同意，维修线仍在工作'
const quote = a + '。可是' + b + '。'
test('转述与回应均有独立原话，反驳从回应指向转述，不能反转或升级成事实', () => {
  for (const [speaker, voice, cue] of [
    ['有人认为', '我们不同意', '可是'],
    ['她说', '我不同意', '但是'],
    ['他们认为', '我们不赞同', '然而'],
  ]) {
    const left = speaker + '全部列车已经停运'
    const right = voice + '，夜班仍在运行'
    const row = left + '。' + cue + right + '。'
    for (const reversed of [false, true]) {
      const x = twoSides(row, ...(reversed ? [right, left] : [left, right]))
      const answer = reversed ? 'c0' : 'c1'
      const report = reversed ? 'c1' : 'c0'
      const edges = x.knowledge.edges
      assert.equal(x.knowledge.nodes.find(n => n.id === report)?.role, 'reported')
      assert.deepEqual(edges.map(e => [e.kind, e.from, e.to]), [['rebut', answer, report]])
      assert.equal(edges[0].refs[0].sourceId, 'one')
      assert.equal(edges[0].refs[0].revision, 1)
      assert.deepEqual(x.graph.links.map(e => [e.kind, e.from, e.to]), [
        ['rebut', x.publicIds.get(answer), x.publicIds.get(report)],
      ])
    }
  }
})
test('任一侧丢失归属、否定、数字、主体或明确上下文，都不能把两句强连起来', () => {
  for (const [row, left, right, options] of [
    [quote, '机械设备已经停机', b], [quote, a, '维修线仍在工作'],
    [quote, a, b.replace('我们', '我')], [quote, a.replace('有人', '她'), b],
    [quote, a.replace('停机', '开机'), b], [quote, a, b.replace('维修线', '传送带')],
    [quote, a, b.replace('仍', '5人仍')], [quote, a.replace('已经', '还没'), b],
    [quote, a, b.replace('不同意', '同意')], [quote, a, b.replace('仍在', '不再')],
    [quote.replace('已经', '可能'), a, b], [quote.replace('可是', '如果'), a, b],
    ['据说' + quote, a, b], ['举个例子，' + quote, a, b],
    [quote.replace('。可是', '。另有一件事。可是'), a, b],
    [quote.replace('停机。', '停机？'), a, b], [quote.replace('工作。', '工作吗？'), a, b],
    [quote + '刚才说错了。', a, b], ['不要上屏。' + quote, a, b], ['「' + quote + '」', a, b],
    [quote, a, b, { private: true }], [quote, a, b, { withdrawn: true }],
    [quote, a, b, { partial: true }], [quote, a, b, { speakerReview: true }],
  ]) {
    const x = twoSides(row, left, right, options)
    assert.deepEqual(x.graph.links, [], [row, left, right, JSON.stringify(options)].join(' · '))
  }
})

test('计划、被提问的说法和事后否认不能因为出现转折词而直接连线', () => {
  for (const left of [
    '有人认为要是设备停机就需检修', '她说假定日班已经结束', '他们认为或许会取消末班车',
    '他说是否需要继续封闭站台', '有人说据传通行时间已经改变', '他说她认为暖气已经关了',
  ]) {
    const result = twoSides(left + '。可是' + b + '。', left, b)
    assert.deepEqual(result.graph.links, [], left)
  }
  for (const after of ['这种说法有误。', '但这只是一个假设。', '我撤回刚才所说的。']) {
    assert.deepEqual(twoSides(quote + after, a, b).graph.links, [], after)
  }
  const right = '我不同意，如果明天停机另行通知'
  assert.deepEqual(twoSides(a + '，然而' + right + '。', a, right).graph.links, [])
})
