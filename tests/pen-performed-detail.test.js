import { test } from 'node:test'
import assert from 'node:assert/strict'
import { illustrationCue, penCatalog, spreadDrawing } from '../src/pen/library.js'
import { layoutField } from '../src/fieldLayout.js'
import { stagePerformances } from '../src/motion/score.js'

function cue(text, flags) {
  return illustrationCue({ id:'p', text, label:text, role:'claim', kind:'note', panel:true, w:632, ...flags })
}

function projected(text, flags) {
  const graph = { id:'g', theme:'ink', engineVersion:2, sceneMode:'auto', narrated:true,
    reactions:true, activeId:'p', title:'', links:[], branches:[{
      id:'b', label:'片段 1', groups:[{ id:'c', label:'', items:[{id:'p',role:'claim',text}] }],
    }], ...flags }
  stagePerformances(graph,['p'])
  const snapshot = structuredClone(graph)
  const node = layoutField(graph,{simpleMotion:true,scenes:true}).byId.get('p')
  assert.deepEqual(graph,snapshot)
  if (node?.penKey) {
    assert.ok(node.penWord && text.includes(node.penWord),text)
    assert.equal(illustrationCue(node)?.id,node.penKey,text)
  }
  return node?.penKey ?? spreadDrawing(node?.performance)?.[0]
}

const actions = [
  ['父子俩在院子里一起给自行车打气。','spokePump'],
  ['姐妹俩在院子里堆雪人。','snowBuilders'],
  ['我与室友一直共用一副耳机。','earbudDuet'],
  ['我们组的助教正在发讲义。','handoutRipple'],
  ['教室里他迅速按下抢答器。','quizBell'],
  ['她正站在教室里擦黑板。','chalkSweep'],
  ['邻居正蹲在花园里给花浇水。','thirstyBloom'],
  ['姐姐一口气吹熄了蜡烛。','cheekCandle'],
  ['仓库里他迅速封好纸箱。','tapeTrail'],
  ['他在门上贴了张便签。','curlingNotes'],
  ['我往黑板上贴了张便签。','curlingNotes'],
  ['他分发了几张传单。','handoutRipple'],
  ['她给水瓶贴了张标签。','labelPeel'],
  ['办公室里她刚刚摊开了一张地图。','mapTable'],
  ['我拧紧了一颗螺丝。','fastenTurn'],
]

test('动作的主语、伴随者、姿态和量词在投影与回看中保留原词', () => {
  for (const [text,id] of actions) {
    const original = cue(text)
    assert.equal(original?.id,id,text)
    assert.ok(original.word && text.includes(original.word))
    assert.equal(projected(text),id,text)
    assert.equal(cue(text,{penKey:id,penWord:original.word})?.id,id,text)
    assert.notEqual(cue(text,{penKey:id,penWord:original.word+'过'})?.id,id,text)
  }
})

test('一时的量词不会生成新的标签或让另一个对象入场', () => {
  const observed = '摊开了一张地图'
  assert.equal(cue('她刚刚'+observed+'。')?.word,observed)
  assert.ok(!penCatalog.spokenFor('mapTable').includes(observed))
  for (const text of ['她摊开了一份地图。','我摊开了一张传单。','他摊开了一张地图的复印件。',
      '我们猜他摊开了一张地图。','摊开了一张地图。','请摊开一张地图。',
      '我在手机上摊开了一张地图。','《她摊开了一张地图》。']) {
    assert.notEqual(cue(text)?.id,'mapTable',text)
    assert.notEqual(projected(text),'mapTable',text)
  }
})

test('否定、近义意图、转述和非同伴仍不能补出人物与动作', () => {
  for (const [text,id] of [
    ['我们班的同学一个人拉开卷尺。','measureEnds'],
    ['我跟室友的狗一起捡垃圾。','shoreCleanup'],
    ['她准备连忙擦桌子。','clothSweep'],
    ['他没有在手机上贴标签。','labelPeel'],
    ['我在笔记软件里贴了一张便签。','curlingNotes'],
    ['我一直打算开窗。','windowGust'],
    ['你快速按下抢答器。','quizBell'],
    ['书房里正在整理书架。','shelfSlide'],
    ['他正蹲在公园里捡垃圾。','shoreCleanup'],
    ['她说同学们连忙贴了几张便签。','curlingNotes'],
    ['她说自己轻轻地打开了窗户。','windowGust'],
    ['她正站在教室里擦黑板吗？','chalkSweep'],
    ['请保留原图，她刚刚摊开了一张地图。','mapTable'],
  ]) {
    assert.notEqual(cue(text)?.id,id,text)
    assert.notEqual(projected(text),id,text)
  }
})

test('地点后缀不能为软件、虚拟环境、危险或严肃场合补出轻松动作', () => {
  for (const site of ['云仓库里','虚拟客厅里','网店里','群聊里','知识库里','数据仓库里',
    '网络教室里','线上教室里','战区内','审讯室里','病区内','高危区里']) {
    for (const [text,id] of [
      [site+'他迅速封好纸箱。','tapeTrail'],
      ['我在'+site+'仔细地整理书架。','shelfSlide'],
      ['我在'+site+'给花浇水。','thirstyBloom'],
    ]) {
      assert.notEqual(cue(text)?.id,id,text)
      assert.notEqual(projected(text),id,text)
    }
  }
})

test('本场设置、私密和证据在正常语序之前判断', () => {
  for (const [text,id] of actions) {
    for (const flags of [{private:true},{withdrawn:true},{partial:true},{speakerReactions:false},
      {paperQuiet:true},{paperBlank:true},{image:{id:'original'}},{artSlot:{state:'pending'}},
      {allowArt:false},{detail:'发生事故以后'+text},{detail:'请保留原图，'+text}]) {
      assert.notEqual(cue(text,flags)?.id,id,text+' '+JSON.stringify(flags))
    }
    for (const flags of [{reactions:false},{speakerReactions:false},{reactions:false,speakerReactions:true}])
      assert.notEqual(projected(text,flags),id,text)
  }
})

test('聊天或直播中的位置不能当成真实纸面，真实墙面仍可贴纸', () => {
  for (const position of ['聊天窗口旁边','直播窗口边','群聊窗口边','弹幕区里']) {
    const text = '我在'+position+'贴了张便签。'
    assert.notEqual(cue(text)?.id,'curlingNotes',text)
    assert.notEqual(projected(text),'curlingNotes',text)
  }
  assert.equal(projected('我在墙上贴了张便签。'),'curlingNotes')
})
