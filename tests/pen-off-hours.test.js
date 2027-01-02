import { test } from 'node:test'
import assert from 'node:assert/strict'
import { layoutField } from '../src/fieldLayout.js'
import { stagePerformances } from '../src/motion/score.js'
import { collections, illustrationCue, inkSubject, penCatalog, spreadDrawing } from '../src/pen/library.js'
import { penDrawing, stampDrawing } from '../src/pen/drawing.js'
import offHours from '../src/pen/library/offHours.js'

const ids = new Set(offHours.map(([id]) => id))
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

test('日常一幕采用独立手写路径，笔顺、边界与手动印章一致',()=>{
  const all = collections.flatMap(([,pack])=>pack)
  assert.equal(ids.size,offHours.length)
  for (const entry of offHours) {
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

test('标题和孤立词只供检索，完整动作用原文进入直接、自动和讲述路径',()=>{
  const lead = {seatClick:'我在车里',petalOffer:'我给同事',seesawSwitch:'姐妹俩'}
  for (const [id,,tags] of offHours) {
    const words = tags.split(' ')
    assert.deepEqual(penCatalog.spokenFor(id),words)
    for (const word of words) {
      assert.equal(penCatalog.search(word)[0]?.entry[0],id,word)
      assert.ok(!ids.has(illustrationCue(node(word))?.id),word)
      check((lead[id] || '她')+word+'。',id)
    }
  }
})

const examples = [
  ['leashBounce','傍晚我去遛狗。','他在小区里遛小狗。','妈妈带狗散步。','刚才我牵着狗散步。'],
  ['wokArc','我在厨房里炒菜。','哥哥正在颠锅。','我亲手炒了菜。','爸爸在家翻炒蔬菜。'],
  ['rollerFleck','我在楼下刷墙。','师傅正在粉刷墙面。','工人给墙刷漆。','我们俩在旧屋里刷了墙。'],
  ['sandReveal','孩子们在沙滩上堆沙堡。','小朋友堆了一座沙堡。','刚才，我和朋友一起搭沙堡。','小孩独自搭了个沙堡。'],
  ['appleTwist','我在果园摘苹果。','爷爷刚摘了个苹果。','上周末，我们在山坡上采苹果。','邻居在院里摘了一个苹果。'],
  ['petalOffer','我给姐姐送了一束花。','演出结束后，观众向老师递上一束鲜花。','她给我送了鲜花。','我们给伙伴递过一束花。'],
  ['seatClick','上车后，我系好安全带。','乘客已经扣好了安全带。','他坐在车里扣上安全带。','我在出租车上系上安全带。'],
  ['seesawSwitch','孩子们在公园玩跷跷板。','我和朋友一起坐跷跷板。','两个小朋友玩了跷跷板。','我们俩坐上了跷跷板。'],
]

test('场所与接收者不抢走完整动作，最近使用过的画留空',()=>{
  assert.deepEqual(new Set(examples.map(([id])=>id)),ids)
  for (const [id,...lines] of examples) {
    for (const text of lines) check(text,id)
    assert.equal(illustrationCue(node(lines[0]),new Set([id])),undefined)
  }
  check('给孩子系鞋带。','laceHelp')
})

test('口令、近邻、假设、转述、虚拟房间、职业安全带和单人动作不得触发',()=>{
  for (const text of [
    '黄昏遛弯。','狗追着人跑。','出示二维码。','我准备炒菜。','你炒菜。','她会颠勺吗？',
    '他说我牵着狗散步。','我没有堆沙堡。','不是我去摘苹果。','如果他去遛狗。','调出我刷墙的照片。',
    '我在游戏里刷墙。','标题是搭沙堡。','原来的数据表叫摘苹果。','他在仿真训练场遛狗。',
    '我在手机农场摘苹果。','我在聊天室里给伙伴送鲜花。','我在直播大厅给老师送鲜花。',
    '我们在电竞房送鲜花。','我在悼念会上递过一束花。','我在墓园里送了一束花。','我给我送了一束花。',
    '我独自送鲜花。','我在攀岩馆系安全带。','我在工地系好安全带。','乘客系好安全带！',
    '上车后，你系好安全带！','大家现在系好安全带。','我在飞机上系好安全带。','我在车间里扣上安全带。',
    '我自己坐跷跷板。','她看孩子们玩跷跷板。','两个孩子没有坐上跷跷板。','我们俩玩跷跷板吗？',
    '价格波动像两个小朋友玩跷跷板。','原图里我去遛狗。','撤回我刚说的颠勺。','请别画我刷墙。',
  ]) check(text)
})

test('用户资料、隐藏、待核、严肃上下文和已关闭的轻松旁白继续优先',()=>{
  for (const [id,text] of examples) {
    for (const fields of [{paperQuiet:true},{paperSober:true},{paperProof:true},{manual:true},{live:true},
      {reactions:false},{speakerReactions:false},{private:true},{withdrawn:true},{verifiedShort:true},
      {partial:true},{allowArt:false},{public:false},{image:{id:'original'}},{artSlot:{state:'pending'}},
      {detail:'他说'+text},{detail:'别画，'+text},{detail:'保留原图，'+text}])
      assert.notEqual(illustrationCue({...node(text),...fields})?.id,id,text)
    for (const mode of ['auto','talk']) {
      for (const prior of ['我们参加了悼念会。','刚从灵堂回来。','请保留原图。','接下来是一组现场照片。'])
        assert.ok(!ids.has(project(text,mode,[prior])),prior+text)
    }
  }
})
