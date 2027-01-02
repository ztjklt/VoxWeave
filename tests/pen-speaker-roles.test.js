import test from 'node:test'
import assert from 'node:assert/strict'
import { motionPoint } from '../src/motionScore.js'
import { literalWordOffset } from '../src/pen/catalog.js'
import { illustrationCue, literalSubject } from '../src/pen/library.js'
import { pictureFor, retainedPicture } from '../src/motion/album.js'

const card = label => ({id:'p',label,text:label,role:'claim',panel:true,kind:'note',compact:true,w:632,h:270})
const compose = node => motionPoint(node,{id:'t',label:'片段 1'})

test('职业前缀不借用职业的身份，也不将完整职业当成器材',()=>{
  for (const [person,work] of [
    ['摄影师','摄影'],['摄影记者','摄影'],['摄影家','摄影'],['摄影爱好者','摄影'],
    ['设计师','设计'],['建筑师','建筑'],['工程师','工程'],['技术员','技术'],['管理员','管理'],['维修工','维修'],
  ]) {
    const text = person+'在等我。'
    assert.equal(literalWordOffset(text,person),0)
    assert.equal(literalWordOffset(text,work),-1)
    assert.equal(literalSubject(undefined,text,person),true)
    assert.notEqual(pictureFor(text)?.word,work)
    assert.equal(illustrationCue(card(text)),undefined)
    const shown = compose(card(text))
    assert.equal(shown.parts.join(''),text)
    assert.ok(shown.parts.includes(person),text)
    assert.notEqual(shown.parts[shown.anchor],work)
  }
  assert.equal(literalSubject('camera','摄影师在等我。','摄影师'),false)
  assert.equal(retainedPicture('摄影师在等我。',undefined,{picture:'camera',word:'摄影师'}),false)
  const sight = '建筑师指着这座建筑。'
  assert.equal(literalSubject('building',sight,'建筑',0),false)
  assert.equal(literalSubject('building',sight,'建筑',sight.lastIndexOf('建筑')),true)
  for (const text of ['摄影，师傅在教。','摄影师举起相机。','摄影师拍了张照。'])
    assert.equal(illustrationCue(card(text))?.id,'camera')
})

test('否定、数字、标点和动作重音保持原文边界',()=>{
  for (const text of ['摄影师没有离开。','建筑师报价 20 元。','我不清楚摄影师去了哪儿。','摄影，师傅在教。','工程师在这里吗？']) {
    const shown = compose(card(text))
    assert.equal(shown.parts.join(''),text)
    if (!text.includes('，')) assert.notEqual(shown.parts[shown.anchor],'摄影')
  }
  const node = card('设计师站起来给员工倒了杯茶。')
  const cue = illustrationCue(node)
  const shown = compose({...node,penKey:cue.id,penWord:cue.word})
  assert.equal(shown.parts.join(''),node.text)
  assert.ok(shown.parts.includes('设计师'))
  assert.equal(shown.parts[shown.anchor],cue.word)
})

test('实物指量短语和姿态限受词齐备的已发生动作，保留提议和否定',()=>{
  for (const [id,text] of [
    ['keyLoopPass','管理员把那一把钥匙放进旅客手里。'],['kittenTransfer','小朋友把这一只猫咪抱给了哥哥。'],
    ['kittenTransfer','家长把那一只小猫咪递到老师怀里。'],['keyLoopPass','师傅递给了助理那一串钥匙。'],
    ['keyLoopPass','爸爸站起来把钥匙交给邻居。'],['teaRefill','经理站起来为顾客斟了茶。'],
    ['teaRefill','设计师站起来给员工倒了杯茶。'],['kittenTransfer','店员站起来把小猫放进领养人怀里。'],
  ]) {
    const cue=illustrationCue(card(text))
    assert.equal(cue?.id,id,text)
    assert.ok(text.includes(cue.word))
  }
  for (const text of [
    '她把这一把数字钥匙发给邻居。','我正打算站起来把小猫抱给姐姐。','他拿着两串钥匙走了。','爸爸把这两只小猫抱给我。',
    '设计师要站起来为客人倒茶。','经理在屏幕上演示给来宾倒茶。','请让他站起来给我倒杯茶。','经理没有站起来给我倒茶。',
    '他对我说，房东把那一把钥匙交给我。','我指的是那一只猫咪的玩偶。','原图上，爸爸把这只小猫抱给了我。',
    '我来给你倒茶。','我起来给你倒茶。','你站起来给我倒茶！','我把那一只小猫抱给我。',
  ]) assert.ok(!['keyLoopPass','kittenTransfer','teaRefill'].includes(illustrationCue(card(text))?.id),text)
})
