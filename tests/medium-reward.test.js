import { test } from 'node:test'
import assert from 'node:assert/strict'
import { illustrateRows, livingDetail, pictureFor, retainedPicture } from '../src/motion/album.js'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { illustrationCue, spreadDrawing } from '../src/pen/library.js'

const direct = (text,fields={}) => illustrationCue({
  id:'p', role:'claim', text, label:text, kind:'note', panel:true, w:632, ...fields,
})?.id
function live(text) {
  const event = { serial:4, text, final:false }
  return livingDetail(event,event)
}
function projected(text,sceneMode,fields={},guide) {
  const point = { id:'p', role:'claim', text, ...fields }
  const graph = { id:'g', theme:'ink', sceneMode, engineVersion:2, reactions:true,
    narrated:true, activeId:'p', title:'', links:[], branches:[
      {id:'b', label:'片段 1', groups:[{id:'group', label:'', items:[point]}]},
    ] }
  stagePerformances(graph,['p'],guide && new Map([['p',guide]]))
  const saved = structuredClone(graph)
  const row = layoutField(graph,{simpleMotion:true,scenes:true}).byId.get('p')
  assert.deepEqual(graph,saved)
  const staged = graph.branches[0].groups[0].items[0]
  assert.equal(staged.text,text)
  return { staged, row, key:row?.penKey || spreadDrawing(row?.performance)?.[0] || row?.performance?.picture }
}

// The medium may still be illustrated. The in-app item is not its real-world counterpart.
const online = [
  '有人在直播间送鲜花。','她在语音房收到了一束花。','昨晚粉丝给主播刷了鲜花。',
  '她刚在直播房给我送了一束花。','她用积分在直播间送了一束花。','我点了赠送鲜花的按钮。',
  '他在弹幕里刷花瓣。','网友在连麦房里赠送鲜花。','我给主播打赏过一只蝴蝶。',
  '在游戏里，我给同伴送了一棵大树。','观众在直播间刷了一把扇子。','直播间里我送了蝴蝶、鲜花、飞机。',
  '观众给主播送了鲜花和蝴蝶。','直播间里我向主播打赏了鲜花。','她在聊天室送给朋友一架飞机。',
  '她在直播平台上赠送鲜花。','她在游戏商城赠送了一份早餐。','我们给直播间配置了鲜花特效。',
  '刚才在直播间，我送了一束花。','我刚在直播间，给她送了一束花。','礼物栏里有一束花。',
  '我在直播间现场打赏了蝴蝶。','这份举报材料提到了虚拟鲜花。','她在直播间把鲜花送给了对方。',
]
const physical = new Set(['garden','petalOffer','swallowtail','airplane','fan','breakfast','meal'])
test('虚拟奖励在临时预览、源词、直接手绘和两种投影中都不认作实体',()=>{
  for (const text of online) {
    const results = [direct(text),pictureFor(text)?.picture,live(text)?.picture]
    for (const mode of ['auto','talk']) {
      const {staged,key} = projected(text,mode)
      results.push(staged.performance?.picture,key)
    }
    assert.ok(results.every(key=>!physical.has(key)),text+' '+results.join('/'))
  }
})

test('旧分镜、较长推荐词和被截取的片段沿用完整原句的物义判断',()=>{
  const source = '她在直播间送了一束花。'
  for (const text of [source,'送了一束花','一束花']) {
    for (const word of ['一束花','送了一束花','直播间送了一束花','直播间']) {
      if (!text.includes(word)) continue
      const cue = { picture:'garden', word }
      assert.equal(retainedPicture(text,source,cue),false,word)
      const shots = []
      const entry = {id:'p',text,role:'claim'}
      illustrateRows([entry],[{...entry,text:source}],shots,new Map(),new Map([['p',cue]]))
      assert.ok(shots.every(s=>s.picture!=='garden'),word)
      const performance = {...cue, id:'p',owner:'p',kind:'spread',action:'introduce',source:text,phrase:text}
      for (const mode of ['auto','talk']) {
        const {row,key} = projected(text,mode,{detail:source,performance},cue)
        assert.notEqual(row?.performance?.picture,'garden')
        assert.ok(!physical.has(key),word)
      }
    }
  }
})

test('媒体里的真实景物、实物授受、就餐、寄送、文件传送和账单不受影响',()=>{
  for (const [text,picture,word] of [
    ['主播在花园里采访了园丁。','garden','花园'],['我在直播里拍到了一只蝴蝶。','garden','蝴蝶'],
    ['她从花店给主播送了鲜花。','garden','鲜花'],['我在直播间下单了一束鲜花。','garden','鲜花'],
    ['在直播间。她送了一束花。','garden','一束花'],['她在人群里给主播送了一束花。','garden','一束花'],
    ['我给主播寄了一束花。','garden','一束花'],['她在舞台上给主播赠送了鲜花。','garden','鲜花'],
    ['我在直播间亲手送给客人一束花。','garden','一束花'],['她在游戏里观察虚拟蝴蝶振翅。','garden','蝴蝶'],
    ['我给主播发送了邮件。','mail','邮件'],['我在直播间发送了一份文档。','book','文档'],
    ['直播里的同事发送了视频。','cinema','视频'],['我在直播间送餐。','meal','送餐'],
    ['我记录了打赏的交易。','ledger','交易'],['直播间里展示了打赏的规则。','book','规则'],
  ]) {
    assert.equal(retainedPicture(text,undefined,{picture,word}),true,text)
    assert.equal(pictureFor(text)?.word,word,text)
  }
  for (const [text,id] of [
    ['我给同事送了一束花。','petalOffer'],['我在礼堂向老师递上一束鲜花。','petalOffer'],
    ['我在直播里拍到了一只蝴蝶。','swallowtail'],['她亲手炒了菜。','wokArc'],
    ['我们在院子里玩跷跷板。','seesawSwitch'],
  ]) for (const mode of ['auto','talk']) assert.equal(projected(text,mode).key,id,text)
})

test('仅排除本地赠送物，保留后续景物与同名实物的原文位置',()=>{
  for (const [text,word] of [
    ['直播间送了鲜花，窗外的大树正在发芽。','大树'],
    ['她给主播打赏了蝴蝶，后来看到一只蝴蝶。','蝴蝶'],
    ['我给主播刷了火箭，后来去公园看蝴蝶。','蝴蝶'],
    ['她在直播间送鲜花，随后镜头拍到一束鲜花。','鲜花'],
    ['我在花园里给主播刷了蝴蝶。','花园'],
  ]) {
    const selected = pictureFor(text)
    assert.equal(selected?.word,word,text)
    assert.equal(selected.index,text.lastIndexOf(word),text)
    assert.equal(live(text)?.index,text.lastIndexOf(word),text)
  }
})

test('消息表情只表示符号，实拍的同名景物仍可保留',()=>{
  for (const [text,target] of [
    ['主播向观众发送了鲜花表情。','garden'],['他把一枚鲜花表情发给了我。','garden'],
    ['她给同事发送了星空表情。','orbit'],['同伴发来了一张蝴蝶表情包。','garden'],
    ['朋友在群里把飞机表情发给大家。','airplane'],['主播转发了扇子表情。','fan'],
    ['我给同事发了一个火箭表情。','rocket'],['他在评论区回了个扇子表情。','fan'],
  ]) {
    assert.notEqual(pictureFor(text)?.picture,target,text)
    assert.notEqual(live(text)?.picture,target,text)
    assert.notEqual(direct(text),target,text)
    for (const mode of ['auto','talk']) assert.notEqual(projected(text,mode).key,target,text)
  }
  for (const text of ['她发了一张蝴蝶的照片。','我给朋友寄了蝴蝶贴纸。','她贴好了墙上的蝴蝶贴纸。'])
    assert.equal(pictureFor(text)?.word,'蝴蝶',text)
  assert.equal(direct('他给主播发送了刚才拍到的飞机。'),'airplane')
})

test('拒绝、撤回、隐私和已选原件不产生新的自动实体插图',()=>{
  for (const text of ['不要画鲜花，保留原图。','撤回我在直播间送鲜花的记录。','他没有给主播刷火箭。',
    '她压根没在直播间送过鲜花。','是谁在语音房送了一束花？','不要上屏我给主播送花的消息。']) {
    assert.ok(!physical.has(direct(text)),text)
    for (const mode of ['auto','talk']) assert.ok(!physical.has(projected(text,mode).key),text)
  }
  const text = '妈妈在窗边拿起一束鲜花。'
  for (const patch of [{private:true},{withdrawn:true},{partial:true},{allowArt:false},{image:'original'}]) {
    assert.equal(direct(text,patch),undefined)
    const {staged,key} = projected(text,'talk',patch)
    assert.equal(staged.image,patch.image)
    assert.ok(!physical.has(key))
  }
})
