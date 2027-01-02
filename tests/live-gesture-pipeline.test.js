import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { planField } from '../src/engine/plan.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'

function atStage(phrases, update, reactions = true) {
  const stream=streamProjector('aliyun', reactions)
  Object.assign(stream.session(), {sceneMode:'talk',autoArt:true,artLimit:8})
  let previous, mark
  for (const [index, final] of phrases.entries()) {
    const {graph}=stream.advance({final, speaker:1, time:4000*index+3200, at:index*4, to:index*4+3})
    const planned=planField(graph,null,null,{sessionId:'local'},4000*index+3200).graph
    previous=stabilizeField(planned,previous)
    mark=previous.branches.flatMap(b=>b.groups.flatMap(g=>g.items)).find(n=>n.id===previous.activeId)
  }
  update?.(mark)
  const before=structuredClone(previous)
  const stage=layoutField(previous,{simpleMotion:true})
  assert.deepEqual(structuredClone(previous),before)
  return {node:stage.byId.get(stage.activeId),mark,graph:previous}
}

test('现场排版后，普通文本样式不会盖住盖章或贴海报的手',()=>{
  for(const [line,id] of [
    ['她在卡片上盖了个章。','paperStamp'],
    ['同学用印章在卡片上盖章。','paperStamp'],
    ['哥哥把海报贴到了墙上。','posterCorners'],
  ]){
    const {node,mark}=atStage(['我们去美术室。',line])
    assert.equal(mark.visual,'text')
    assert.equal(mark.mark,null)
    assert.equal(node.penKey,id,line)
    assert.equal(node.label,line.slice(0,-1))
    for(const flags of [{manual:true},{other:true},{visual:'pair'},{mark:{kind:'metric'}},{visualLabel:'稿件'},
      {allowArt:false},{actorId:'v5'},{generated:true},{artSlot:{}},{private:true}]) {
      const q=atStage([line],p=>Object.assign(p,flags))
      assert.notEqual(q.node?.penKey,id,JSON.stringify(flags))
    }
  }
})

test('实时排版后，有合适画就画主体，缺图时原句的重音仍在主体上',()=>{
  const {node}=atStage(['图书馆里摆着一架竖琴。'])
  assert.equal(node.performance?.accent,'竖琴')
  const violin=atStage(['小提琴放在教室里。'])
  assert.equal(violin.node.penKey,'violin')
})

test('早先一句被保护后，新的完整实物动作可单独画，早先的原话和旧图都不回来',()=>{
  const prior='账号只留在这里。'
  for (const [next,id] of [
    ['我在台上按下了秒表。','stopwatchPress'],
    ['老师拿蜡笔拓印了一片树叶。','leafFrottage'],
    ['我在卡片上盖章。','paperStamp'],
  ]){
    const {node,graph}=atStage([prior,next])
    assert.equal(graph.reactions,false)
    assert.equal(graph.speakerReactions,true)
    assert.ok(!JSON.stringify(graph).includes('账号'))
    assert.equal(node.penKey,id,next)
    assert.equal(node.label,next.slice(0,-1))
    assert.notEqual(atStage([prior,next],null,false).node?.penKey,id)
    for(const flags of [{manual:true},{replyTo:'earlier'},{paperQuiet:true},{sourceId:'old'},
        {private:true},{partial:true},{artSlot:{}},{image:'original'},{reactions:false},{paperProof:true}]){
      const q=atStage([prior,next],p=>Object.assign(p,flags))
      assert.notEqual(q.node?.penKey,id,JSON.stringify(flags))
    }
  }
  for (const other of ['听说我按下了秒表。','我没有按下秒表。','明天我按下秒表。','我按下了秒表吗？','我把自己忙成八爪鱼了。']) {
    const {node}=atStage([prior,other])
    assert.notEqual(node?.penKey,'stopwatchPress',other)
    assert.ok(!node?.mood,other)
  }
})
