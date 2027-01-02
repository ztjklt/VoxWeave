import assert from 'node:assert/strict'
import test from 'node:test'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { illustrationCue, inkSubject, penCatalog } from '../src/pen/library.js'
import moments from '../src/pen/library/sharedMoments.js'

const cases = new Map([
  ['armMatch','我跟同事掰手腕。'],
  ['boatInStep','我和妹妹一起划船。'],
  ['cupClink','两位邻居举杯相碰。'],
  ['penOffer','小周递给我一支笔。'],
  ['quietComb','姐姐给我梳了梳头发。'],
  ['busDash','有个男生跑着追公共汽车。'],
  ['kittenSupper','有人在喂小猫。'],
  ['showerPup','她刚刚帮狗狗洗了个澡。'],
  ['posterCorners','有人正在贴宣传画。'],
  ['eggCrack','师傅把鸡蛋打进了碗里。'],
  ['keyTurn','他拿钥匙把挂锁打开了。'],
  ['kiteRun','我们家孩子在放风筝。'],
])
function point(text) {
  return {id:'p',text,label:text,kind:'note',role:'claim',panel:true,w:632}
}
function frame(final) {
  return streamProjector('whisper-speakers').advance({final,speaker:1,time:4400,at:0,to:4.4}).graph
}
function live(graph, simpleMotion=true) {
  const field = layoutField(stabilizeField(structuredClone(graph)),{simpleMotion})
  return field.byId.get(field.activeId)
}

test('同一说法从听写投影到保存重显保留实际动宾关系，单独浏览时不添加角色',()=>{
  assert.deepEqual(new Set(moments.map(([id])=>id)),new Set(cases.keys()))
  for (const entry of moments) {
    const [id,title,tags] = entry
    assert.equal(inkSubject(id),entry)
    assert.equal(penCatalog.search(title)[0]?.entry,entry)
    for (const term of [title,...tags.split(' ')]) {
      assert.ok(penCatalog.search(term).some(row=>row.entry===entry),term)
      assert.ok(!cases.has(illustrationCue(point(term))?.id),term)
    }
    const text = cases.get(id)
    const cue = illustrationCue(point(text))
    assert.equal(cue?.id,id,text)
    const graph = frame(text)
    const original = structuredClone(graph)
    const row = live(graph)
    assert.equal(row?.penKey,id,text)
    assert.equal(row.penWord,cue.word,text)
    assert.ok(row.label.includes(cue.word),text)
    assert.ok(!cases.has(live(graph,false)?.penKey),text)
    const saved = {...point(row.label),detail:text,penKey:id,penWord:cue.word}
    assert.equal(illustrationCue(saved)?.id,id,text)
    assert.equal(illustrationCue(saved,new Set([id])),undefined)
    for (const flags of [
      {manual:true},{live:true},{paperQuiet:true},{paperProof:true},{paperSober:true},
      {private:true},{withdrawn:true},{partial:true},{reactions:false},{speakerReactions:false},
      {image:'source'},{artSlot:{state:'pending'}},{detail:'我们打算，'+text},{detail:text+text},
      {label:cue.word,text:cue.word},{penWord:cue.word.slice(1)},
    ]) assert.equal(illustrationCue({...saved,...flags}),undefined,text)
    assert.deepEqual(graph,original)
  }
})

test('角色或人数冲突、只有物件、软件操作、转述、指令及否定句不能补出新的动作',()=>{
  for (const text of [
    '我自己掰手腕。','议程是掰手腕比赛。','两个学生要掰手腕。','老师让他们俩掰手腕。',
    '我独自划着小船。','我和两位同学划船。','我和我一起划船。','大家一起划船。','他俩玩划船游戏。',
    '她独自举杯。','三个人碰杯。','请两位朋友来碰杯。','我和同事打算碰杯。',
    '老师把钢笔递给自己。','我给朋友们递笔。','我递给他一笔钱。','我手里有一支笔。','机器把笔递给了他。',
    '她给玩偶梳头。','老师在讲怎么给孩子梳头。','妈妈拿着一把梳子。','女孩在梳头。',
    '公交车站。','我们在讨论追公交车。','他说他在喂猫。','小朋友正在喂猫头鹰。','我在游戏里喂猫。',
    '有人给小狗洗澡吗？','狗狗洗澡的照片。','请给小狗洗个澡。','屏幕上有人贴宣传画。',
    '我看了一张海报。','海报是这篇讲义的标题。','我搅了搅碗里的蛋液。','我剥开鸡蛋。',
    '我在手机上开锁。','我没有用钥匙打开挂锁。','家里有一把挂锁。','明天我准备去放风筝。','我看见别人放风筝。',
  ]) {
    assert.ok(!cases.has(illustrationCue(point(text))?.id),text)
    assert.ok(!cases.has(live(frame(text))?.penKey),text)
  }
  assert.equal(illustrationCue(point('放风筝'))?.id,'kite')
  assert.equal(illustrationCue(point('一只小猫'))?.id,'cat')
})

test('水边动作可以取代空背景，不能盖住工程、附件或有内容的水系图',()=>{
  for (const text of ['她在江边打了个水漂。','同学在湖边打水漂。']) {
    const graph = frame(text)
    assert.equal(live(graph)?.penKey,'stoneSkips',text)
    for (const patch of [{manual:true},{items:[{label:'支流'}]},{caption:'工程'},{cover:'照片'},{locked:true}]) {
      const copy = structuredClone(graph)
      const shot = copy.branches[0].groups[0].items[0].performance
      if (!shot) continue
      Object.assign(shot,patch)
      assert.notEqual(live(copy)?.penKey,'stoneSkips',JSON.stringify(patch))
    }
  }
  for (const text of ['他在河道治理区打水漂。','他在江边花的钱全打水漂了。','她说下次在江边打水漂。',
                       '我没有在江边打水漂。','她说别人打过水漂。'])
    assert.notEqual(live(frame(text))?.penKey,'stoneSkips',text)
})

test('普通划船可以画出双桨，水利、行程或有实质内容的演出保留原主题',()=>{
  for (const text of ['我和师傅在河道治理区划船。','我们俩在起点划船。','旅程中我和朋友划船。','我们俩在水库划船。'])
    assert.notEqual(live(frame(text))?.penKey,'boatInStep',text)
  const graph = frame('两个同学在湖上划船。')
  assert.equal(live(graph)?.penKey,'boatInStep')
  for (const flags of [
    {word:'水流',label:'水流',accent:'水流'},{items:[{label:'支流'}]},{action:'inspect'},{main:'水位'},
    {origin:'材料'},{caption:'行程'},{images:['photo']},{lookup:true},{manual:true},{cover:true},
  ]) {
    const copy = structuredClone(graph)
    Object.assign(copy.branches[0].groups[0].items[0].performance,flags)
    assert.notEqual(live(copy)?.penKey,'boatInStep',JSON.stringify(flags))
  }
})

test('短动宾也能成立时保留完整的容器短语，不能跳过否定或未完成部分',()=>{
  const text = '我往碗里磕了个鸡蛋。'
  const cue = illustrationCue(point(text))
  assert.equal(cue?.id,'eggCrack')
  assert.equal(cue.word,'往碗里磕了个鸡蛋')
  assert.equal(live(frame(text))?.penWord,cue.word)
  for (const rejected of ['我没往碗里磕鸡蛋。','她往碗里倒了水。','请往碗里磕个鸡蛋。','有人说他往碗里磕鸡蛋。'])
    assert.notEqual(illustrationCue(point(rejected))?.id,'eggCrack')
})
