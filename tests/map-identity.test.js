import test from 'node:test'
import assert from 'node:assert/strict'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { chapterTabs } from '../src/fieldChapter.js'
import { fieldIndex, branchPoints } from '../src/fieldIndex.js'

function snapshot(text, before = [], direction) {
  const entries = [...before, text].map((phrase,i)=>({
    id:i===before.length?'visible':'before'+i, role:'claim', text:phrase,detail:phrase,
  }))
  const graph = { engineVersion:2, theme:'ink', sceneMode:'talk', narrated:true, activeId:'visible',
    branches:entries.map((item,i)=>({id:'b'+item.id,label:'片段 '+(i+1),
      groups:[{id:'g'+item.id,label:'',items:[item]}]})) }
  stagePerformances(graph,entries.map(e=>e.id), direction && new Map([['visible',direction]]))
  const world=layoutField(graph,{simpleMotion:true})
  return {graph,world, shot:world.byId.get('visible').performance,
    title:chapterTabs(world).get('bvisible'),node:world.byId.get('visible')}
}
test('changing or withdrawing an unrelated drawing never swaps the facing sides of an excerpt',()=>{
  const sides = new Set()
  for(const phrase of ['我写完了这封邮件','这是山间的一条河流','我研究了这个新的算法','我安装了一个新的插件']){
    const a=snapshot(phrase), b=snapshot(phrase,['书桌上摆着一台相机'])
    assert.ok(a.shot?.picture && a.shot.picture!=='verse',phrase)
    assert.equal(b.shot?.picture,a.shot.picture,phrase)
    assert.equal(b.shot.artSide,a.shot.artSide,phrase)
    assert.equal(a.shot.phrase,phrase)
    sides.add(a.shot.artSide)
  }
  assert.equal(sides.size,2)
})

test('an explicit, accepted left or right layout still wins',()=>{
  for(const side of ['left','right']){
    const a=snapshot('我写完了这封邮件',[],{word:'邮件',picture:'mail',layout:side})
    assert.equal(a.shot.artSide,side)
  }
})

test('only a solitary generated substring may yield to its complete public subject',()=>{
  const text='我在门口找到了钥匙链'
  const a=snapshot(text)
  assert.equal(a.node.penWord,'钥匙链')
  assert.equal(a.graph.branches[0].subjectTitle,'钥匙')
  assert.equal(a.title.head,'')
  assert.equal(a.node.label,text)
  for(const s of ['沿路见闻','门口']){
    a.graph.branches[0].subjectTitle=s
    assert.equal(chapterTabs(layoutField(a.graph,{simpleMotion:true})).get('bvisible').head,s)
  }
  for(const phrase of ['钥匙和钥匙链我都找到了','我捡到了钥匙链，后来又捡到了钥匙']){
    const b=snapshot(phrase)
    assert.equal(b.node.penWord,'钥匙链')
    assert.equal(b.title.head,'钥匙')
  }
})

test('fallback ink keeps the entire speaker wording with no second illustration',()=>{
  for(const phrase of ['我把照片放进了电脑','我在花园里看见一只蜜蜂']){
    const {node} = snapshot(phrase)
    assert.ok(node.penWord)
    assert.equal(node.label,phrase)
    assert.equal(node.performance,undefined)
  }
})

function rows(lead, next, patch={}, header='片段 1'){
  const nodes = []
  const add = (kind,owner,id,label,extra={})=>nodes.push({
    kind,owner,id,label,x:nodes.length*400,y:10,w:300,h:140,font:26,...extra,
  })
  add('core','a','a',header)
  add('note','a','p',lead)
  add('note','a','q',next,patch)
  add('core','b','b','片段 2')
  add('note','b','r','前台已经有人值班了')
  const world={engineVersion:2, nodes, byId:new Map(nodes.map(n=>[n.id,n])),
    extent:{x:0,y:0,w:6000,h:900}}
  const row=fieldIndex(world,{width:1024,height:650,top:0},{current:{id:'p'},previous:{id:'r'}}).rows[0]
  return { row, points:branchPoints(world,row) }
}
test('a bare spoken preamble is retained in details but not chosen over a complete local quote',()=>{
  const claim='南门已经恢复通行了'
  for(const lead of ['我想说的是','然后呢','接下来我要说的是','嗯，那个','也就是说，']){
    const {row,points}=rows(lead,claim)
    assert.equal(row.label,claim,lead)
    assert.deepEqual([row.mark,row.id,row.current,row.examples],['a','q',true,2])
    assert.deepEqual(points.map(p=>p.label),[lead,claim])
  }
})
test('quotation, uncertainty, scope, private rows and real chapter titles retain their own boundaries',()=>{
  const lead='我想说的是', claim='港口的码头已经修好了'
  for(const flags of ['private','withdrawn','redacted','masked','partial','speakerReview','captionCheck','needsReview']){
    const {row,points}=rows(lead,claim,{[flags]:true})
    assert.equal(row.label,lead)
    assert.deepEqual(points.map(x=>x.label),[lead])
  }
  for(const q of ['他说的是','如果接下来','我没说的是','不对','因为桥坏了','我想说的是安全','先走西门','还有两天']){
    assert.equal(rows(q,claim).row.label,q)
  }
  for(const q of ['如果明天开始','它已经修好了','他已经做完了','南门还没决定','也许明天就能收到了','根据消息','下了大雨，所以','“南门修好了”']){
    assert.equal(rows(lead,q).row.label,lead,q)
  }
  assert.equal(rows(lead,claim,{},'通行安排').row.label,'通行安排')
})
