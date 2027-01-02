import test from 'node:test'
import assert from 'node:assert/strict'
import { illustrationForLabel } from '../src/illustrationLexicon.js'
import { fieldIllustrations } from '../src/fieldIllustrations.js'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { spreadDrawing } from '../src/pen/library.js'

function picture(text, sceneMode) {
  const point = { id:'p', role:'claim', text }
  const graph = { id:'g', theme:'ink', sceneMode, engineVersion:2,
    reactions:true, narrated:true, activeId:point.id, title:'', links:[],
    branches:[{ id:'b', label:'片段 1', groups:[{ id:'g1', label:'', items:[point] }] }] }
  stagePerformances(graph,[point.id])
  const n = layoutField(graph,{ scenes:true, simpleMotion:true }).byId.get(point.id)
  const fallback = fieldIllustrations([n]).get(n.id)
  return n.penKey ?? spreadDrawing(n.performance)?.[0] ?? fallback?.kind ?? fallback?.landscape
}

test('发言的引入语不能把陌生话题都画成圆桌，后面的具体名词照常选图', () => {
  for (const label of [
    '下面讨论蒸发和凝结。', '现在我们来讨论候鸟迁徙。', '这一部分讨论发音。',
    '我们接着讨论常绿树。', '下一章重点讨论摩擦力。', '本节我们一起讨论潮汐。',
    '接下来，咱们先讨论惯性。', '讨论区开放了。', '讨论帖已经置顶。',
  ]) {
    assert.notEqual(illustrationForLabel(label),'circle',label)
    for (const mode of ['auto','talk'])
      assert.ok(!['meeting','discussionCircle','circle'].includes(picture(label,mode)),label)
  }
  for (const [text,id] of [
    ['接下来讨论无线路由器。','router'],['先讨论无人机。','drone'],['我们来讨论自行车。','bike'],
  ]) for (const mode of ['auto','talk']) assert.equal(picture(text,mode),id,text)
})

test('保留真正的讨论场景和可落笔的具体物件', () => {
  for (const label of ['小组讨论已经结束。','大家围坐着讨论。','参加座谈会。','我们讨论了一下午。','他主持讨论。'])
    assert.equal(illustrationForLabel(label),'circle',label)
  assert.equal(illustrationForLabel('接着讨论幻灯片。'),'slides')
  assert.equal(illustrationForLabel('先讨论收音机的构造。'),undefined)
  assert.equal(illustrationForLabel('收音机旁边有一支话筒。'),'mic')
  assert.equal(illustrationForLabel('录音和收音。'),'mic')
})
