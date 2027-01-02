import { test } from 'node:test'
import assert from 'node:assert/strict'
import { oralReport } from '../src/engine/claimScope.js'
import { streamProjector } from '../scripts/motion/live/projector.js'

const openers = [
  '接下来我们来讲讲花园里的果树。',
  '现在我们来说说自行车的车轮。',
  '今天咱们一起讲一讲云的形状。',
  '我们先来讲讲节水。',
  '下面我给大家讲个故事。',
  '我们来讲讲居民委员会。',
  '我想跟大家说一下折纸的步骤。',
  '这次我先来说说换乘路线。',
  '现在我讲一下来龙去脉。',
  '我来讲讲角色分工。',
  '我们讲一讲家具模型。',
  '好，咱们接着说说新的课程。',
  '校长从讲台走下来了。',
  '同伴在讲台旁铺好毯子。',
  '小贺在讲台上摊开地图。',
  '在讲台上，班长举起了风筝。',
  '我差一点说出了结果。',
  '我又说得太快了。',
  '我们来看看一边讲一边做。',
  '边说边走。',
  '这一次轮到你来讲。',
  '我们来看看换你来讲。',
  '请下一位发言人上台讲。',
]
const quotes = [
  '工友说说不准会停工。',
  '负责人说我们来讲讲咖啡。',
  '这次小陈来讲讲桥梁修复。',
  '我给大家讲个故事，馆长告诉我们明天开门。',
  '我们来讲讲老潘说的事。',
  '接下来我们说说管理员提到的例子。',
  '今天咱们一起讲一讲小邹认为不错的线路。',
  '现在我们来讲讲“回归”这个词。',
  '我们组长说发车时间改了。',
  '我跟大家说过，林叔讲过这件事。',
  '同学对我们说，安全最重要。',
  '我们来讲讲角色分工。摄影师说现在要换场。',
  '小贺在讲台上说下午停电。',
  '他在客厅讲台风的来历。',
  '小周讲台风快要来了。',
  '小周边说边写，合伙人表示愿意参加。',
  '我差点说出王叔提到的计划。',
  '请下一位发言人上台讲，他说昨天的事还没完。',
  '议程换你来讲，副班长提到教室停电。',
  '上台讲的时候老师说今天放学早。',
]
test('讲者主动介绍话题时，不给公开句强加第三方的声音', () => {
  assert.deepEqual(openers.filter(s => oralReport(s)), [])
})
test('保留第三人、引用、引入话题之后的另一个说话人', () => {
  assert.deepEqual(quotes.filter(s => !oralReport(s)), [])
})
test('实际收句的下一句可以选择手绘，不靠解除转述的保护来配图', () => {
  const live=streamProjector('whisper-speakers')
  const contents=['同学说街角的花店已经关门。','现在我们来讲讲自然博物馆。']
  const points=contents.map((final,i)=>{
    const {graph}=live.advance({id:'p'+i,final,speaker:1,at:i*4,to:i*4+2.4,time:i*4000+2580})
    return graph.branches.flatMap(b=>b.groups).flatMap(g=>g.items).find(p=>p.id===graph.activeId)
  })
  assert.equal(points[0]?.role, 'reported')
  assert.equal(points[1]?.role, 'claim')
  assert.equal(points[1]?.sceneLabel, undefined)
})
