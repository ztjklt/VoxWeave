import assert from 'node:assert/strict'
import test from 'node:test'
import { insideFrame, readingPanMargin } from '../src/fieldCamera.js'
import { interpolateCamera } from '../src/continuousCanvas.js'
import { layoutField } from '../src/fieldLayout.js'
import { stagePerformances } from '../src/motion/score.js'
import { chapterTabs } from '../src/fieldChapter.js'
import { pairBreak } from '../src/spokenPair.js'

const note=(x,y=0)=>({kind:'note',w:632,h:280,x,y})
const view=(x,y=0,k=1)=>({x,y,k})

test('a number tab alone is not the midpoint of a spoken handoff',()=>{
  const first=note(0), second=note(2500)
  const from=view(0), to=view(2500)
  assert.equal(readingPanMargin(first,second,from,to,1920,1080),Infinity)
  assert.equal(readingPanMargin(first,note(800),from,view(800),1920,1080),0)
  assert.equal(readingPanMargin(first,first,from,to,1920,1080),0)
  assert.equal(readingPanMargin(null,second,from,to,1920,1080),0)
  assert.equal(readingPanMargin(first,{...second,kind:'core'},from,to,1920,1080),0)
  assert.equal(readingPanMargin(first,second,from,view(0),1920,1080),0)
})

test('a pan that can keep a complete statement never crosses a textless gap',()=>{
  const counts=[0,0,0]
  for (const [w,h] of [[1920,1080],[912,643],[1440,782],[830,1240]]) {
    for(const x of [180,560,810,1120,1370,1600,2550]) for (const y of [0,250,500,-710]) {
      const a=note(0),b=note(x,y), from=view(-40,-60,1.16),to=view(x-53,y+10,.9)
      assert(insideFrame(a,from,w,h,1) && insideFrame(b,to,w,h,1))
      const pad=readingPanMargin(a,b,from,to,w,h)
      if(pad===Infinity){counts[2]++;continue}
      assert(pad>=0 && pad<=.18)
      counts[Number(pad>0)]++
      for(let i=0;i<=357;i++){
        const t=i/357, v=interpolateCamera(from,to,t,false)
        v.k*=1-pad*Math.sin(Math.PI*t)
        assert(insideFrame(a,v,w,h,1)||insideFrame(b,v,w,h,1))
      }
    }
  }
  assert(counts.every(n=>n>0))
})

test('a generated tab yields only when it repeats the public pen word',()=>{
  const text='会上商量好了分工，我来写会议纪要'
  const point={id:'n', role:'claim', text,detail:text}
  const graph={ engineVersion:2,theme:'ink',sceneMode:'talk',narrated:true,activeId:'n',
    branches:[{id:'t', label:'片段 2',groups:[{id:'g',label:'',items:[point]}]}] }
  stagePerformances(graph)
  const before=structuredClone(graph)
  assert.equal(graph.branches[0].subjectTitle,'会议纪要')
  const world=layoutField(graph,{simpleMotion:true})
  assert.equal(world.byId.get('n').penKey,'meetingMinutes')
  assert.equal(world.byId.get('n').label,text)
  assert.equal(chapterTabs(world).get('t').head,'')
  assert.equal(chapterTabs(world).get('t').number,'02')
  assert.deepEqual(graph,before)
  graph.branches[0].subjectTitle='协作'
  assert.equal(chapterTabs(layoutField(graph,{simpleMotion:true})).get('t').head,'协作')
})

test('the breath break never divides a mixed name, number or an overlong lead',()=>{
  const parts=['路面','结冰，','所以','我们','改乘','地铁']
  assert.equal(pairBreak(parts,5,8),2)
  assert.equal(pairBreak(parts,1,8),undefined)
  assert.equal(pairBreak(parts,5,5),undefined)
  for(const lead of ['A-9开关，','第3项，','这是一个比一整行还要长的句子，','购买价格是12,000，'])
    assert.equal(pairBreak([lead,...parts.slice(2)],3,8),undefined)
})
