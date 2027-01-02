import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { stabilizeField, layoutField } from '../src/fieldLayout.js'
import { spokenTopicLabels } from '../src/nameReview.js'
import { namingOnly } from '../src/namingOrigin.js'
import { motionFocus } from '../src/motionScore.js'

function listen(speech, final) {
  const s = streamProjector(speech)
  s.advance({time:3000,at:0.1,to:3.0,final:'我们给这次活动想了个名字。'})
  return s.advance({time:6000,at:3.5,to:5.7,final}).graph
}
test('听写未区分说话人时留住命名原话，不把里面的名词截为标题，不借前一句署名',()=>{
  for(const speech of ['aliyun','whisper','whisper-speakers']) for (const t of [
    '叫机器人学院。','叫海洋日记。','叫时间银行。','叫自行车。','叫云端咖啡。','叫水彩画。'
  ]) {
    const g=listen(speech,t)
    const b=g.branches.at(-1)
    const n=b?.groups.at(-1).items.at(-1)
    assert.equal(n?.text,t.slice(0,-1),t)
    assert.equal(n.dictatedName, undefined)
    assert.equal(spokenTopicLabels(g).size,0)
    assert.equal(n.performance,undefined,t)
    assert.equal(n.image,undefined,t)
    assert.equal(b.subjectTitle,undefined,t)
    for(const simpleMotion of [false,true]){
      const w=layoutField(stabilizeField(g),{simpleMotion})
      const item=w.byId.get(n.id)
      assert.equal(item.label,n.text)
      assert.ok(!item.image && !item.folio && !item.performance?.picture,t)
    }
  }
})
test('点单、喊人、使唤和完整动作不算命名片段',()=>{
  for(const phrase of ['叫我去开门','叫一辆出租车','叫外卖','叫了两份午餐','叫机器人把箱子搬走','叫机器人关灯',
    '叫朋友把咖啡递过来','叫学生搬椅子','叫服务员结账','叫司机回来','叫同事帮忙','叫醒孩子','叫醒闹钟',
    '叫摄影师来拍合照','叫妈妈拿杯水','叫老师看看','叫小王给我打电话','叫他们一起推柜子','叫快递来取件',
    '叫停项目','叫好声不断','我们拿起水彩画','今天讲机器人','他叫我看看船']) assert.equal(namingOnly(phrase),false,phrase)
})

test('暂时只有命名下半句时不只突出词尾，长名称可以不着色', () => {
  for(const [text,expected] of [
    ['叫机器人学院。','机器人学院'], ['叫做开源学习小组。','开源学习小组'],
    ['叫黑色咖啡。','黑色咖啡'],['叫时间银行。','时间银行'],['叫作大家一起读。','大家一起读'],
    ['叫人工智能与写作训练营。',undefined],['叫未来生活创意训练营。',undefined],
    ['叫做人工智能与写作训练营。','人工智能与写作训练营'],
  ]) {
    const g=listen('aliyun',text)
    const shot = motionFocus(layoutField(stabilizeField(g),{simpleMotion:true}))
    assert.equal(shot.parts.join(''),text.slice(0,-1))
    // An explicit definition can already use the dedicated nameplate.
    assert.equal(shot.naming?.label ?? shot.parts[shot.anchor],expected)
  }
})

test('旧版本的自动配图和同名短标题退场，手选图不受影响',()=>{
  for (const manual of [false,true]) {
    const g = listen('aliyun','叫机器人学院。')
    const b = g.branches.at(-1)
    const n = b.groups.at(-1).items.at(-1)
    n.image = '/art/ink-factory.webp'
    if (manual) n.manualPhoto = true
    else {
      b.subjectTitle = '机器人'
      n.autoPhoto = true
      n.performance={kind:'spread',id:n.id,owner:n.id,action:'introduce',label:'机器人',word:'机器人',
        phrase:n.text,source:n.text,items:[],picture:'workshop'}
    }
    const w = layoutField(stabilizeField(g),{simpleMotion:true})
    const card = w.byId.get(n.id)
    assert.equal(card.image,manual?n.image:undefined)
    assert.equal(card.performance,undefined)
    assert.equal(n.image,'/art/ink-factory.webp')
  }
  for(const text of ['叫做老师的花园','称作外卖经济','名为点灯人','叫作大家一起读']) assert.equal(namingOnly(text),true)
})
