// Pure in-memory canvas, no window, capture or file output.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { createCanvas } from '@napi-rs/canvas'
import { partPose, projectedSubject, subjectView } from '../src/motion/partScore.js'
import { paintPerformance, W, H } from '../src/motion/painting.js'
import { printScene } from '../src/motion/print.js'
import { freezeObject, performanceText } from '../src/motion/performanceStill.js'

const base={kind:'print',id:'e',owner:'o',label:'手印样张',action:'introduce',flip:0,separated:true,
  items:['色块','纸张'].map(value=>({label:value,value,unit:''}))}
function freeze(view) {
  const canvas=createCanvas(W,H)
  const words=[]
  let output,pose
  canvas.className='motion-object'
  canvas.dataset={lookup:JSON.stringify(view)}
  canvas.ownerDocument={createElement(tag){assert.equal(tag,'img');return new EventTarget()}}
  canvas.replaceWith=target=>{output=target}
  freezeObject(canvas,{performance:base},W,H,(g,shot)=>{
    const draw=g.fillText.bind(g)
    g.fillText=(s,...args)=>{words.push(s);draw(s,...args)}
    const frame={landscape:true,still:true}
    pose=partPose(shot,frame)
    paintPerformance(g,shot,frame)
  })
  assert.match(output.src,/^data:image\/png;base64,/u)
  assert.deepStrictEqual([canvas.width,canvas.height],[W*2,H*2])
  return {pose,words,digest:createHash('sha256').update(output.src).digest('hex')}
}

test('翻面过程的公开目标、静帧和停稳后的物理背面一致，正反面有别',()=>{
  const original=structuredClone(base)
  const view=subjectView(base,{partSide:1,partSplit:false})
  const manual=projectedSubject(base,view)
  const transition={...manual,manual:false,action:'inspect',priorFlip:0,priorSeparated:true,
    changed:[],relabelled:[],priorCount:base.items.length}
  const moving=partPose(transition,{age:0.83})
  assert.ok(moving.flip>0 && moving.flip<1)
  assert.equal(moving.split,0)
  const first=freeze(view)
  const settled=partPose(transition,{age:3})
  const second=freeze(view)
  for(const p of [first.pose,settled,second.pose]) {
    assert.deepStrictEqual([p.flip,p.split,p.open],[1,0,1])
    assert.ok(p.rows.every(r=>r.progress===1))
    const stack=printScene({flip:p.flip,split:p.split,layers:p.rows.map(r=>r.item.value)})
    assert.ok(stack.pieces.length && stack.pieces.every(s=>s.face==='back'))
  }
  const front=freeze(subjectView(manual,{partSide:0,partSplit:false}))
  assert.equal(first.digest,second.digest)
  assert.notEqual(front.digest,first.digest)
  assert.deepStrictEqual(base,original)
  console.log(JSON.stringify({synthetic:true,front:front.digest,back:first.digest,settled:second.digest}))
})

test('三种视图的原生文字与降级标题共用同一状态，真实图层均保留',()=>{
  for(const [partSide,partSplit,face] of [[1,false,'背面'],[0,false,'正面'],[0,true,'分层']]){
    const view=subjectView(base,{partSide,partSplit})
    const shot=projectedSubject(base,view)
    const {words}=freeze(view)
    const info=performanceText(shot)
    const status='示意 · '+face
    assert.ok(words.includes(status))
    assert.ok(info.heading.endsWith(status))
    for(const {value} of base.items) assert.ok(words.includes(value)&&info.rows.some(r=>r.value===value))
  }
})
