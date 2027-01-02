import test from 'node:test'
import assert from 'node:assert/strict'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { penDrawing, stampDrawing } from '../src/pen/drawing.js'
import { inkSubject, illustrationCue, penCatalog, spreadDrawing } from '../src/pen/library.js'
import pairs from '../src/pen/library/gesturePairs.js'

const ids = new Set(pairs.map(([id])=>id))
const paper = text => ({id:'p',role:'claim',kind:'note',panel:true,w:632,label:text,text})
function projected(text,sceneMode) {
  const graph = {id:'g',theme:'ink',engineVersion:2,narrated:true,reactions:true,activeId:'p',title:'',links:[],
    branches:[{id:'b',label:'片段 1',groups:[{id:'g',label:'',items:[{id:'p',role:'claim',text}]}]}],sceneMode}
  stagePerformances(graph,['p'])
  const prior = structuredClone(graph)
  const row = layoutField(graph,{simpleMotion:true,scenes:true}).byId.get('p')
  assert.deepEqual(graph,prior)
  if (ids.has(row?.penKey)) {
    assert.equal(row.label,text)
    assert.ok(row.penWord && text.includes(row.penWord))
    assert.equal(illustrationCue(row)?.id,row.penKey)
  }
  return row?.penKey ?? spreadDrawing(row?.performance)?.[0]
}
const choices = text => [illustrationCue(paper(text))?.id,projected(text,'auto'),projected(text,'talk')]

const spoken = [
  ['keyLoopPass','房东把钥匙递给了我。','下班时，值班员递给我一串钥匙。','舅舅把车钥匙还给了我。','中午，店主递给了朋友一把钥匙。'],
  ['teaRefill','爷爷给客人倒茶。','休息的时候，师傅给徒弟斟茶。','她给老师斟了一杯热茶。','店主为邻居续了茶。'],
  ['bouncePartner','上课时，我给同桌做了个击地传球。','后卫一个击地传球，队友接住了。','选手给队友来了一记击地传球。','教练击地把球传给了他。'],
  ['kittenTransfer','姐姐把小猫抱给了我。','志愿者把小猫递给领养人。','哥哥把这只小猫递给爸爸。','同事把猫咪抱给了摄影师。'],
]

test('跨情境转交只画实际动作，文字和接手对象都在公开原句中',()=>{
  for (const [id,...lines] of spoken) for (const text of lines) {
    assert.deepEqual(choices(text),[id,id,id],text)
    assert.equal(illustrationCue(paper(text),new Set([id])),undefined)
  }
})

test('书名、转述、模拟、计划、指令、换物和单人不会变成两人互动',()=>{
  const errors = []
  for (const text of [
    '他把成功的钥匙交给了团队。','店铺的招牌上写着给客人倒茶。','那个软件只模拟篮球击地传球。','我没把小猫递给别人。',
    '她把车钥匙交给自动机。','他递给我一串钥匙的照片。','朋友刚才把数字钥匙交给了我。','我只看见他把钥匙递给妈妈。',
    '这是一个比喻，姐姐把小猫抱给我。','他把我发的小猫表情包递给邻居。','姐姐把猫咪玩偶抱给了弟弟。','她把猫咪的照片递给老师。',
    '视频里，队长击地把球传给我。','他击地传给我。','上课时，队长击地传球。','教练一个击地传球，没有人接到。',
    '旅客给自己倒茶。','给客人倒茶。','我给我倒茶。','我独自给客人倒茶。','你给客人倒茶。','她给客人倒了杯茶吗？',
    '在直播间，朋友把小猫抱给了我。','我明天给朋友倒茶。','我来给朋友倒茶。','我准备把钥匙还给邻居。','请把钥匙交给她。',
    '老师念着《爷爷给客人倒茶》。','他刚才说，房东把钥匙递给了我。','我在医院给客人倒茶。','我给客人倒茶这句是口误。',
    '他把钥匙交给我，我又还回去了。','手球训练时，教练击地把球传给我。','她在游戏里给客人倒茶。',
    '排球课上，我给朋友做了个击地传球。','她击地把篮传给我。','你来给邻居倒茶。','我给队友来个击地传球。',
    '我去把钥匙交给店主。','我会给同桌做个击地传球。','她把小猫抱给猫咪。','他把钥匙交给智能助手。',
  ]) if (choices(text).some(choice=>ids.has(choice))) errors.push(text)
  assert.deepEqual(errors,[])
})

test('轻松场景不能覆盖手选图、原件、安静开关和严肃段落',()=>{
  for (const [id,text] of spoken) {
    for (const state of [
      {manual:true},{live:true},{paperSober:true},{paperQuiet:true},{paperProof:true},{reactions:false},
      {speakerReactions:false},{image:'local-only'},{poster:true},{artSlot:{}},{private:true},{withdrawn:true},
      {detail:'这段是引语。'+text},{detail:'请只保留原图。'+text},{detail:'当时有人受伤。'+text},
    ]) assert.notEqual(illustrationCue({...paper(text),...state})?.id,id,text+JSON.stringify(state))
  }
})

test('目录只供手选，已有单物件和交接仍可用，每一笔顺序及边界可核',()=>{
  for (const [id,title,tags,marks] of pairs) {
    const entry = inkSubject(id)
    assert.equal(entry[1],title)
    assert.match(id,/^[A-Za-z]{1,26}$/u)
    assert.equal(penCatalog.search(title)[0]?.entry,entry)
    assert.deepEqual(penCatalog.spokenFor(id),[])
    for (const word of tags.split(' ')) {
      assert.equal(penCatalog.search(word)[0]?.entry,entry,word)
      assert.notEqual(illustrationCue(paper(word))?.id,id)
    }
    const {strokes} = penDrawing(entry)
    assert.ok(strokes.length>=marks.length)
    let end = 0
    for (const stroke of strokes) {
      assert.ok(stroke.len>0 && stroke.span>0 && stroke.at>=end && (stroke.size || stroke.fill))
      assert.doesNotMatch(stroke.d+stroke.ribbon,/NaN|Infinity|undefined/u)
      const pad = stroke.size
      for (const {x,y} of stroke.line)
        assert.ok(x>pad && x<240-pad && y>pad && y<210-pad,id)
      end = stroke.at+stroke.span
    }
    assert.ok(end>.90 && end<=1)
    assert.deepEqual(stampDrawing(entry).strokes.map(s=>s.d),strokes.map(s=>s.d))
  }
  for (const [word,id] of [['钥匙','key'],['小猫','cat'],['篮球','basketball'],['茶壶','teapot'],
    ['她递给我一把扳手。','wrenchHandover'],['朋友递过一杯水。','waterHandoff']])
    assert.equal(illustrationCue(paper(word))?.id,id,word)
})
