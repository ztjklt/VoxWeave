import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldIndex } from '../src/fieldIndex.js'

function directory(change = {}, orientation = {}) {
  const pos = { x:0, y:0, w:240, h:110, font:30 }
  const nodes = [
    {kind:'core', id:'c1', owner:'c1', label:'工坊'},
    {kind:'group', id:'s5', owner:'c1', inside:'s5', label:'片段 5'},
    {kind:'note', id:'r1', owner:'c1', inside:'s5', label:'取出陶土'},
    {kind:'group', id:'s8', owner:'c1', inside:'s8', label:'片段 8'},
    {kind:'note', id:'r2', owner:'c1', inside:'s8', label:'先加一点水'},
    {kind:'core', id:'c2', owner:'c2', label:'釉色', sequenceLabel:'片段 12'},
    {kind:'note', id:'r3', owner:'c2', label:'釉下彩用天然矿物颜料'},
    {kind:'core', id:'c3', owner:'c3', label:'片段 20'},
    {kind:'note', id:'r4', owner:'c3', inside:'c3', label:'窑火慢慢熄灭'},
    ...change.more || [],
  ].map(n=>({...pos,...n,...change[n.id]}))
  const world={nodes,byId:new Map(nodes.map(n=>[n.id,n])), narration:true, simpleMotion:true,
    engineVersion:2,extent:{w:4800,h:3300,x:0,y:0},...change.world}
  const nav={current:{id:'r2'},previous:{id:'r1'},...orientation}
  return fieldIndex(world,{top:0,width:1280,height:760},nav)?.rows || []
}

test('同一话题收纳两段发言，回看注明每个定位点原有的段号',()=>{
  const rows=directory()
  assert.deepEqual(rows.map(r=>r.number),[1,2,3])
  assert.equal(rows[0].label,'工坊')
  assert.equal(rows[0].currentExcerpt,'08')
  assert.equal(rows[0].previousExcerpt,'05')
  assert.ok(rows.slice(1).every(r=>!r.currentExcerpt&&!r.previousExcerpt))
})

test('有标题或只有号的分支按当前位置取段号，顺序不影响来源',()=>{
  const rows=directory({},{current:{id:'r4'},previous:{id:'r3'}})
  assert.equal(rows[2].currentExcerpt,'20')
  assert.equal(rows[1].previousExcerpt,'12')
  assert.equal(directory({}, {current:{id:'s8'}})[0].currentExcerpt,'08')
  assert.equal(directory({}, {current:{id:'c2'}})[1].currentExcerpt,'12')
  assert.equal(directory({s8:{label:'片段 124'}})[0].currentExcerpt,'124')
})

test('不同坐标不互相猜测，保留原有目录编号和标题',()=>{
  for(const change of [
    {world:{narration:false}}, {world:{bridge:{}}}, {world:{simpleMotion:false}},
    {s8:{label:'片段 0'}}, {s8:{label:'第 8 章'}}, {s8:{label:'片段 3 号'}},
    {s8:{label:'主题'},c1:{sequenceLabel:'片段 10'}}, {s8:{label:'片段 99999'}},
    {r2:{inside:'c1'}},{r2:{inside:'s5', owner:'c3'}},{r2:{inside:'bad'}},
    {s8:{owner:'c2'}},{s8:{kind:'note'}}, {s8:{inside:'s5'}},
    {more:[{kind:'group',id:'s8',inside:'s8',owner:'c1',label:'片段 9'}]},
    {more:[{kind:'core',id:'c1',owner:'c1',label:'片段 9'}]},
  ]) assert.ok(directory(change).every(r=>!r.currentExcerpt),JSON.stringify(change))
})

test('撤回、待核、隐私、过期指针均不恢复编号',()=>{
  for (const flag of ['withdrawn','private','provisional','speakerReview','draft','masked','hidden','review','noRecord','revoked','checking','captionCheck','needsReview','suppressed'])
    for(const id of ['r1','s5','c1'])
      assert.ok(directory({[id]:{[flag]:true}}).every(r=>!r.previousExcerpt),id+flag)
  assert.ok(directory({}, {previous:{id:'missing'}}).every(r=>!r.previousExcerpt))
})

test('不重复已有的序号，重复引用或失效记录不参与定位',()=>{
  const [row]=directory({s5:{label:'片段 1'}})
  assert.equal(row.previousExcerpt,undefined)
  assert.equal(row.currentExcerpt,'08')
  const [same]=directory({s8:{label:'片段 1'}})
  assert.equal(same.currentExcerpt,undefined)
  assert.equal(same.previousExcerpt,'05')
})
