import {test} from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { projectStage } from '../src/engine/project.js'
import { identifyTopics } from '../src/topicFlow.js'
import { stageView } from '../src/editorial.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { illustrationCue, playfulInk } from '../src/pen/library.js'

function deliver(...words) {
  let talk = { id:'paper', title:'现场', theme:'ink', writer:'excerpt', speech:'whisper',
    outline:[], records:[], photos:{}, sources:{} }
  const shadow = createShadow(talk.id, () => 0)
  for (const text of words) {
    const row = {text, recorded:true}
    const records = [...talk.records, row]
    shadow.sync(records)
    const next = recordedExcerpt(talk, row, records.length-1, shadow.rows)
    talk = { ...talk, ...next, outline:identifyTopics(next.outline), records }
  }
  shadow.sync(talk.records)
  const graph = projectStage(stageView(talk), shadow).graph
  const world = layoutField(stabilizeField(graph), {simpleMotion:true})
  return world.byId.get(world.activeId)
}
const cue=(label,detail,extra)=>illustrationCue({
  kind:'note', id:'test', label, detail, w:640, panel:true, role:'claim', ...extra,
})?.id

test('只有同一句公开自嘲保留在原文开头的笑声，才可为图提供语气',()=>{
  const title='我俩撞衫了'
  const phrase='哈哈，'+title+'。'
  const node=deliver(phrase)
  assert.equal(node.label,title)
  assert.equal(node.detail,phrase)
  assert.equal(node.penKey,'twinShirts')
  assert.equal(deliver('嘿嘿，我们俩比心又歪了。').penKey,'missedHeart')
  assert.equal(deliver('哈哈，我又偷偷吃夜宵。').penKey,'clockSnack')
  assert(!playfulInk(deliver('哈哈。',title+'。').penKey))
  assert(!playfulInk(deliver('医院里有病人。',phrase).penKey))
  for(const source of [undefined, title, '第一个人说哈哈，'+title, '哈哈，'+title+'吗？',
    '哈哈，'+title+'？','哈哈，'+title+'。其实是认错了。','哈哈，'+title+'，'+title,
    '哈哈，'+title+'。不要记录','哈哈，朋友说'+title,'哈哈，'+title+'要收五十元。']){
    assert(!playfulInk(cue(title,source)), source)
  }
  for(const flag of [{reactions:false},{speakerReactions:false},{paperQuiet:true},{draft:true},
    {revoked:true},{image:'explicit'},{private:true},{withdrawn:true}]){
    assert(!playfulInk(cue(title,phrase,flag)))
  }
})

test('讲解动作不能盖过被讲解的实物或替严肃事件添加趣味图',()=>{
  assert.equal(deliver('接下来是现场问答。').penKey,'floorQuestions')
  assert.equal(deliver('现在我们来做个实物演示。').penKey,'showLever')
  for(const [text,wrong] of [
    ['现场演示怎么使用扫描仪。','showLever'],
    ['主持人宣布现场问答取消了。','floorQuestions'],
    ['讲解员展示了青铜器。','exhibitGuide'],
    ['今天我们准备了一个小组讨论的流程图。','discussionCircle'],
    ['这次事故中，围在一起讨论。','discussionCircle'],
    ['我想要边说边画这把小提琴。','boardSketch'],
  ]) assert.notEqual(deliver(text)?.penKey,wrong,text)
})

test('个人演讲中的顺序词保留在原句上，明确步骤保留原有身份及画法',()=>{
  const step = {sceneLabel:'步骤'}
  for(const [line,id]of [
    ['首先是手语翻译','signInterpreter'],
    ['接下来是小组讨论','discussionCircle'],
    ['然后是现场问答','floorQuestions'],
    ['最后请大家参加现场问答',undefined],
  ]) assert.equal(cue(line,line+'。',step),id,line)
  const text='接下来是小组讨论'
  for(const extra of [
    {role:'reported'},{sceneLabel:'回应'},{sceneLabel:'案例'},{sceneLabel:'提问'},
    {sceneLabel:'结论'},{sceneLabel:'步骤',replyTo:'a'},{listPart:true},{ordinal:1},
    {mark:{}},{formula:true},{image:'manual'},{artSlot:{state:'pending'}},
    {paperQuiet:true},{detail:'据传，'+text+'。'},{pending:true,provisional:true}
  ]) assert(!cue(text,text+'。',{...step,...extra}))
})
