import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutField } from '../src/fieldLayout.js'
import { illustrationCue, spreadDrawing } from '../src/pen/library.js'

function page(text, word) {
  return { id:'p', owner:'p', kind:'spread', action:'introduce', picture:'book',
    word, label:word, accent:word, items:[], phrase:text, source:text, layout:'map' }
}

function projected(text, flags, before, after) {
  const claim = (id, text) => ({ id, role:'claim', text, detail:text })
  const item = { ...claim('p',text), performance:page(text,'教室'), ...flags }
  const items = [before && claim('a',before), item, after && claim('b',after)].filter(Boolean)
  const graph = { engineVersion:2, theme:'ink', narrated:true, sceneMode:'talk', activeId:'p',
    links:[], branches:[{id:'topic',label:'片段 1',groups:[{id:'g',label:'',items}]}] }
  const node = layoutField(graph,{simpleMotion:true}).byId.get('p')
  assert.equal(item.performance.word,'教室')
  return node
}

test('有了处所画，量词和位置也不能替代本句的授权', () => {
  for (const [text,id] of [['一台对讲机放在教室里。','walkieTalkie'],['雨衣挂在教室内。','raincoat']]) {
    assert.equal(projected(text).penKey,id)
    for (const flags of [{locked:true},{manual:true},{holdPenSubject:true},{source:'原稿'},
      {detail:'明天'+text},{performance:{...page(text,'教室'),action:'revise'}}])
      assert.equal(projected(text,flags).penKey,undefined,JSON.stringify(flags))
    assert.equal(projected(text,{},'下面是转述。').penKey,undefined)
    assert.equal(projected(text,{},undefined,'刚才口误了。').penKey,undefined)
  }
})

test('同一处所可以是到访对象，也可以只交代活动发生在哪里', () => {
  const draw = (text, fields) => spreadDrawing(Object.freeze({...page(text,'教室'),...fields}))?.[0]
  assert.equal(draw('我们刚刚走进教室。'),'classroom')
  for (const [text,id] of [['教室里的学生正在抄笔记。','notebook'],
    ['学生在教室里专心阅读。','study'],['教室里的老师正在翻译一篇短文。','languagePair']]) {
    assert.equal(draw(text),id,text)
    assert.equal(spreadDrawing(projected(text).performance)?.[0],id,text)
    assert.equal(spreadDrawing(projected(text,{},'下面是转述。').performance),undefined)
    assert.equal(spreadDrawing(projected(text,{manual:true}).performance),undefined)
    for (const flags of [{manual:true},{locked:true},{holdPenSubject:true},{artSlot:{}},
      {paperQuiet:true},{withdrawn:true},{source:'讲者已经改口。'}])
      assert.equal(draw(text,flags),undefined,JSON.stringify(flags))
    const cue = illustrationCue({id:'p',kind:'note',panel:true,w:640,text,label:text,role:'claim'})
    assert.notEqual(cue?.id,'classroom',text)
  }
  for (const text of ['教室里的老师准备翻译一篇短文。','教室里的学生正在研究阅读技巧。',
    '线上教室里的学生正在抄笔记。','教室里的学生正在抄笔记的目录。'])
    assert.equal(draw(text),undefined,text)
})
