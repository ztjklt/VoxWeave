import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { stabilizeField, layoutField } from '../src/fieldLayout.js'
import { motionFocus, soloName } from '../src/motionScore.js'
import { spokenTopicLabels } from '../src/nameReview.js'

function titleGraph(text, prefix) {
  const p = streamProjector('whisper-speakers')
  if (prefix) p.advance({ time: 2100, at: 0, to: 2, final: prefix, speaker: 1 })
  return p.advance({ time: 4100, at: 2, to: 4, final: text, speaker: 1 }).graph
}
const note = graph => graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
  .find(v => v.id === graph.activeId)
const titles = ['叫智能体训练营。', '叫机器人学院。', '叫智能手机应用。', '叫水彩画。']
const before = '我们给这次活动想了个名字。'

test('现场口述名称不因包含产品词就被制作成物件表演或重复配图', () => {
  for (const phrase of titles) {
    const graph = titleGraph(phrase, before)
    const p = note(graph)
    assert.equal(p.dictatedName, true, phrase)
    assert.equal(p.performance, undefined, phrase)
    assert.ok(spokenTopicLabels(graph).size)
    const world = layoutField(stabilizeField(graph), {simpleMotion:true})
    assert.ok(soloName(world))
    assert.equal(motionFocus(world)?.naming?.heard, true)
  }
})

test('旧快照里留有插画时，口述名字在两种跟随模式里都保留字形来源', () => {
  for (const phrase of titles) {
    const graph = titleGraph(phrase, before)
    const p = note(graph)
    p.performance = {kind:'spread', id:p.id, owner:p.id, label:'机器人', word:'机器人',
      phrase:p.text, source:p.text, picture:'robot', action:'introduce', items:[]}
    for (const simpleMotion of [false,true]) {
      const w = layoutField(stabilizeField(graph), {simpleMotion})
      const n = w.byId.get(p.id)
      assert.equal(n.performance, undefined, phrase)
      assert.equal(n.dictatedName, true)
      assert.equal(n.label, p.text)
      assert.equal(motionFocus(w)?.naming?.heard, true, phrase)
    }
    assert.equal(note(graph).performance.picture,'robot')
  }
})
