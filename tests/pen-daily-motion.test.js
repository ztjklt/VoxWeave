import assert from 'node:assert/strict'
import test from 'node:test'
import { layoutField } from '../src/fieldLayout.js'
import { stagePerformances } from '../src/motion/score.js'
import { illustrationCue, inkSubject, penCatalog, spreadDrawing } from '../src/pen/library.js'
import dailyMotion from '../src/pen/library/dailyMotion.js'

const examples = new Map([
  ['tableLift', '我和师傅一起抬起一张桌子。'],
  ['handcartLean', '刚刚，他推着小板车。'],
  ['umbrellaFold', '妈妈在门口收起了雨伞。'],
  ['catchBall', '小张双手接住皮球。'],
  ['tinyScrew', '修理工捡起了一颗螺丝钉。'],
  ['planeLaunch', '小孩把纸飞机扔了出去。'],
  ['clothesline', '隔壁的阿姨在阳台上晾衣服。'],
  ['blockBalance', '我家孩子用积木搭高塔。'],
])
const note = text => ({id:'p',text,label:text,kind:'note',role:'claim',panel:true,w:632})

function projected(text, sceneMode, lead) {
  const items = lead ? [{id:'before',role:'claim',text:lead}] : []
  items.push({id:'p',role:'claim',text})
  const graph = {id:'g',theme:'ink',sceneMode,engineVersion:2,reactions:true,narrated:true,
    activeId:'p',title:'',links:[],branches:[{id:'b',label:'片段 1',groups:[{id:'group',label:'',items}]}]}
  stagePerformances(graph,items.map(item=>item.id))
  const row = layoutField(graph,{simpleMotion:true,scenes:true}).byId.get('p')
  if (examples.has(row?.penKey)) {
    assert.equal(row.label,text)
    assert.ok(row.penWord && text.includes(row.penWord))
  }
  return row?.penKey ?? spreadDrawing(row?.performance)?.[0]
}
const views = text => [illustrationCue(note(text))?.id,projected(text,'auto'),projected(text,'talk')]

test('日常动作沿用原话，单独搜动词能找到原稿但不会凭空多出人物',()=>{
  assert.deepEqual(new Set(dailyMotion.map(row=>row[0])),new Set(examples.keys()))
  for (const entry of dailyMotion) {
    const [id,title,tags] = entry
    assert.equal(inkSubject(id),entry)
    assert.equal(penCatalog.search(title)[0]?.entry,entry)
    assert.ok(!examples.has(illustrationCue(note(title))?.id))
    const actor = id==='tableLift' ? '两位同学一起' : '她'
    assert.deepEqual(penCatalog.spokenFor(id),tags.split(' '))
    for (const word of tags.split(' ')) {
      assert.equal(penCatalog.search(word)[0]?.entry,entry,word)
      assert.ok(!examples.has(illustrationCue(note(word))?.id),word)
      const got = illustrationCue(note(actor+word+'。'))
      assert.equal(got?.id,id,word)
      assert.equal(got.word,word)
    }
    const text = examples.get(id)
    assert.deepEqual(views(text),[id,id,id],text)
    assert.equal(illustrationCue(note(text),new Set([id])),undefined)
  }
})

test('动作不能借用指令、人数不符的讲述、比喻、软件操作和近邻物件',()=>{
  for (const text of [
    '我自己抬起了桌子。','几名学生一起抬桌子。','我和两位同学合力抬桌子。','三个同事合力抬起一张桌子。',
    '五个人抬着桌子。','我和同伴一起去抬桌子。','请两位同学一起抬起桌子。','同学们收伞！','她没有收起雨伞。',
    '三位同学扔纸飞机。','游戏里我接住了皮球。','机器人接住了一个皮球。','小朋友假装捡起螺丝。',
    '机器人推着手推车。','软件搭积木。','这个方法就像搭积木。','我在直播间搭积木。','我在电脑上搭积木。',
    '改天他来接住皮球。','今后我要晾衣服。','我晾衣服了吗？','老人提到我在捡螺丝。','我哥在说怎样收伞。',
    '他要修理手推车。','他在玩手推车模型。','我刚拧紧了螺丝。','收起伞状天线。','姐姐正在捡起螺丝刀。',
    '纸飞机大赛。','这是飞机模型。','我在排队买晾衣服夹子。','老师给孩子们讲的是接住皮球的故事。',
  ]) assert.ok(views(text).every(key=>!examples.has(key)),text)
  assert.equal(illustrationCue(note('他在推婴儿车。'))?.id,'pramWalk')
  assert.equal(illustrationCue(note('我在拧紧螺丝。'))?.id,'fastenTurn')
})

test('发言里有动作时，安静、原图、严肃、未确认或已撤回场景仍保留原有边界',()=>{
  for (const [id,text] of examples) {
    for (const flags of [
      {manual:true},{live:true},{paperQuiet:true},{reactions:false},{speakerReactions:false},{paperProof:true},
      {paperSober:true},{allowArt:false},{image:{id:'self'}},{artSlot:{state:'pending'}},{partial:true},
      {withdrawn:true},{public:false},{private:true},{detail:'这只是比喻，'+text},{detail:'请保留原图，'+text},
    ]) assert.notEqual(illustrationCue({...note(text),...flags})?.id,id,text)
    for (const mode of ['auto','talk']) for (const prior of ['请使用原图。','我们刚参加了悼念会。'])
      assert.ok(!examples.has(projected(text,mode,prior)),prior+text)
  }
})
