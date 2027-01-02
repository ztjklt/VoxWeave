import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { illustrationCue, penCatalog, spreadDrawing } from '../src/pen/library.js'
import { actionParticipants } from '../src/pen/actionScope.js'
import { sourceOnly } from '../src/pen/intent.js'
import sideBySide from '../src/pen/library/sideBySide.js'
import soloAction from '../src/pen/library/soloAction.js'

const actionIds = new Set([...sideBySide,...soloAction].map(([id])=>id))

// Synthetic clauses, frozen before grammar work. The initial auto projection
// selected 2/18, 0/18, 1/21 and incorrectly drew 2/30, 1/30 and 0/25.
// Keep the full denominators, including a photographic evidence conflict.
// Read participants only from the current clause and preserve its exact word.
// Time or setting can frame an action, but neither is proof of a helper.
const people = [
  ['我和姑姑昨天在院子里栽树。','saplingPartners'],
  ['前几天，一位家长在路旁植树。','onePlanter'],
  ['孩子们俩刚刚在草坪上栽小树苗。','saplingPartners'],
  ['我们两个在桥头给车胎打气。','spokePump'],
  ['有位老师在车棚里给单车打气。','onePump'],
  ['两个志愿者在工地旁给自行车轮胎打气。','spokePump'],
  ['我们几个人到操场边堆雪人。','snowBuilders'],
  ['傍晚有一个孩子在屋外堆了个雪人。','oneSnow'],
  ['姥姥和姥爷在门廊里贴春联。','coupletSpotter'],
  ['隔壁的阿姨自己在楼道里贴对联。','oneCouplet'],
  ['有两位学生在海滩上清理海滩垃圾。','shoreCleanup'],
  ['那位志愿者正在草坪上捡塑料瓶。','oneCleanup'],
  ['她和小伙伴去茶室共用一副耳机。','earbudDuet'],
  ['午休结束以后，一位乘客起身让座。','offeredSeat'],
  ['两个学生在走廊尽头玩石头剪刀布。','fingerDraw'],
  ['刚刚我们几个在广场中央玩拔河。','ropeContest'],
  ['大伯从家里出来前递给我一杯水。','waterHandoff'],
  ['有个小伙子在河岸边帮忙拍照。','portraitFavor'],
]

const framing = [
  ['我们早就一起种树了。','saplingPartners'],
  ['春游归来后，他亲手栽下树苗。','onePlanter'],
  ['老同学和我正在前院给自行车打气。','spokePump'],
  ['外婆在门口正忙着给车胎打气。','onePump'],
  ['去年下雪那会儿，小伙伴们常常一起堆雪人。','snowBuilders'],
  ['大雪刚停，我独自堆了个雪人。','oneSnow'],
  ['回到家以后，我们俩顺便贴对联。','coupletSpotter'],
  ['大年初一早上我已经贴好春联。','oneCouplet'],
  ['散步回来时，家长们顺手捡垃圾。','shoreCleanup'],
  ['前天她默默地捡起垃圾。','oneCleanup'],
  ['路演开始前，我和搭档还共用一副耳机。','earbudDuet'],
  ['刚上车那会儿，邻居主动给老人让座。','offeredSeat'],
  ['午餐过后我俩又开始玩猜拳。','fingerDraw'],
  ['今年春季运动会上，大家参加拔河比赛。','ropeContest'],
  ['返程途中，我的朋友突然递来一杯水。','waterHandoff'],
  ['我们往常也在巷口帮人拍照。','portraitFavor'],
  ['我跟哥哥一块儿在后门贴春联。','coupletSpotter'],
  ['她们俩在车厢内一人一只耳机。','earbudDuet'],
]

const aspect = [
  ['昨天我栽了一棵树。','onePlanter'],
  ['同学们一起栽了几棵树。','saplingPartners'],
  ['小朋友种了一棵树。','onePlanter'],
  ['奶奶和我在楼下给车胎打了气。','spokePump'],
  ['我给自行车打过气。','onePump'],
  ['他们在院里堆了一个雪人。','snowBuilders'],
  ['我在坡上堆了个大雪人。','oneSnow'],
  ['我们一起贴了春联。','coupletSpotter'],
  ['叔叔贴好了对联。','oneCouplet'],
  ['两个邻居贴了一副春联。','coupletSpotter'],
  ['我只捡了一个塑料瓶。','oneCleanup'],
  ['我们在山边捡起了垃圾。','shoreCleanup'],
  ['我和姐姐曾经共用过一副耳机。','earbudDuet'],
  ['早上她给老人让了座。','offeredSeat'],
  ['咱们俩刚才玩了石头剪刀布。','fingerDraw'],
  ['两个人刚刚玩了猜拳。','fingerDraw'],
  ['同学们参加过拔河比赛。','ropeContest'],
  ['他递来了一杯水。','waterHandoff'],
  ['我刚刚递给她一杯水。','waterHandoff'],
  ['昨天我帮朋友拍了张照。','portraitFavor'],
  ['我刚给朋友拍了几张照片。','portraitFavor'],
]

const pending = [
  '明天上午我和同学一起植树。',
  '周末要给单车打气。',
  '这是接下来的任务，给车胎打气。',
  '待办事项里有一项是帮朋友拍照。',
  '下周活动开始前，大家一起捡垃圾。',
  '等天气好些，我们再去堆雪人。',
  '以后他们会经常玩猜拳。',
  '提醒我回家前贴对联。',
  '一收到消息大家就来拔河比赛。',
  '准备回家时帮朋友拍张照。',
  '我原本以为他们已经植树。',
  '他们还没给车胎打气。',
  '等会要在仓库门口给自行车打气。',
  '建议我们每个人捡一个塑料瓶。',
  '抽空请给老人让座。',
  '他有可能已经帮朋友拍了张照。',
  '你给他递过一杯水吗？',
  '要不要给自行车打气。',
  '希望到时候我们能一起堆雪人。',
  '下次运动会上他们玩拔河。',
  '我不需要和朋友共用耳机。',
  '不能不主动让座。',
  '他们只是准备贴春联。',
  '先别上屏，我昨天给朋友拍了张照。',
  '等明年开学后我们一起植树。',
  '昨天他们练习演示如何栽树。',
  '如果风停了，大家一起捡垃圾。',
  '出发前记得给车胎打气。',
  '目标是让同学都能起身让座。',
  '我说错了，刚才他们没有一起种树。',
]

const descriptions = [
  '我在课程说明里见过一起植树。',
  '屏幕里有人正在给车胎打气。',
  '这是模拟出来的雪人。',
  '他们在模拟环境里一起堆雪人。',
  '我们在网站上玩石头剪刀布。',
  '宣布新的比赛规则，给老人让座。',
  '本期栏目标题叫作《帮人拍照》。',
  '演讲者引用了给自行车打气这句话。',
  '他问我的同学有没有一起贴春联。',
  '一句话概括，给电脑装软件就像给车胎打气。',
  '甲方在界面上看见有人捡垃圾。',
  '他把模型改成一个人堆雪人。',
  '网上的照片里，两人共用一副耳机。',
  '评论区有人提到了主动让座。',
  '她把活动室命名为一起堆雪人。',
  '剧情里老人假装在楼道里贴对联。',
  '收拾烂摊子好比清理海滩垃圾。',
  '这篇作文以哥哥给老人让座为主题。',
  '原句是我在车站帮朋友拍了张照。',
  '请保留这张原图里他给自行车打气的样子。',
  '原始照片上我俩在栽树。',
  '班会时我们讨论了为什么要给老人让座。',
  '她在看如何给车胎打气的演示。',
  '老师拿堆雪人举了个例子。',
  '他用起身让座讽刺了同事。',
  '要拍一段模拟两人植树的广告。',
  '她没有在楼道里贴春联而是在看海报。',
  '我拿了一份写着一起捡垃圾的报名表。',
  '他们负责给游戏里的小人拍照。',
  '请删掉我们一起捡塑料瓶。',
]

const ambiguous = [
  '门外给自行车打气。',
  '前几年在小区贴春联。',
  '我们队门口贴对联。',
  '在我和哥哥家的后院堆雪人。',
  '我和姐姐各贴了一副春联。',
  '同学们一人一处独自捡垃圾。',
  '我们分别给车胎打气。',
  '昨天在他们家门口植树。',
  '有人让我给车胎打气。',
  '一个人跟自己一起栽树。',
  '大伙儿先分开，再各自堆雪人。',
  '我俩各自帮各自的家人贴春联。',
  '他或者我去栽树。',
  '男孩一个人和朋友一起捡垃圾。',
  '小朋友们自己一个人堆雪人。',
  '只有我一个人，其他人都没来。',
  '这是我爷爷家的院子里贴春联。',
  '让大家轮流捡塑料瓶。',
  '同事们在医院门口帮朋友拍照。',
  '葬礼结束前，朋友递来一杯水。',
  '在事故现场大家一起捡垃圾。',
  '法院门口一位乘客起身让座。',
  '她刚收到仲裁通知书就帮人拍照。',
  '两个人在急诊室共用一副耳机。',
  '请勿绘制会议前他递来一杯水。',
]

// A second, independently written check. The first draft matched 11/16
// and mistook two media settings and an agreed plan for real activity (3/58).
const additional = [
  ['刚才两个乘客到车站旁边给单车打气。','spokePump'],
  ['去年冬季，邻居们在树林边堆了两个雪人。','snowBuilders'],
  ['早上我和伯伯在路边一起种了树。','saplingPartners'],
  ['昨天有三位同学到河堤捡了几个塑料瓶。','shoreCleanup'],
  ['过年前我跟外公贴上了对联。','coupletSpotter'],
  ['我弟弟在地铁站外给车胎打了气。','onePump'],
  ['小孩昨晚在自家院子里堆了雪人。','oneSnow'],
  ['刚刚那位老人亲手栽了树苗。','onePlanter'],
  ['隔壁阿姨在门前捡了一只塑料瓶。','oneCleanup'],
  ['叔叔在家门口认真地贴了一副对联。','oneCouplet'],
  ['去年同学们在操场上玩了拔河。','ropeContest'],
  ['妈妈跟爸爸在楼下又玩了猜拳。','fingerDraw'],
  ['傍晚乘客在车里给老人让了座。','offeredSeat'],
  ['以前我和伙伴在站台共用过一副耳机。','earbudDuet'],
  ['上周姐姐给朋友拍了张照。','portraitFavor'],
  ['同事刚才给我递了一杯水。','waterHandoff'],
]
const additionalControls = [
  '他们在学习网站上给车胎打气。',
  '他在语文书里提到贴好了春联。',
  '我们在任务栏上玩了猜拳。',
  '故事结束后大家一起堆雪人。',
  '在虚拟操场，同学们种了树。',
  '我只是在留言区写了同学捡垃圾。',
  '在程序的首页，我和哥哥植树。',
  '在图案中间两人堆雪人。',
  '桌游里大家在操场上拔河比赛。',
  '我们在墙上画了两个志愿者捡垃圾。',
  '在投影中间我和大家一起贴春联。',
  '老师在课堂上要求全班一起种树。',
  '有人把姐姐的绰号起成帮人拍照。',
  '刚才标题改成我和朋友一起捡垃圾。',
  '我和同事约好下班后玩石头剪刀布。',
  '我们推迟到周末才一起捡垃圾。',
  '下一周放假后，志愿者们一起植树。',
  '过几天开会时，他和我共用耳机。',
  '等到雨停后，大家一起捡垃圾。',
  '我考虑过放学后帮人拍照。',
  '本来打算上周五跟同学们玩拔河。',
  '明天运动会结束之后我去贴对联。',
  '我可能要去山坡上种树。',
  '老师布置放学后大家一起捡垃圾。',
  '本周的待办是给自行车打气。',
  '明晚他们还想一起贴对联。',
  '周日下午我再去帮朋友拍照。',
  '下周末下午，我们一起玩猜拳。',
  '在散场之前千万别帮朋友拍照。',
  '别等散会后，大家才去帮人拍照。',
  '这不是开会后她主动让座。',
  '这个时候不要给老人让座。',
  '刚才的投影有误，是我们一起捡垃圾。',
  '昨天我开会时自己一个人和大家一起贴春联。',
  '邻居自己在家和朋友堆雪人。',
  '我们一人捡了一个塑料瓶。',
  '大家一人给一辆自行车打气。',
  '我和同学各贴好了一副春联。',
  '两个人在不同的院子里堆雪人。',
  '两个乘客先后给老人让座。',
  '两个人各在自家门口贴春联。',
  '我在同学家附近给他看我们堆雪人。',
  '我在她和朋友都没空时一起植树。',
  '他在我家门口看到我和弟弟打气。',
  '我和姐姐家的后门贴春联。',
  '我与小伙伴的父亲在门口一起捡垃圾。',
  '同学们下课后，老师一个人独自和学生贴春联。',
  '同事离开后他们才一起贴春联。',
  '我在候车室替同学跟朋友贴春联。',
  '我要在村口和朋友一起捡垃圾。',
  '班主任说的活动结束前我们一起堆雪人。',
  '猜拳是第一步，接下来要帮朋友拍照。',
  '他站在海边原地想象我们一起捡垃圾。',
  '在舞台上两人扮演志愿者植树。',
  '今年我们准备在村里栽一棵树。',
  '运动会后，你记得给同学捡塑料瓶。',
  '在孤儿院外一人自己独自玩猜拳。',
  '原件保留，刚才他递来了一杯水。',
]

const direct = (text, extra) => illustrationCue({id:'p',role:'claim',text,label:text,
  kind:'note',panel:true,w:632,...extra})?.id
function project(text,sceneMode) {
  const graph = {id:'g',theme:'ink',sceneMode,engineVersion:2,reactions:true,narrated:true,
    activeId:'p',title:'',links:[],branches:[{id:'b',label:'片段 1',groups:[
      {id:'g1',label:'',items:[{id:'p',role:'claim',text}]},
    ]}]}
  stagePerformances(graph,['p'])
  const before = structuredClone(graph)
  const row = layoutField(graph,{simpleMotion:true,scenes:true}).byId.get('p')
  assert.deepEqual(graph,before,text)
  if (row?.penKey) {
    assert.ok(row.penWord && text.includes(row.penWord),text)
    assert.equal(illustrationCue(row)?.id,row.penKey,text)
  }
  return row?.penKey ?? spreadDrawing(row?.performance)?.[0]
}
const choices = text => [direct(text),project(text,'auto'),project(text,'talk')]

for (const [name,group] of [['人数和场所',people],['前后时序和修饰',framing],['动作时态和量词',aspect],
  ['后补对照',additional]]) {
  test(name+'在整句和投影中仍能找到原动作',()=>{
    const missing = []
    for (const [text,id] of group) {
      const result = choices(text)
      if (sourceOnly(text)) {
        assert.ok(result.every(value=>!actionIds.has(value)),text)
      } else if (result.some(value=>value!==id)) missing.push({text,id,result})
    }
    assert.deepEqual(missing,[])
  })
}

test('完整保留初始组的照片证据冲突，不能把原图请求当做手绘',()=>{
  assert.deepEqual([...people,...framing,...aspect].filter(([text])=>sourceOnly(text)),[aspect[20]])
  assert.equal(actionIds.size,16)
  assert.deepEqual(new Set([...people,...framing,...aspect].map(([,id])=>id)),actionIds)
})

for (const [name,group] of [['计划、条件和否定',pending],['标题、引述和界面',descriptions],['不明参与者和严肃上下文',ambiguous],
  ['后补语境',additionalControls]]) {
  test(name+'不补想象的现场',()=>{
    const wrong = []
    for (const text of group) {
      const result = choices(text)
      if (result.some(id=>actionIds.has(id))) wrong.push({text,result})
    }
    assert.deepEqual(wrong,[])
  })
}

// Adversarial follow-up to the two groups above. Keep conflicting agents,
// distributed tasks, virtual locations and indirect requests out of either scene.
test('句中有临时计划、各自场所或同一收发者时，不根据前后位置猜搭档',()=>{
  for (const text of [
    '两位同学在各个教室里贴春联。',
    '我和哥哥在两间屋子里贴对联。',
    '我给我递了一杯水。',
    '我递给我一杯水。',
    '我给我拍了张照。',
    '我在同伴家门口帮我拍张照。',
    '在书里的操场上学生玩猜拳。',
    '布置下课后，同学们帮忙拍照。',
    '通知下课后，学生们在海边捡垃圾。',
    '你去门口贴春联。',
    '我和同学商量散会后玩猜拳。',
    '我们商量好放学后一起植树。',
    '我在你家门前帮我拍张照。',
    '我在卡通车站给老人让座。',
  ]) assert.ok(choices(text).every(id=>!actionIds.has(id)),text)
  for (const [text,id] of [
    ['昨天我同哥哥在车道边种树。','saplingPartners'],
    ['昨天你去门口贴春联。','oneCouplet'],
    ['你去门口贴了春联。','oneCouplet'],
    ['我在同事家门口帮朋友拍了张照。','portraitFavor'],
  ]) assert.deepEqual(choices(text),[id,id,id],text)
})

test('有限时态展开保留原词和选择权，不能把未说明人数的动作当成双人',()=>{
  for (const [single,pair,word] of [
    ['onePump','spokePump','给车胎打了气'],
    ['oneSnow','snowBuilders','堆了一个雪人'],
    ['onePlanter','saplingPartners','栽了一棵树'],
    ['oneCouplet','coupletSpotter','贴了一副春联'],
    ['oneCleanup','shoreCleanup','捡起了垃圾'],
  ]) {
    for (const [subject,id,kind] of [['我',single,'single'],['我和妈妈',pair,'group'],['',undefined,'unknown']]) {
      const text = subject+word+'。'
      assert.equal(actionParticipants(text,word),kind,text)
      if (id) {
        assert.ok(penCatalog.spokenFor(id).includes(word))
        assert.ok(penCatalog.permits(id,text,word))
        assert.deepEqual(choices(text),[id,id,id],text)
        for (const extra of [{image:{id:'owner'}},{artSlot:{state:'pending'}},{paperQuiet:true},
          {partial:true},{private:true},{withdrawn:true},{detail:'请保留原图，'+text}])
          assert.ok(!actionIds.has(direct(text,extra)),text)
      } else assert.ok(choices(text).every(key=>!actionIds.has(key)),text)
    }
  }
})

test('猜拳手势不能拆成真实剪刀，同句独立实物仍有自己的边界',()=>{
  for (const game of ['石头剪刀布','剪刀石头布']) {
    const planned = '我跟同学约好放学后玩'+game+'。'
    assert.ok(choices(planned).every(id=>id!=='cut' && !actionIds.has(id)),planned)
    const text = game+'的道具里有一把真剪刀。'
    assert.equal(penCatalog.permits('cut',text,'剪刀',text.indexOf('剪刀')),false)
    assert.equal(penCatalog.permits('cut',text,'剪刀',text.lastIndexOf('剪刀')),true)
  }
  assert.deepEqual(choices('我拿着一把剪刀。'),['cut','cut','cut'])
})
