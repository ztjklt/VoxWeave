import { test } from 'node:test'
import assert from 'node:assert/strict'
import { layoutField } from '../src/fieldLayout.js'
import { stagePerformances } from '../src/motion/score.js'
import { collections, illustrationCue, inkSubject, penCatalog, spreadDrawing } from '../src/pen/library.js'
import { penDrawing, stampDrawing } from '../src/pen/drawing.js'
import smallChores from '../src/pen/library/smallChores.js'

const ids = new Set(smallChores.map(([id]) => id))
const node = text => ({id:'p', text, label:text, kind:'note', role:'claim', panel:true, w:632})
function project(text,sceneMode,prior=[]) {
  const items = [...prior.map((line,i)=>({id:'a'+i, role:'claim', text:line})), {id:'p',role:'claim',text}]
  const graph = {id:'g', theme:'ink', sceneMode, engineVersion:2, reactions:true, narrated:true,
    activeId:'p', title:'', links:[], branches:[{id:'b', label:'片段 1', groups:[{id:'group', label:'', items}]}]}
  stagePerformances(graph,items.map(item=>item.id))
  const before = structuredClone(graph)
  const row = layoutField(graph,{simpleMotion:true,scenes:true}).byId.get('p')
  assert.deepEqual(graph,before)
  if (ids.has(row?.penKey)) {
    assert.equal(row.label,text)
    assert.ok(row.penWord && text.includes(row.penWord))
    assert.equal(illustrationCue(row)?.id,row.penKey)
  }
  return row?.penKey ?? spreadDrawing(row?.performance)?.[0]
}

function check(text,id) {
  const seen = [illustrationCue(node(text))?.id,project(text,'auto'),project(text,'talk')]
  if (id) assert.deepEqual(seen,[id,id,id],text)
  else assert.ok(seen.every(key=>!ids.has(key)),text+' '+seen.join('/'))
}

test('近景小画不复制笔触，手选和上屏使用同一套路径',()=>{
  const all = collections.flatMap(([,pack])=>pack)
  assert.equal(ids.size,smallChores.length)
  assert.equal(new Set(smallChores.map(row=>JSON.stringify(row[3]))).size,ids.size)
  for (const entry of smallChores) {
    const [id,title,,marks] = entry
    assert.match(id,/^[A-Za-z]{1,26}$/u)
    assert.equal(all.filter(row=>row[0]===id).length,1)
    assert.equal(inkSubject(id),entry)
    assert.equal(penCatalog.search(title)[0]?.entry,entry)
    assert.ok(!ids.has(illustrationCue(node(title))?.id))
    const stamp = stampDrawing(entry).strokes.map(s=>s.d)
    const {strokes} = penDrawing(entry)
    assert.ok(strokes.length>=marks.length)
    let end = 0
    for (const stroke of strokes) {
      assert.ok(stroke.at>=end && stroke.span>0 && stroke.len>0,id)
      assert.ok(stroke.size || stroke.fill,id)
      assert.match(stroke.d,/^M/u)
      assert.doesNotMatch(stroke.d+stroke.ribbon,/NaN|Infinity|undefined/u)
      for (const {x,y} of stroke.line)
        assert.ok(Math.min(x,240-x,y,210-y)>stroke.size,id)
      end = stroke.at+stroke.span
    }
    assert.ok(end>.9 && end<=1,id)
    assert.deepEqual(strokes.map(s=>s.d),stamp)
  }
})

test('近景动作需要有施事的原句，检索、自动和简洁模式取同一动作',()=>{
  for (const [id,,tags] of smallChores) {
    const words = tags.split(' ')
    assert.deepEqual(penCatalog.spokenFor(id),words)
    for (const word of words) {
      assert.equal(penCatalog.search(word)[0]?.entry[0],id,word)
      assert.ok(!ids.has(illustrationCue(node(word))?.id),word)
      check('她'+word+'。',id)
    }
  }
})

test('日常动作认真实施事与工具，保留对方、花盆位置和量词的原字',()=>{
  for (const [text,id] of [
    ['我哥拿着湿抹布把桌面擦干净了。','clothSweep'],
    ['保洁员正用一条毛巾擦桌面。','clothSweep'],
    ['我的儿子把窗户推开了。','windowGust'],
    ['第二组的学生们举起一面旗子。','flagCheer'],
    ['在场的老师用胶带封箱。','tapeTrail'],
    ['姐姐给花架上的两盆鲜花浇了水。','thirstyBloom'],
    ['邻居在院子里给花浇水。','thirstyBloom'],
    ['坐在窗边的奶奶冲我挥手。','helloSleeve'],
    ['那位志愿者向同事们招了招手。','helloSleeve'],
    ['他抬手跟我打了个招呼。','helloSleeve'],
    ['散场后，工作人员合上了帷幕。','velvetClose'],
  ]) check(text,id)
})

test('否定、安排、拟态、屏幕、舞台术语和找原图时不猜日常动作',()=>{
  for (const text of [
    '舞台演出后我们封箱。','老师明天会开窗。','我昨天在电脑上开窗。','直播间里我给花浇水。',
    '我们已经取消了封箱。','我拿着扫帚擦桌面。','新来的机器人助手擦桌子。','游戏里的小孩举旗。',
    '她提到我会吹灭生日蜡烛。','书名是《女儿封箱》。','有人问我有没有浇花？','我正在学挥手。',
    '妹妹朝我说了声早。','我跟我挥手。','抬手向大家挥手。','图纸上是开窗。','我们没把纸箱封好。',
    '他试图举旗。','请把这张原图放上来。','谁在门口举起旗子？','我在网上的教室里打招呼。',
    '我用手势演示打开窗户。','看完电视，老师要求女儿擦了桌子。','向他打招呼。',
  ]) check(text)
})

test('已有挥手、生日、告别不会因扩库丢掉触发词，关闭轻松画面后不画近景',()=>{
  for (const [id,word] of [['birthdayBreath','吹蜡烛'],['waveHello','挥手问好'],['waveHello','挥手致意'],['platformGoodbye','挥手告别']])
    assert.ok(penCatalog.spokenFor(id).includes(word),word)
  for (const [id,,tags] of smallChores) {
    const phrase = node('她'+tags.split(' ')[0]+'。')
    for (const extra of [{manual:true},{live:true},{speakerReactions:false},{paperQuiet:true},
      {paperSober:true},{paperProof:true},{reactions:false},{image:'path'},{artSlot:'chosen'},
      {generated:true},{paired:true},{annotation:true},{detail:'她明天要做的事是'+phrase.label}])
      assert.notEqual(illustrationCue({...phrase,...extra})?.id,id)
    assert.notEqual(illustrationCue(phrase,new Set([id]))?.id,id)
  }
})

test('机器执行的动作只借物品讲清楚，不能给机器画成人体动作',()=>{
  for (const [text,id] of [
    ['机械臂把纸箱摞了起来。','stackCartons'],['机器人把白纸揉成了一团。','paperCrunch'],
    ['那台机器人在阳台上给花浇水。','thirstyBloom'],['一台机器人打开了窗户。','windowGust'],
    ['机器人给瓶子贴了标签。','labelPeel'],['这个机器人用湿毛巾擦桌子。','ragRipple'],
    ['机器人帮同事搬了一箱书。','bookBundle'],['这台机械臂给大家把几本书摆到旁边的书柜上。','shelfSlide'],
    ['机器人整理了书柜。','shelfSlide'],['一台机械臂用放大镜看叶脉。','lensDetail'],
    ['工人拿着放大镜观察叶子。','lensDetail'],['学生们已经把地图铺开。','mapTable'],
  ]) check(text,id)
  for(const text of [
    '机器人挥了挥手。','机器人抬手跟他打招呼。','机器人的助手把箱子堆起来。',
    '机械臂拉上了幕布。','机器人举起小旗。','机器人吹灭了蜡烛。','机器人擦桌子。',
    '他们在游戏里给瓶子贴标签。','哪一台机器人搬了一箱书？','这台机器人的工作是整理书架。',
    '那台机器人教我们给花浇水。','他们讲解如何用放大镜检查发票。','妈妈拿起了放大镜。',
    '大家给人贴标签。','我给数据贴标签。','机器人给老师发了整理书架的教程。',
    '机器人明天帮我搬一箱书。','我不想把那些书放进书柜。','我们用了能开窗的软件。',
  ]) check(text)
})
