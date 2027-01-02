import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'
import { spokenTopicLabels } from '../src/nameReview.js'
import { layoutField } from '../src/fieldLayout.js'
function live(...phrases) {
  const p = streamProjector('whisper-speakers')
  phrases.forEach((final,i) => p.advance({time:4200+i*4600, at:i*4.6, to:4.2+i*4.6, final, speaker:1}))
  const session = p.session()
  const shadow = createShadow(session.id, () => 0)
  shadow.sync(session.records)
  const projection = projectStage(stageView(session), shadow)
  return projection.graph
}
const intro = '这艘货轮起名叫春潮。'
const follow = '我们计划明天出港。'
test('口述名称被抬为标题后，下一句不会清除字形提示，画布数据不变', () => {
  for (const graph of [live(intro),live(intro,follow),live(intro,follow,'船长已经准备好了。')]) {
    const before = JSON.stringify(graph)
    const origins = spokenTopicLabels(graph)
    assert.deepEqual([...origins.values()],['春潮'])
    for (const simpleMotion of [true,false]) {
      const world = layoutField(graph,{ simpleMotion })
      const hub = world.nodes.find(n => n.kind === 'core' && origins.get(n.id) === n.label)
      assert.equal(hub?.label,'春潮')
    }
    assert.equal(JSON.stringify(graph), before)
  }
})
test('同名字、不同分支不会互相授权。校字或撤回后也不残留提示', () => {
  const graph = live(intro,follow)
  const publicTopic = graph.branches.find(b => b.label === '春潮')
  const id = publicTopic.id
  const second = structuredClone(publicTopic)
  second.id = id + '-other'
  const item = second.groups.flatMap(g => g.items).find(i => i.dictatedName)
  delete item.dictatedName
  graph.branches.push(second)
  assert.deepEqual([...spokenTopicLabels(graph)],[[id,'春潮']])
  for (const key of ['revoked','redacted','removed','blocked','noRecord','needsReview','withheld']) {
    for (const obj of [publicTopic, publicTopic.groups.find(g => g.items.some(i => i.dictatedName)),
      publicTopic.groups.flatMap(g => g.items).find(i => i.dictatedName)]) {
      obj[key] = true
      assert.equal(spokenTopicLabels(graph).size,0,key)
      delete obj[key]
    }
  }
  publicTopic.label = '春朝'
  assert.equal(spokenTopicLabels(graph).size,0)
})
test('问句或引用、普通词和缺少公开来源的名称不挂待核', () => {
  for (const line of ['这艘船起名叫春潮吗？','这是一道来自远方的春潮。','书上举例说“起名叫春潮”。']) {
    assert.equal(spokenTopicLabels(live(line,follow)).size,0,line)
  }
  const graph = live(intro,follow)
  graph.narrated = false
  assert.equal(spokenTopicLabels(graph).size,0)
  assert.equal(spokenTopicLabels(null).size,0)
})
