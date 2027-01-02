import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { actionParticipants } from '../src/pen/actionScope.js'
import { penDrawing, stampDrawing } from '../src/pen/drawing.js'
import { inkSubject, illustrationCue, penCatalog, spreadDrawing } from '../src/pen/library.js'
import sideBySide from '../src/pen/library/sideBySide.js'
import soloAction from '../src/pen/library/soloAction.js'

const newIds = new Set(sideBySide.map(([id])=>id))
const direct = (text,fields) => illustrationCue({
  id:'p', role:'claim', kind:'note', panel:true, w:632, text, label:text, ...fields,
})?.id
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

// Two literal actions followed by two titles, plans or descriptions per scene.
// Registering phrases alone initially misread 18/22 negative sentences.
const cases = [
  ['saplingPartners','周末我们一起种树。','大家一起植树。','这张图叫一起种树。','一起种树的政策文件。'],
  ['ropeContest','大家参加拔河比赛。','同学们一起拔河。','老师讲的是拔河比赛。','拔河比赛的报名表。'],
  ['fingerDraw','我俩玩猜拳。','咱们玩石头剪刀布。','小程序模拟石头剪刀布。','石头剪刀布游戏的代码。'],
  ['snowBuilders','我们一起堆雪人。','孩子们堆了个雪人。','我在找堆雪人的教程。','堆雪人模型的尺寸。'],
  ['offeredSeat','他起身让座。','她主动给老人让座。','新闻标题是主动让座。','起身让座的公益海报。'],
  ['coupletSpotter','爸爸和我一起贴春联。','早上我们贴对联。','课文叫贴春联。','贴春联教程。'],
  ['shoreCleanup','同学们一起捡垃圾。','今天我们捡拾垃圾。','计划去海边捡垃圾。','捡拾垃圾的宣传图。'],
  ['earbudDuet','我俩共用一副耳机。','两个人一人一只耳机。','小说写的是共用一副耳机。','共用一副耳机的照片。'],
  ['spokePump','哥哥给自行车打气。','我们给单车打气。','假装给自行车打气。','给自行车打气的动画。'],
  ['waterHandoff','她递给我一杯水。','朋友递过一杯水。','这是比喻递过一杯水。','递给我一杯水的台词。'],
  ['portraitFavor','我帮朋友拍照。','我们帮人拍照。','这个品牌叫帮人拍照。','帮朋友拍照的价目表。'],
]

test('两人互动的笔触可独立回放，墨迹和填色均在纸面内',()=>{
  assert.equal(newIds.size,sideBySide.length)
  assert.deepEqual(newIds,new Set(cases.map(([id])=>id)))
  for (const entry of [...sideBySide,...soloAction]) {
    const [id,title,tags,commands] = entry
    assert.equal(inkSubject(id),entry)
    assert.match(id,/^[A-Za-z]{1,26}$/u)
    assert.equal(penCatalog.search(title)[0]?.entry,entry)
    assert.ok(tags.split(' ').length>=2)
    const {strokes} = penDrawing(entry)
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

test('每个动作用完整短语查找，保留已有物件图的直接读法',()=>{
  for (const [id,,tags] of sideBySide) for (const word of tags.split(' ')) {
    assert.ok(penCatalog.spokenFor(id).includes(word),word)
    assert.equal(penCatalog.search(word)[0].entry[0],id,word)
    // Every phrase remains searchable. A bare action like decorating a
    // doorway says nothing about whether someone else helped.
    assert.equal(direct('大家'+word),id,word)
    if (/^(?:一起|两人)/u.test(word)) assert.equal(direct(word),id,word)
  }
  for (const [text,id] of [['我买了一副耳机。','headphones'],['我们拍照。','camera'],
    ['一杯水。','glassWater'],['一辆自行车。','bike']]) assert.equal(direct(text),id,text)
  assert.equal(penCatalog.permits('camera','我帮朋友拍照。','拍照'),false)
  assert.equal(penCatalog.permits('camera','帮朋友拍照的价目表。','拍照'),true)
})

test('自动和讲述取到明确动作，提及教程、标题、计划等不添双人戏',()=>{
  for (const [id,a,b,c,d] of cases) for (const text of [a,b,c,d]) {
    const choices = [direct(text),selected(text,'auto'),selected(text,'talk')]
    // Keep all 22 original positives in the comparison. One has a single
    // explicit actor. The earlier dual illustration overclaimed a helper.
    if (text==='哥哥给自行车打气。') {
      assert.equal(actionParticipants(text,'给自行车打气'),'single')
      assert.deepEqual(choices,['onePump','onePump','onePump'],text)
    } else if (text===a || text===b) assert.deepEqual(choices,[id,id,id],text)
    else assert.ok(choices.every(value=>!newIds.has(value)),text)
  }
})

test('否定、独自做事、隐私、严肃语境和用户原图都不能触发这些互动',()=>{
  for (const [,,tags] of sideBySide) {
    const word = tags.split(' ')[0]
    for (const text of ['我们不再'+word+'。','发生火灾时大家'+word+'。','《'+word+'》。',
      '如果我们'+word+'。','我们要'+word+'吗？','之前的'+word+'已撤回。']) {
      assert.ok(!newIds.has(direct(text)),text)
    }
    for (const fields of [{private:true},{partial:true},{withdrawn:true},{reactions:false},
      {speakerReactions:false},{paperQuiet:true},{image:{id:'original'}},{artSlot:{state:'pending'}},
      {detail:'发生事故以后大家'+word+'。'}]) assert.ok(!newIds.has(direct(word,fields)),word)
  }
  for (const text of ['我自己给自行车打气。','我一个人堆雪人。','妈妈独自捡拾垃圾。','他自己玩石头剪刀布。'])
    assert.ok(!newIds.has(direct(text)),text)
})

// Additional synthetic controls. Before the grammar change the candidate
// was absent from all 33 framed phrases, and all 40 controls stayed quiet.
// Final camera selection is a separate check from catalog eligibility.
const framed = [
  ['春天我们在校园里一起植树。','saplingPartners'],
  ['上周六，大家在山坡上一起种树。','saplingPartners'],
  ['3月12日，我们在小区一起种树。','saplingPartners'],
  ['运动会期间，同学们参加拔河比赛。','ropeContest'],
  ['下午大家在操场上一起拔河。','ropeContest'],
  ['活动结束之前，我们又玩拔河。','ropeContest'],
  ['晚饭后我和妹妹玩石头剪刀布。','fingerDraw'],
  ['轮到我们时，我俩又玩猜拳。','fingerDraw'],
  ['刚才在教室里，同学们玩猜拳。','fingerDraw'],
  ['昨天早上，孩子们在院子里堆雪人。','snowBuilders'],
  ['下雪之后我跟邻居一起堆雪人。','snowBuilders'],
  ['我们在公园里堆了个雪人。','snowBuilders'],
  ['早高峰她在地铁里起身让座。','offeredSeat'],
  ['上车后，他主动给老人让座。','offeredSeat'],
  ['早晨在公交车上，我起身让座。','offeredSeat'],
  ['过年前，我们在家门口贴春联。','coupletSpotter'],
  ['去年冬天妈妈和姐姐一起贴对联。','coupletSpotter'],
  ['吃过午饭后，大家贴上春联。','coupletSpotter'],
  ['午休时大家在河边捡拾垃圾。','shoreCleanup'],
  ['周末我和几个同学一起捡垃圾。','shoreCleanup'],
  ['随后大家在沙滩上清理海滩垃圾。','shoreCleanup'],
  ['放学后我俩在车上共用一副耳机。','earbudDuet'],
  ['那天晚上，我和他一人一只耳机。','earbudDuet'],
  ['在回家的路上我们共用一副耳机。','earbudDuet'],
  ['出发前，我们给自行车打气。','spokePump'],
  ['早上我跟爸爸在楼下给车胎打气。','spokePump'],
  ['昨天我们在车库里一起给单车打气。','spokePump'],
  ['比赛结束之后，朋友递给我一杯水。','waterHandoff'],
  ['到家时，妈妈递来一杯水。','waterHandoff'],
  ['午饭前她在客厅递给他一杯水。','waterHandoff'],
  ['旅途中，我们在桥边帮人拍照。','portraitFavor'],
  ['在公园里我帮朋友拍照。','portraitFavor'],
  ['后来，我和同事在广场上帮人拍照。','portraitFavor'],
]
const otherUses = [
  '我在公园里堆雪人。','爸爸一个人在门口贴对联。',
  '这个周末，我独自给车胎打气。','我一人在海边捡拾垃圾。',
  '她自己在课后栽下树苗。','我们各自堆雪人。',
  '我和同事分头给自行车打气。','今天在他们学校里我一个人捡拾垃圾。',
  '我们听说大家一起堆雪人。','运动会后老师讲的是一起种树。',
  '我们在网页上一起种树。','今天在课堂里我们学习给车胎打气。',
  '下课之前大家放弃了贴春联。','大家不是一起植树。',
  '新闻播完后，标题是起身让座。','上周末大家没在校园里堆雪人。',
  '下班后，我们没有去海边捡垃圾。','社团活动结束后，我们准备参加拔河比赛。',
  '我在家里看到朋友递来一杯水。','上车时，谁会主动让座。',
  '在剧场里我模仿同事起身让座。','我们没有一起在院子里堆雪人。',
  '录音里大家在公园里一起种树。','在公园里，有人说我们一起种树。',
  '在校园里，大家正在讨论贴春联。','今天老师在讲给自行车打气。',
  '我俩在教室里看猜拳游戏的教程。','我们在开会时看到了贴春联的广告。',
  '今天我们在公交车上不想给老人让座。','活动结束后，给自行车打气。',
  '我在医院给别人递过一杯水。','上周，我们在校园里各自堆了个雪人。',
  '我们学校门口我贴对联。','我亲眼看到他们贴春联。',
  '我在网上看到两个人共用耳机。','我独自一人玩猜拳。',
  '在失物招领处递来一杯水的故事。','他准备上课时我们一起种树。',
  '她今天也许帮朋友拍照。','昨天我和还没到的同学一起捡垃圾。',
]

test('在明确的时间、场所、角色与连接语之后，完整动作保留候选资格',()=>{
  for (const [text,id] of framed) {
    assert.equal(direct(text),id,text)
    for (const mode of ['auto','talk']) assert.equal(selected(text,mode),id,text)
  }
})

test('同一个动作随明确施事人数改变，单人画也遵守安全和公开检查',()=>{
  const variants = new Set(soloAction.map(([id])=>id))
  assert.equal(variants.size,5)
  const expect = (text,expected)=>{
    for (const subject of [direct(text),selected(text,'auto'),selected(text,'talk')]) {
      if (expected) assert.equal(subject,expected,text)
      else assert.ok(!variants.has(subject) && !newIds.has(subject),text)
    }
  }
  for (const [word,alone,group] of [
    ['种树','onePlanter','saplingPartners'],['栽下树苗','onePlanter','saplingPartners'],
    ['给车胎打气','onePump','spokePump'],['给自行车打气','onePump','spokePump'],
    ['捡起垃圾','oneCleanup','shoreCleanup'],['捡塑料瓶','oneCleanup','shoreCleanup'],
    ['堆了个雪人','oneSnow','snowBuilders'],['堆雪人','oneSnow','snowBuilders'],
    ['贴对联','oneCouplet','coupletSpotter'],['贴上春联','oneCouplet','coupletSpotter'],
  ]) {
    for (const prefix of ['妈妈','小朋友','我一个人在院子里','散完步，他']) expect(prefix+word+'。',alone)
    for (const prefix of ['同事们','到家后，我和妈妈','大家在公园里']) expect(prefix+word+'。',group)
    for (const prefix of ['','我们各自','我们去看别人','老师说她','他们假装','我不再','一人一起','练习题是'])
      expect(prefix+word+'。')
    for (const fields of [{private:true},{partial:true},{withdrawn:true},{reactions:false},
      {paperQuiet:true},{image:{id:'kept'}},{artSlot:{state:'pending'}},{detail:'我在讲解他'+word+'。'}]) {
      assert.ok(!variants.has(direct('他'+word+'。',fields)),word)
    }
  }
  for (const [id,,tags] of soloAction) for (const tag of tags.split(' ')) {
    assert.equal(penCatalog.search(tag)[0]?.entry[0],id,tag)
    assert.equal(direct(tag),id,tag)
    assert.ok(!variants.has(direct('同学们'+tag)),tag)
  }
  expect('我给雪人戴帽子。')
  expect('吃完饭，她递给他一杯水。','waterHandoff')
  expect('工作结束后，在楼下我们一起栽树。','saplingPartners')
  expect('我看到他跑完步，大家一起种树。')
})

test('地点、转述、计划、分头行动和单独完成不能制造搭档',()=>{
  for (const text of otherUses) {
    for (const choice of [direct(text),selected(text,'auto'),selected(text,'talk')])
      assert.ok(!newIds.has(choice),text)
  }
})

test('参与者取自当前作用域，不能从地点名、所属者或另一个时间短句推断',()=>{
  for (const [prefixes,meaning] of [
    [['哥哥','我自己','一个人','独自一人','昨天下午他在门口','我在他们学校门口',
      '我们下课后，我一个人','她在公园里自己','昨天早上一个同学','到家后，妈妈'],'single'],
    [['同学们放学以后','在家门口，我和邻居','大家在楼下','爸爸带着我一起','周六早上，我们',
      '我在车库跟同学一起','上周末大家','志愿者们在校园里','我和妹妹一块儿','两个人'],'group'],
    [['','放学后','我们班上课前','在他们学校里','我们学校里','我看到大家一起',
      '我和同学各自','我们在操场上分别','我独自一人一起','他说完后','大家准备在演出后',
      '《书里的故事》','他们离开后','朋友圈里大家','我们身后','我和我','我们在老师口述时'],'unknown'],
  ]) {
    for (const prefix of prefixes) {
      const text = prefix+'堆雪人。'
      assert.equal(actionParticipants(text,'堆雪人',prefix.length),meaning,text)
      assert.equal(actionParticipants(text,'堆雪人'),meaning,text)
    }
  }
  assert.equal(actionParticipants('我在公园里一起堆雪人。','一起堆雪人'),'group')
  assert.equal(actionParticipants('我在公园里一起堆雪人。','堆雪人'),'group')
  assert.equal(actionParticipants('我在公园里堆雪人。','堆雪人',1),'unknown')
  assert.equal(actionParticipants('他堆雪人，我也堆雪人。','堆雪人'),'unknown')
  assert.equal(actionParticipants('他堆雪人的照片。','堆雪人'),'unknown')
  assert.equal(actionParticipants('我在家贴春联。','贴春联'),'single')
  assert.equal(actionParticipants('他给自行车打气。','给自行车打气'),'single')
  assert.equal(actionParticipants('独自一人给单车打气。','给单车打气'),'single')
})

test('明确单人和未交代施事者时，五种普通活动不因手绘成对而过度推断',()=>{
  for (const verb of ['给自行车打气','贴春联','捡拾垃圾','堆雪人','栽下树苗']) {
    for (const start of ['','他','独自一人','她在家里','下课后，','一个人','上午他自己'])
      assert.ok(!newIds.has(direct(start+verb+'。')),start+verb)
    for (const start of ['他和同学','我俩在家里','大家一起','那天我们'])
      assert.ok(newIds.has(direct(start+verb+'。')),start+verb)
  }
})
