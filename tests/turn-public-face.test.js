// Synthetic public facts only. No UI, device, storage, or recorded input.
import test from 'node:test'
import assert from 'node:assert/strict'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { partPose, projectedSubject, subjectView } from '../src/motion/partScore.js'
import { freezeObject, performanceText } from '../src/motion/performanceStill.js'
import { decodeForExport } from '../src/artFallback.js'

function published(text, simpleMotion = false) {
  const graph = { engineVersion:2, narrated:true, theme:'ink', sceneMode:'auto', activeId:'line',
    branches:[{id:'topic',label:'片段 1',groups:[{id:'g',label:'',items:[{id:'line',role:'claim',text}]}]}] }
  stagePerformances(graph)
  const world = layoutField(graph,{simpleMotion})
  const node = world.byId.get(world.activeId)
  assert.equal(node.performance?.kind,'print')
  return node
}

function detached(lookup, reason) {
  let current
  const doc = {
    createElement(tag) {
      return Object.assign(new EventTarget(),{
        tag,ownerDocument:doc,dataset:{},children:[],textContent:'',
        appendChild(child) { this.children.push(child) },
        getAttribute(key) { return this[key] },
        replaceWith(next) { assert.equal(this,current); current=next },
        remove() { current=null },
      })
    },
  }
  const canvas = current = doc.createElement('canvas')
  canvas.className = 'motion-object'
  if (lookup !== undefined) canvas.dataset.lookup = typeof lookup === 'string' ? lookup : JSON.stringify(lookup)
  let hits=0, paints=0, lost=false
  canvas.getContext=()=>{
    hits++
    if (reason === 'context') return null
    if (reason === 'throw') throw Error('lost surface')
    return {scale(){},isContextLost:()=>lost}
  }
  canvas.toDataURL=()=>reason === 'encode' ? 'data:,' : 'data:image/png;base64,AA=='
  return {
    canvas, output:()=>current,
    draw() { paints++; if(reason === 'during') lost=true },
    verify() {
      assert.equal(hits,1)
      assert.equal(paints,reason === 'context' || reason === 'throw' ? 0 : 1)
    },
  }
}
const content = el => el.textContent + el.children.map(content).join('')
function runFallback(node, lookup, reason='context') {
  const s=detached(lookup,reason)
  freezeObject(s.canvas,node,800,424,s.draw)
  s.verify()
  return s.output()
}

test('旧合成转面条件，真实投影的两项和朝向须同时存在',()=>{
  // Same public synthetic input as drybench/samples/cases.cjs, test only.
  const node=published('这张版画分为底纹和边框两层。')
  const original=structuredClone(node)
  const lookup=subjectView(node.performance,{partSide:1,partSplit:false})
  const manual=projectedSubject(node.performance,lookup)
  const el=runFallback(node,lookup)
  const text=content(el)
  const checks=['背面','底纹','边框'].map(w=>text.includes(w))
  console.log(JSON.stringify({synthetic:true,length:text.length,flip:manual.flip,
    split:manual.separated,side:checks[0],row1:checks[1],row2:checks[2]}))
  assert.equal(el.className,'motion-fallback')
  assert.deepStrictEqual(node,original)
  assert.deepStrictEqual(checks,[true,true,true])
  assert.ok(!text.includes('正面'))
})

test('新印品手动翻背、翻正、分层和跟随，文字只对应当前公开目标',()=>{
  for (const simple of [false,true]) {
    const node=published('这张邀请函分为线稿和烫金两层。',simple)
    const base=node.performance
    assert.ok(base.separated)
    const labels=base.items.map(i=>i.value)
    assert.deepStrictEqual(labels,['线稿','烫金'])
    const states=[
      [subjectView(base,{partSide:1,partSplit:true}),1,0,'背面'],
      [subjectView(base,{partSide:0,partSplit:false}),0,0,'正面'],
      [subjectView(base,{partSide:0,partSplit:true}),0,1,'分层'],
      [undefined,0,1,'分层'],
    ]
    for (const [view,flip,split,face] of states) {
      const actor=projectedSubject(base,view)
      const pose=partPose(actor,{still:true})
      assert.deepStrictEqual([pose.flip,pose.split],[flip,split])
      const info=performanceText(actor,node.label)
      assert.ok(info.heading.endsWith('示意 · '+face))
      assert.ok(info.heading.includes(base.label))
      assert.deepStrictEqual(info.rows.map(r=>r.value),labels)
      const fallback=runFallback(node,view)
      assert.equal(fallback.children[0].textContent,info.heading)
      for (const word of labels) assert.ok(content(fallback).includes(word))
    }
  }
})

test('画布、绘制中丢失、编码和解码失败保留同一页真值。不得显示来源、旧页或预览',async()=>{
  const base={id:'e2',owner:'p',kind:'print',label:'样张',action:'inspect',flip:0,separated:true,
    source:'旧来源',priorMain:'旧数值',preview:'草稿',priorFlip:0,
    items:['底版','线稿','前景','纹理','剪影'].map(value=>({label:value,value}))}
  const node={label:'不应改用标题',performance:base}
  const view=subjectView(base,{partSide:1,partIndex:4,partSplit:false,source:'伪来源',label:'伪标题'})
  const snapshot=structuredClone(node)
  for(const reason of ['context','throw','during','encode','decode']) {
    const surface=detached(view,reason)
    freezeObject(surface.canvas,node,800,424,surface.draw)
    surface.verify()
    if(reason==='decode'){
      const image=surface.output()
      assert.equal(image.tag,'img')
      image.decode=async()=>{throw Error('synthetic failure')}
      await decodeForExport(image)
      image.dispatchEvent(new Event('error'))
    }
    const el=surface.output()
    assert.equal(el.className,'motion-fallback')
    const text=content(el)
    for(const w of ['样张','背面','前景','纹理','剪影']) assert.ok(text.includes(w),reason+' '+w)
    assert.doesNotMatch(text,/旧来源|旧数值|草稿|伪|标题|底版|线稿|正面|分层/u)
    assert.deepStrictEqual(el.children.filter(row=>row.dataset.selected).map(row=>row.children[0].textContent),['5　剪影'])
    assert.deepStrictEqual(node,snapshot)
  }
})

test('旧查看指令、错归属和非法方向不能覆盖真实正面，当前内容已撤回则无替代',()=>{
  const node=published('这是新印的明信片。')
  const base=node.performance
  assert.equal(base.flip,0)
  const view=subjectView(base,{partSide:1})
  for (const lookup of ['{',{...view,focusId:'other'},{...view,partEvent:'past'},{...view,partSide:'1'},
    {...view,partSide:0.7},{...view,partSide:2}]) {
    const el=runFallback(node,lookup)
    assert.match(el.children[0].textContent,/示意 · 正面$/u)
    assert.ok(!content(el).includes('背面'))
  }
  const removed=detached(view,'context')
  freezeObject(removed.canvas,undefined,800,424,()=>assert.fail())
  assert.equal(removed.output(),null)
})

test('无图层时保留原公开句。非印品或只借用印品类别的插图不添加朝向',()=>{
  const base={id:'one',owner:'one',kind:'print',label:'小卡',items:[],phrase:'这是第三次试制',flip:1}
  const printed=performanceText(base)
  assert.equal(printed.phrase,base.phrase)
  assert.match(printed.heading,/示意 · 背面$/u)
  for(const patch of [{kind:'receipt'},{kind:'idea'},{kind:'spread'},{picture:'book'}]) {
    const info=performanceText({...base,...patch})
    assert.doesNotMatch(info.heading,/示意|正面|背面|分层/u)
  }
})
