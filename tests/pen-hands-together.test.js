import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { penDrawing, stampDrawing } from '../src/pen/drawing.js'
import { collections, inkSubject, illustrationCue, penCatalog, spreadDrawing } from '../src/pen/library.js'
import handsTogether from '../src/pen/library/handsTogether.js'

const ids = new Set(handsTogether.map(([id])=>id))
function direct(text,fields={}) {
  return illustrationCue({ id:'p', text, label:text, kind:'note', role:'claim', panel:true, w:632, ...fields })?.id
}
function selected(text,sceneMode) {
  const graph = { id:'g', theme:'ink', sceneMode, engineVersion:2, reactions:true,
    narrated:true, activeId:'p', title:'', links:[], branches:[{
      id:'b', label:'片段 1', groups:[{ id:'group', label:'', items:[{id:'p',role:'claim',text}] }],
    }] }
  stagePerformances(graph,['p'])
  const before = structuredClone(graph)
  const row = layoutField(graph,{simpleMotion:true,scenes:true}).byId.get('p')
  assert.deepEqual(graph,before)
  if (row?.penKey) {
    assert.equal(row.label,text)
    assert.ok(row.penWord && text.includes(row.penWord))
    assert.equal(illustrationCue(row)?.id,row.penKey)
  }
  return row?.penKey ?? spreadDrawing(row?.performance)?.[0]
}
function expectPicture(text,id) {
  const choices = [direct(text),selected(text,'auto'),selected(text,'talk')]
  if (id) assert.deepEqual(choices,[id,id,id],text)
  else assert.ok(choices.every(value=>!ids.has(value)),text+' '+choices.join('/'))
}

// Each synthetic row contains the target, three actions and two controls.
// With just the earlier action grammar these groups gave 27/30 and 17/30.
// The initial misses included recipients, locations and mounting surfaces.
const ordinary = [
  ['handoutRipple','同学们在教室里分发讲义。','志愿者在广场上发传单。','老师给大家发讲义。','教务系统已经自动分发讲义。','他说会用软件发讲义。'],
  ['quizBell','我刚才按下了抢答器。','两个学生在台上按响抢答器。','她在比赛时按抢答器。','启动程序就会代替选手按下抢答器。','他正在看按抢答器的操作说明。'],
  ['lotsUnfold','同学们抽签分组。','我们在活动开始前抽签决定顺序。','昨天大家分组抽签。','这个网站支持抽签分组。','我把抽签决定当作讲座标题。'],
  ['atThePlans','两个人正在讨论图纸。','同事们围着图纸讨论。','昨天我和朋友在工作室研究图纸。','我独自研究图纸。','她站在我家门口研究图纸。'],
  ['curlingNotes','姐姐贴了一张便利贴。','我在教室里贴上便签。','她昨天贴便利贴。','这个软件可以在桌面上贴便签。','这是贴便利贴的教程。'],
  ['measureEnds','我和搭档一起拉卷尺。','两个同事在院子里拉开卷尺。','我们俩用卷尺量宽度。','他独自拉开卷尺。','我们各自用卷尺量长度。'],
  ['wrenchHandover','同事给我递来一把扳手。','哥哥递给他扳手。','朋友在车库里递扳手。','她独自递扳手。','我是从书上看见递扳手。'],
  ['fastenTurn','爸爸在车库里拧紧了螺丝。','她把螺丝拧紧了。','昨天我给桌子拧紧螺丝。','我说的拧螺丝是个比方。','课件里展示了怎么拧紧螺丝。'],
  ['shadowEars','妹妹在家里做手影。','孩子们玩手影游戏。','老师在教室里表演手影。','老师在谈论做手影的书。','演出取消了手影表演。'],
  ['pinwheelBreeze','他在公园里吹动了纸风车。','小朋友吹纸风车。','我在门口吹小风车。','这是吹风车的课程介绍。','她问我怎么吹动纸风车。'],
]
const settings = [
  ['handoutRipple','班会后，老师给同学们发讲义。','那位志愿者给我发传单。','几个朋友分发纸质资料。','我们在群里发讲义。','他给系统发讲义。'],
  ['quizBell','学生在讲台上按抢答器。','我在舞台上按下了抢答器。','我在活动室按响抢答器。','我们在平台上按抢答器。','在网站上按抢答器。'],
  ['lotsUnfold','开始之前大家抽签决定顺序。','今天上午同学们分组抽签。','我和同事在舞台上抽签分组。','这份提案建议抽签分组。','我们在应用中分组抽签。'],
  ['atThePlans','我和邻居讨论设计图。','同学们在教室里对着图纸讨论。','在工作室里，我和朋友研究图纸。','一个同事单独研究图纸。','昨天我们分别讨论图纸。'],
  ['curlingNotes','我在白板上贴便利贴。','她在墙上贴便签纸。','哥哥在教室里贴了一张便利贴。','他在软件的白板上贴便利贴。','她想在黑板上贴便签。'],
  ['measureEnds','我们俩在门口拉开了卷尺。','我跟邻居一起用卷尺量长度。','两位同学拉卷尺。','我单独用卷尺量宽度。','她在讲台上拉开卷尺。'],
  ['wrenchHandover','姐姐给他递过一把扳手。','志愿者给同伴递扳手。','同事在工作室递来扳手。','他给自己递扳手。','他提议让我给他递扳手。'],
  ['fastenTurn','妈妈给柜子拧紧螺丝。','我给椅子拧好螺丝。','他给木板上螺丝。','他给思想拧紧螺丝。','这次要给作风拧紧螺丝。'],
  ['shadowEars','她在舞台上玩手影。','孩子们在院子里做手影游戏。','爸爸在家表演手影。','这个账号的名字是手影表演。','他一个人正在看别人做手影。'],
  ['pinwheelBreeze','孩子们在校园里吹小风车。','前天小朋友吹动纸风车。','他和家人一起吹纸风车。','只是个比方，就像吹纸风车。','我在想象吹风车。'],
]

// Five of these 30 past-tense actions appeared before inflecting the
// registered verb-object pairs. Remote workspaces remain separate.
const completed = [
  ['handoutRipple','老师给大家发了讲义。','同学们在操场上分发了传单。','她发放了纸质资料。','我们用电子邮件发了讲义。','老师在群里发了讲义。','他发表了讲义。'],
  ['quizBell','我按响了抢答器。','他们按下了抢答器。','他按了抢答器。','她讲过自己按了抢答器。','我玩电脑时按响了抢答器。','你需要按响了抢答器才能说话。'],
  ['lotsUnfold','大家抽签决定了顺序。','我们抽了签分组。','我们分组抽了签。','我们抽了签决定出行。','故事里大家抽签决定了顺序。','抽签决定了顺序的规则。'],
  ['atThePlans','同学们研究了图纸。','我和同事讨论了设计图。','我跟搭档讨论了图纸。','两个同学分别研究了图纸。','大家在云会议室讨论了图纸。','他独自研究了图纸。'],
  ['curlingNotes','我在墙上贴了便签。','她贴了便利贴。','我在纸上贴上了便签纸。','她在白板软件上贴了便签。','我在桌面上贴了便利贴。','我听说她贴了便签。'],
  ['measureEnds','我跟同事拉开了卷尺。','我们一起用卷尺量了长度。','我们俩用卷尺量了宽度。','我一个人用卷尺量了长度。','老师讲了怎么用卷尺量了宽度。','我跟队友隔空拉开了卷尺。'],
  ['wrenchHandover','她给我递了扳手。','他递给我一把扳手。','她递来了一把扳手。','我给我递了扳手。','老师说她给我递了扳手。','我假装递给她一把扳手。'],
  ['fastenTurn','我给椅子拧紧了螺丝。','他在车库拧好了螺丝。','爸爸给柜子上了螺丝。','他谈到给项目拧紧了螺丝。','报名了拧紧了螺丝。','我在教程里拧好了螺丝。'],
  ['shadowEars','她表演了手影。','孩子们玩了手影游戏。','他在讲台上做了手影。','影片里孩子们玩了手影游戏。','我帮她设计了手影。','她说那天表演了手影。'],
  ['pinwheelBreeze','我吹了纸风车。','妹妹吹动了纸风车。','他们在操场上吹了小风车。','我们没有吹了小风车。','前一页写着他吹了纸风车。','我们聊到了吹了纸风车。'],
]

test('现场互动手绘在纸面内按笔顺回放，查找只用完整短语',()=>{
  assert.equal(handsTogether.length,10)
  assert.equal(ids.size,handsTogether.length)
  const all = collections.flatMap(([,entries])=>entries)
  const words = new Set()
  for (const entry of handsTogether) {
    const [id,title,tags,commands] = entry
    assert.match(id,/^[A-Za-z]{1,26}$/u)
    assert.equal(all.filter(row=>row[0]===id).length,1)
    assert.equal(inkSubject(id),entry)
    assert.equal(penCatalog.search(title)[0]?.entry,entry)
    for (const word of tags.split(' ')) {
      assert.ok(!words.has(word) && word.length>=3,word)
      words.add(word)
      assert.ok(penCatalog.spokenFor(id).includes(word),word)
      assert.equal(penCatalog.search(word)[0]?.entry,entry,word)
    }
    for (const word of penCatalog.spokenFor(id)) {
      assert.ok(!ids.has(direct(word)),word)
      const subject = ['atThePlans','measureEnds','lotsUnfold'].includes(id)?'同学们':'她'
      expectPicture(subject+word+'。',id)
    }
    const { strokes } = penDrawing(entry)
    assert.ok(strokes.length>=commands.length)
    let end = 0
    for (const stroke of strokes) {
      assert.ok(stroke.len>0 && stroke.span>0 && stroke.at>=end,id)
      assert.ok(stroke.size || stroke.fill,id)
      assert.match(stroke.d,/^M/u)
      assert.doesNotMatch(stroke.d+stroke.ribbon,/NaN|Infinity|undefined/u)
      const pad = stroke.size
      for (const {x,y} of stroke.line)
        assert.ok(x>pad && x<240-pad && y>pad && y<210-pad,id)
      end = stroke.at + stroke.span
    }
    assert.ok(end>.9 && end<=1,id)
    assert.deepEqual(stampDrawing(entry).strokes.map(s=>s.d),strokes.map(s=>s.d))
  }
})

test('直接选图、自动和讲述保留实物动作，排除遥控、标题、独自操作和转述',()=>{
  for (const group of [ordinary,settings,completed]) {
    assert.deepEqual(new Set(group.map(([id])=>id)),ids)
    for (const [id,a,b,c,d,e] of group) {
      for (const text of [a,b,c]) expectPicture(text,id)
      for (const text of [d,e]) expectPicture(text)
    }
  }
})

// These first 30 exposed two orders and an ambiguous desktop. The next
// 30 exposed two uses of 递过 where 过 can describe direction, not tense.
const limits = [
  '请你现在给我递扳手。','你给我递扳手。','你按下抢答器。',
  '来，大家抽签分组。','老师在群里给同学们发讲义。','她在数字白板上贴便利贴。',
  '大家在桌面上贴便签。','同事在软件里讨论图纸。','他们说在活动室研究图纸。',
  '我在县医院门口分发讲义。','你跟我说了句拉开卷尺。','明天大家讨论图纸。',
  '有空一起拉卷尺。','让我们一起拉卷尺。','他们一人一把扳手递扳手。',
  '我们分开在台上按抢答器。','他自己给自己递扳手。','我给我递来扳手。',
  '我在桌面上用软件贴便利贴。','我在网站首页拍摄吹风车。','大家在平台上抽签分组。',
  '今天我们在群里抽签分组。','大家在掌声中演示怎么贴便签。','软件自动分发讲义。',
  '我负责在活动室发讲义。','我在病房里拧紧螺丝。','好的，我明年在公园里吹风车。',
  '他们曾经准备在舞台上做手影。','我们在试验时遇到事故后拧紧螺丝。','接下来你先把螺丝拧紧。',
  '昨天一起拉卷尺。','独自贴便签。','大家在群里抽签决定顺序。',
  '昨天在台上分发讲义。','你在台上吹纸风车。','你们在台上玩手影游戏。',
  '你给大家发讲义。','你在台上按了抢答器吗？','我帮他拉开了卷尺。',
  '你递过扳手。','你给我递过一把扳手。','她独自在工作室研究图纸。',
  '两人各自在工作室研究图纸。','我们在桌面贴便利贴。','我们在群里发传单。',
  '我们在平台上发传单。','她在数字白板上贴便签纸。','我在地铁站里看人表演手影。',
  '我刚才说我贴了一张便利贴。','我刚才在课本中看见她在舞台上玩手影。','我在网上和邻居讨论设计图。',
  '同事们在会议室约好一起拉卷尺。','我们在网站上用卷尺量长度。','这不是我们讨论图纸。',
  '我在课上讲过抽签分组。','我们不能抽签分组。','我哥快递过一把扳手。',
  '他正在假装拧螺丝。','这节课看他们按响抢答器。','我发现她给桌子拧紧螺丝。',
]
const reported = [
  ['你昨天给我递扳手。','wrenchHandover'],
  ['刚才，你按下了抢答器。','quizBell'],
  ['你们在活动室正在讨论图纸。','atThePlans'],
  ['你在家给椅子拧紧了螺丝。','fastenTurn'],
  ['他一个人在墙上贴便利贴。','curlingNotes'],
  ['我刚才在台上按抢答器。','quizBell'],
  ['我在纸上贴便签纸。','curlingNotes'],
  ['老师给学生们发放讲义。','handoutRipple'],
  ['同伴给他递来扳手。','wrenchHandover'],
  ['她在舞台上吹纸风车。','pinwheelBreeze'],
]

test('不把指令、待办或软件界面画成已发生的动作，保留明确时态和实际地点',()=>{
  for (const text of limits) expectPicture(text)
  for (const [text,id] of reported) expectPicture(text,id)
})

test('整句作用域、严肃内容、权限和用户原图优先于十种新互动',()=>{
  for (const [id,,tags] of handsTogether) {
    const word = tags.split(' ')[0]
    const text = '我们'+word+'。'
    assert.equal(direct(text),id)
    for (const fields of [{private:true},{partial:true},{withdrawn:true},{allowed:false},{allowArt:false},
      {reactions:false},{speakerReactions:false},{paperQuiet:true},{image:{id:'original'}},
      {artSlot:{state:'pending'}},{detail:'发生事故以后'+text},{detail:'请保留原图，'+text},
      {detail:'他说'+text},{detail:'我在讲义上看到'+text}])
      assert.ok(!ids.has(direct(text,fields)),word+' '+JSON.stringify(fields))
    for (const phrase of ['我们没有'+word+'。','大家发生事故后'+word+'。','《'+word+'》。',
      '如果大家'+word+'。','大家'+word+'吗？','之前的'+word+'已撤回。',
      '明天我们'+word+'。','请勿画图，'+text,'他说'+text,'我在讲义上看到'+text])
      expectPicture(phrase)
  }
})
