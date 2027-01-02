import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { illustrationCue, spreadDrawing } from '../src/pen/library.js'
import handsTogether from '../src/pen/library/handsTogether.js'

const scenes = new Set(handsTogether.map(([id]) => id))
function cue(text, fields={}) {
  return illustrationCue({ id:'p', text, label:text, kind:'note', role:'claim', panel:true, w:632, ...fields })?.id
}

function projected(text,sceneMode) {
  const graph = { id:'g', theme:'ink', sceneMode, engineVersion:2, reactions:true,
    narrated:true, activeId:'p', title:'', links:[], branches:[{
      id:'b', label:'片段 1', groups:[{ id:'group', label:'', items:[{id:'p',role:'claim',text}] }],
    }] }
  stagePerformances(graph,['p'])
  const row = layoutField(graph,{simpleMotion:true,scenes:true}).byId.get('p')
  if (scenes.has(row?.penKey)) {
    assert.equal(row.label,text)
    assert.ok(row.penWord && text.includes(row.penWord))
    assert.equal(illustrationCue(row)?.id,row.penKey)
  }
  return row?.penKey ?? spreadDrawing(row?.performance)?.[0]
}

function check(text,id) {
  const choices = [cue(text), projected(text,'auto'), projected(text,'talk')]
  if (id) assert.deepEqual(choices,[id,id,id],text)
  else assert.ok(choices.every(x=>!scenes.has(x)),text+' '+choices.join('/'))
}

const exchanges = [
  ['handoutRipple','副组长给伙伴们发放纸质资料。','几名教员正在给队员分发传单。','楼下，指导老师给同学们分发讲义。'],
  ['handoutRipple','活动结束后，我们的班长发了讲义。','助教给两位来宾分发讲义。','营地里，教练向新生发放讲义。'],
  ['wrenchHandover','门口的学徒给搭档递来扳手。','维修人员向工友递过一把扳手。','昨天我给我的同伴递扳手。'],
  ['wrenchHandover','师姐给我的同桌递来一把扳手。','师傅给组员递来扳手。','那位电工给我递来一把扳手。'],
  ['fastenTurn','搭档给竹箱拧紧了螺钉。','我们俩在金属框上拧紧螺丝。','师徒俩给折叠桌上了螺丝。'],
  ['fastenTurn','技师给木架拧好螺丝。','工人给实木凳拧紧螺钉。','她在木板上拧螺丝。'],
  ['atThePlans','两名设计师讨论图纸。','我们的技师和助手围着图纸讨论。'],
  ['measureEnds','设计师和装配工一起拉开卷尺。','两位组员用卷尺量长度。'],
]

test('职业和同伴可以承担已有动作，明确物件才承接装配动作',()=>{
  for (const [id,...sentences] of exchanges) for (const text of sentences) check(text,id)
})

test('不把账户、指令、线上场所、比喻或未发生的动作当作真人演示',()=>{
  for (const text of [
    '他给智能助手递扳手。','他给我的收件箱上螺丝。','我们的协作软件给老师发了讲义。',
    '语音助理给搭档发传单。','讲师给你的账号发讲义。','技术员给界面上的木架拧紧螺丝。',
    '我的同桌在云课堂里发讲义。','助教在网校里分发讲义。','师傅在视频会议室给徒弟递扳手。',
    '组长在群里给队员发传单。','控制器给我递过一把扳手。','工人给数据表上螺丝。',
    '我们给制度拧紧螺丝。','技术员给意见箱拧紧螺钉。','我没有给师傅递扳手。',
    '有人说教练给队员发讲义。','师姐问组员怎么拧紧螺钉。','我给操作员递扳手的照片不要换。',
    '网站里的组员在讨论图纸。','毕业生打算在户外贴便签。','请班长给大家发讲义。',
    '班长需要分发讲义。','他让我给同桌递扳手。','给竹箱拧紧螺丝只是一句比方。',
    '几位员工没有按响抢答器。','我们的搭档在语音房里玩手影游戏。',
    '台上的工程师通过系统遥控机械臂按抢答器。','同桌拧紧螺丝，不对，还没拧。',
    '事故现场的装修工给木板上螺丝。','她说我们的班长正给同学们分发讲义。',
    '把讲义题目改成校长分发讲义。','《组长递来一把扳手》正在热播。',
  ]) check(text)
})

test('物主、受方、独自和没有明确执行者的句子不增加协作者',()=>{
  for (const text of [
    '他自己向同桌递扳手。','我向我递扳手。','我们的组长讨论图纸。','我们的搭档拉开卷尺。',
    '我和助理各自拉开卷尺。','他独自用卷尺量宽度。','有两位助教的老师拉开卷尺。',
    '给搭档递来扳手。','给铁架拧紧了螺丝。','他给队友拉卷尺。','组长自己给自己递扳手。',
    '给同学们发放纸质资料。','我给学员拧好螺丝。',
  ]) check(text)
  check('她自己贴了一张便利贴。','curlingNotes')
  check('同学们在网球场分发传单。','handoutRipple')
})

test('识别出职业不覆盖保留原图、隐私、撤回、严肃语境和关闭手绘',()=>{
  for (const [,text] of exchanges) {
    for (const fields of [{image:{id:'photo'}},{private:true},{withdrawn:true},{allowArt:false},
      {speakerReactions:false},{detail:'请保留原图，'+text},{detail:'发生事故后，'+text}])
      assert.ok(!scenes.has(cue(text,fields)),text)
  }
})
