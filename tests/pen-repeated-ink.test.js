import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { illustrationCue, spreadDrawing } from '../src/pen/library.js'
import { fieldIllustrations, plainHeadings } from '../src/fieldIllustrations.js'
import { sketchablePlate } from '../src/motion/plateInk.js'

function sequence(raw,{mode='auto',split=true,serial=1}={}) {
  const items = raw.map((row,i)=>({id:'p'+i,role:'claim',...(typeof row==='string'?{text:row}:row)}))
  const branch = (n,points) => ({id:'b'+n,label:'片段 '+n,groups:[{id:'g'+n,label:'',items:points}]})
  const graph = {id:'g',theme:'ink',sceneMode:mode,engineVersion:2,narrated:true,
    reactions:true,title:'',activeId:items.at(-1).id,links:[],
    branches:split ? items.map((p,i)=>branch(i===0?1:i+serial,[p])) : [branch(1,items)]}
  stagePerformances(graph,items.map(row=>row.id))
  const before = structuredClone(graph)
  const world = layoutField(graph,{simpleMotion:true,scenes:true})
  assert.deepEqual(graph,before)
  const art = fieldIllustrations(world.nodes,plainHeadings(world))
  return items.map(({id,text})=>{
    const node=world.byId.get(id)
    const shot=node?.performance
    const plate=sketchablePlate(shot) && spreadDrawing(shot)
    const label=node?.label
    if (node?.penKey) assert.equal(illustrationCue(node)?.id,node.penKey,text)
    const draw=node?.image ? 'image' : node?.artSlot ? 'slot' : node?.penKey ||
      plate?.[0] || art.get(id)?.kind || art.get(id)?.landscape
    return {label,draw,blank:node?.paperBlank,box:[node?.x,node?.y,node?.w,node?.h]}
  })
}

test('连续片段只压下同一句的重复回退画，保留每个句子且不移动卡片',()=>{
  for (const [text,key] of [
    ['我拿起了相机。','camera'], ['我买了一辆自行车。','bike'], ['我把吉他递给老师。','guitar'],
    ['我刚才按下了抢答器。','quizBell'], ['我接过老师的麦克风。','microphone'],
    ['我的书架有三层。','bookShelf'], ['同学们分发讲义。','handoutRipple'],
  ]) for (const mode of ['auto','talk']) {
    const raw=[text,text,text]
    const rows=sequence(raw,{mode})
    assert.deepEqual(rows.map(n=>n.label),raw)
    assert.deepEqual(rows.map(n=>n.draw),[key,undefined,undefined],text)
    // Different speakers keep all repeated drawings, with identical geometry.
    const distinct=sequence(raw.map((t,i)=>({text:t,speaker:'甲'+i})),{mode})
    assert.deepEqual(distinct.map(n=>n.draw),[key,key,key],text)
    assert.deepEqual(rows.map(n=>n.box),distinct.map(n=>n.box),text)
    assert.equal(rows[1].blank,true)
    assert.equal(rows[2].blank,true)
  }
})

test('同组内正式画与备用手绘共享重复判定，不能改画另一种静态缩图',()=>{
  for (const text of ['我拿起了相机。','我接过老师的麦克风。','图书馆里有书架。'])
    for (const mode of ['auto','talk']) {
      const [a,b] = sequence([text,text],{split:false,mode})
      assert.ok(a.draw,text)
      assert.equal(b.draw,undefined,text)
      assert.equal(b.label,text)
    }
})

test('换说话人、换动作、明确回看、新片段序号和不同原文不会互相压掉',()=>{
  const line='我拿起了相机。'
  const draw=(raw,opts)=>sequence(raw,opts).map(n=>n.draw)
  for (const [a,b] of [
    [{speaker:'甲'},{speaker:'乙'}],[{speakerId:'s1'},{speakerId:'s2'}],[{who:1},{who:2}],
    [{detail:'今天'+line},{detail:'昨天'+line}],
  ]) assert.deepEqual(draw([{text:line,...a},{text:line,...b}]),['camera','camera'])
  assert.deepEqual(draw([line,line],{serial:3}),['camera','camera'])
  assert.deepEqual(draw(['再看这台相机。','再看这台相机。']),['camera','camera'])
  assert.deepEqual(draw([line,'他拿起了相机。']),['camera','camera'])
  assert.deepEqual(draw([line,'我又拿起了相机。']),['camera','camera'])
  assert.deepEqual(draw([line,'换个话题。',line]).filter(Boolean),['camera','camera'])
})

test('撤回、原图、未许可和预留位置不能占用下一张公开手绘',()=>{
  const text='我拿起了相机。'
  for(const fields of [{private:true},{withdrawn:true},{allowArt:false},{artSlot:{state:'pending'}},
    {image:{id:'photo'}},{partial:true}]) {
    const [first,second]=sequence([{text,...fields},text])
    assert.equal(first.draw,fields.image?'image':fields.artSlot?'slot':undefined)
    assert.equal(second.draw,'camera')
  }
  assert.equal(sequence([text,{text,image:{id:'photo'}}])[1].draw,'image')
  assert.equal(sequence([text,{text,artSlot:{state:'pending'}}])[1].draw,'slot')
})
