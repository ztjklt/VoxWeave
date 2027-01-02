import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { motionFocus } from '../src/motionScore.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
function stage(final) {
  const p=streamProjector('aliyun')
  const graph=p.advance({final,at:.1,to:4.5,time:5000}).graph
  return layoutField(stabilizeField(graph),{simpleMotion:true})
}
const view = final => motionFocus(stage(final))
test('开讲的引导词保留原文，将短话题完整标出',()=>{
  for (const [intro, subject] of [
    ['今天我们来讲讲','活动室'],['我们讲一讲','家具模型'],['现在我讲一下','来龙去脉'],
    ['我来讲讲','角色分工'],['我们先来讲讲','节水'],['今天咱们一起讲一讲','云的形状'],
    ['我们来讲讲','居民委员会'],['我们聊一聊','认识边界'],['我们谈谈','服务流程'],
  ]) {
    const t=intro+subject
    const world=stage(t+'。')
    const shot=motionFocus(world)
    if (intro==='我们谈谈') {
      const node=world.byId.get(world.activeId)
      assert.equal(node.label,t)
      assert.equal((world.byId.get(node.inside) || world.byId.get(node.owner)).label,subject)
      continue
    }
    assert.ok(shot,t)
    assert.equal(shot.parts.join(''),t)
    assert.equal(shot.parts[shot.anchor],subject,t)
  }
})
test('话题重音不把转述、否定、未决状态、金额、灵活问法改成肯定名词',()=>{
  for(const t of ['我想跟大家讲讲部分结果还没确认','他跟我们说说下个月的计划','我来讲讲别人的原话',
    '今天我们来讲讲不是我的计划','他问我们要不要讲讲活动室','今天我们来讲讲换乘路线吗',
    '今天我们来讲讲可能的安排','今天我们来讲讲活动室要关门','今天我们来讲讲还没定的方案',
    '现在我来说说他讲了什么','今天我们来讲讲不在场的同学','今天我们来讲讲什么时候退出',
    '我讲一下第二笔30元的去处','我们来讲讲延期这件事','我来讲讲为什么不能这样做']) {
    const shot=view(t+'。')
    if(!shot) continue
    assert.ok(!/^(?:来讲|讲讲|讲一讲|说一下|先说|我来讲|说说|讲一下)$/u.test(shot.parts[shot.anchor]),t)
    assert.ok(!['活动室要关门','下个月的计划','部分结果还没确认','可能的安排','还没定的方案','不在场的同学','什么时候退出'].includes(shot.parts[shot.anchor]),t)
  }
  const art=view('现在我们来说说自行车的车轮。')
  assert.equal(art.parts[art.anchor],'自行车')
})
