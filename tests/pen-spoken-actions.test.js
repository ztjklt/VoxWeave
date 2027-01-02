import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutField } from '../src/fieldLayout.js'
import { stagePerformances } from '../src/motion/score.js'
import { illustrationCue, inkSubject, penCatalog, playfulInk } from '../src/pen/library.js'

const note = (label,extra={}) => ({
  id:'p',kind:'note',panel:true,role:'claim',w:632,label,text:label,...extra,
})
const drawn = cue => cue?.pose ?? cue?.id
function project(text,sceneMode,extra={},flags={}) {
  const point={id:'p',role:'claim',text,...extra}
  const graph={id:'g',engineVersion:2,theme:'ink',narrated:true,activeId:'p',title:'',links:[],
    branches:[{id:'b',label:'片段 1',groups:[{id:'a',label:'',items:[point]}]}],sceneMode,...flags}
  stagePerformances(graph,['p'])
  const before=structuredClone(graph)
  const row=layoutField(graph,{simpleMotion:true,scenes:true}).byId.get('p')
  assert.deepEqual(graph,before)
  if (row?.penKey) {
    const cue=illustrationCue(row)
    assert.equal(cue?.id,row.penKey,text)
    assert.equal(cue.word,row.penWord,text)
    assert.ok(row.label.includes(row.penWord),text)
    return drawn(cue)
  }
}

const events=[
  ['windowGust','保洁阿姨推开了那扇窗户'],
  ['clothSweep','室友把桌面擦了一遍'],
  ['thirstyBloom','她给两盆花浇了水'],
  ['tapeTrail','老师用胶带封了几个纸箱'],
  ['shelfSlide','我把这几本书放回了书架'],
  ['mapTable','爸爸在桌上摊开了那张地图'],
  ['paperCrunch','小许把那张白纸揉成了一团'],
  ['labelPeel','他给玻璃瓶贴上了一张标签'],
  ['fastenTurn','工人拧紧了这颗螺丝'],
  ['curlingNotes','学生在黑板上贴了两张便签'],
  ['appleTwist','我在果园里摘了三个苹果'],
  ['wokArc','哥哥在厨房里炒了一盘菜'],
  ['sinkRepair','师傅修好了水管'],
  ['clothesline','爸爸把两件衣服晾了起来'],
  ['liftReceiver','姐姐接了个电话'],
  ['liftReceiver','同事给我打了一通电话'],
  ['helloSleeve','小周向弟弟挥了挥手'],
  ['portraitFavor','同事帮我拍了一张照'],
  ['waterHandoff','爷爷递给奶奶一杯水'],
  ['waterHandoff','室友把一杯水递给了我'],
  ['waterHandoff','妈妈给妹妹递了杯水'],
  ['waterHandoff','弟弟递了杯水给哥哥'],
  ['wrenchHandover','李师傅把扳手递给了同事'],
  ['keyLoopPass','师傅给我递了一串钥匙'],
  ['petalOffer','邻居把这束花送给了老师'],
  ['kittenTransfer','小陈把小猫抱给了老李'],
  ['penOffer','朋友给我递了支笔'],
  ['handMic','老师递给学生一支麦克风'],
  ['handBook','同学给我递了一本书'],
  ['handAtlas','妹妹递了张地图给姐姐'],
]
const actionIds=new Set(events.map(([id])=>id))
test('口语的量词、补语和受方随原句复核，保留设备的原物件及交接画法',()=>{
  for (const [id,text] of events) {
    const cue=illustrationCue(note(text))
    assert.equal(drawn(cue),id,text)
    assert.ok(inkSubject(id))
    assert.equal(playfulInk(id),false)
    assert.ok(text.includes(cue.word))
    const saved=note(text,{penKey:cue.id,penWord:cue.word,detail:text+'。'})
    assert.equal(drawn(illustrationCue(saved)),id,text)
    assert.equal(illustrationCue(saved,new Set([cue.id])),undefined,text)
    assert.notEqual(drawn(illustrationCue({...saved,penWord:cue.word+'错'})),id,text)
    for (const mode of ['auto','talk']) assert.equal(project(text+'。',mode),id,text+' '+mode)
  }
  for (const [id,word] of [['clothSweep','把桌面擦了一遍'],['waterHandoff','给妹妹递了杯水'],
    ['handBook','给我递了一本书'],['liftReceiver','打了个电话']]) {
    assert.ok(!penCatalog.spokenFor(id).includes(word))
    assert.notEqual(drawn(illustrationCue(note(word))),id,word)
  }
})

test('听写截去时间仍验完整原文，不能从截去的部分借人物、消除否定或引语',()=>{
  for (const [id,text] of events) {
    const cue=illustrationCue(note(text))
    const card=note(text,{penKey:cue.id,penWord:cue.word})
    assert.notEqual(drawn(illustrationCue({...card,detail:'他刚才说，'+text+'。'})),id,text)
    for (const detail of ['我不确定，'+text+'。','明天，'+text+'。','请保留原图，'+text+'。',
      '昨天发生了事故，'+text+'。',text+'。'+text+'。',text+'，只是个比喻。']) {
      assert.notEqual(drawn(illustrationCue({...card,detail})),id,detail)
    }
  }
  for (const [id,text] of [['handBook','姐姐递给我一本书'],['waterHandoff','同事给我递了杯水'],
    ['mapTable','妹妹把那张地图铺开了']]) {
    assert.equal(drawn(illustrationCue(note(text,{detail:'昨天下午，'+text+'。'}))),id)
  }
  assert.notEqual(drawn(illustrationCue(note('给我递了杯水',{detail:'爸爸给我递了杯水。'}))),'waterHandoff')
})

test('同一画面关图、静默、手选、待审与过期回填不授权新动作',()=>{
  for (const [id,text] of events) {
    const original=illustrationCue(note(text))
    const saved=note(text,{penKey:original.id,penWord:original.word})
    for (const flag of ['manual','locked','paperProof','paperQuiet','paperSober','paperBlank','private',
      'withdrawn','live','partial','attachment','image','artSlot','manualCover','poster','redacted']) {
      assert.notEqual(drawn(illustrationCue({...saved,[flag]:true})),id,text+' '+flag)
    }
    for (const fields of [{manual:true},{owner:'other'},{source:'旧话'},{image:{}},{withdrawn:true},
      {paperSober:true},{locked:true},{action:'revise'},{items:[{}]}]) {
      const shot={kind:'spread',id:'p',owner:'p',source:text,phrase:text,action:'introduce',...fields}
      assert.notEqual(drawn(illustrationCue({...saved,performance:shot})),id,text+' '+JSON.stringify(fields))
    }
    for (const flags of [{reactions:false},{speakerReactions:false}])
      assert.notEqual(project(text,'talk',{},flags),id,text)
  }
})

test('没有匹配的实物、人物、视角或时态时不添加动作，保留自嘲语气门槛',()=>{
  for (const text of [
    '小助手给我递了杯水','我递给自己一支麦克风','我把一杯水递给我','妈妈给妈妈递了一杯水',
    '小李递给小李一本书','我递给了她一本电子书','机器人递给我一本书','我递给我两本书',
    '我把门禁卡递给了老师','爸爸递给奶奶一杯果汁','我递给我爸一张话筒','我递给她一部地图',
    '她给系统递了一把钥匙','同学递给我一支麦克风的照片','同事给语音助手打了个电话',
    '没有人接了个电话','他打了一个电话会议','她在网上的教室里贴了两张便签',
    '她把这张地图摊开了吗？','有人提醒我给两盆花浇水','别给我画她接了个电话',
    '明天我去遛会儿狗','叔叔在医院打了个电话','姐姐在游戏里摘了三个苹果',
    '视频中，我把一张地图铺开了','谁给她递了一杯水','我把两张纸箱封好了',
    '她递给她一杯水','姐姐吹灭了三根蜡烛','我同时挥动两面小旗','爸爸一口气封了三个纸箱',
    '我没向弟弟挥手','他把那张办公桌交给我','姐姐正在看把几本书放回书架的教程',
  ]) {
    assert.ok(!actionIds.has(drawn(illustrationCue(note(text)))),text)
    assert.ok(!actionIds.has(project(text,'auto')),text)
  }
  assert.equal(illustrationCue(note('哈哈，我俩撞衫了'))?.id,'twinShirts')
  for (const line of ['我俩撞衫了','事故发生后，哈哈，我俩撞衫了','她说，哈哈，我俩撞衫了'])
    assert.equal(playfulInk(illustrationCue(note(line))?.id),false,line)
})

test('带结果补语的已登记动作仍逐字核对原物，不能凭补语换物件',()=>{
  for (const [id,head,object,other] of [
    ['shelfSlide','整理好了','那个书柜','那个资料库'],
    ['wrapGift','包装好了','一件礼物','一件行李'],
    ['appleTwist','采了','几颗苹果','几颗樱桃'],
  ]) {
    for (const mode of ['auto','talk']) {
      assert.equal(project('邻居'+head+object,mode),id)
      assert.notEqual(project('邻居'+head+other,mode),id)
      assert.notEqual(project('听说邻居'+head+object,mode),id)
    }
  }
})
