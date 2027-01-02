import test from 'node:test'
import assert from 'node:assert/strict'
import { stagePerformances } from '../src/motion/score.js'
import { drawReceipt } from '../src/motion/receipt.js'
import { layoutField } from '../src/fieldLayout.js'
import { chapterTabs } from '../src/fieldChapter.js'
import { illustrationCue, playfulInk, spreadDrawing } from '../src/pen/library.js'
const point = (text,i) => ({id:'p'+i,text,role:'claim'})
function scene(lines,fields={},flags) {
  const items = lines.map((text,i)=>({...point(text,i),...flags?.[i]}))
  const order = items.map(p=>p.id)
  const g = {
    activeId:order.at(-1), theme:'ink', narrated:true, engineVersion:2,
    branches: items.map((n,i)=>({
      id:'b'+i, label:'片段 '+(i+1), groups:[{id:'g'+i,label:'',items:[n]}],
    })), sceneMode:'talk', links:[], ...fields,
  }
  stagePerformances(g,order)
  const shown=layoutField(g,{simpleMotion:true})
  return {g,shown,items:order.map(id=>shown.byId.get(id))}
}
const selected = node => node.penKey || spreadDrawing(node.performance)?.[0] ||
  illustrationCue({...node, panel:true, kind:'note', w:632})?.id
const selectedJoke = node => playfulInk(selected(node))

test('同一句话出现在事故后、轻松话题和新的话题中，优先服从本场设置',()=>{
  const quip='我把自己忙成八爪鱼了。'
  const grave='上周我们报告了火灾隐患。'
  const change='咱们换个话题。'
  assert.ok(selectedJoke(scene([quip]).items[0]))
  for (const opt of [{reactions:false},{speakerReactions:false},{reactions:false,speakerReactions:true}]) {
    const {items}=scene([quip],opt)
    assert.ok(!selectedJoke(items[0]))
  }
  const g=scene([grave,quip,change,quip])
  assert.ok(!selectedJoke(g.items[1]))
  assert.ok(selectedJoke(g.items[3]))
  assert.ok(selectedJoke(scene([quip,grave]).items[0]))
  assert.ok(selectedJoke(scene([grave,quip],{},[{private:true}]).items[1]))
})

test('引用证物时保留文字，不把原片的后续口述误画成插画',()=>{
  const lines=['接下来是一组现场照片。','石阶上停着一辆自行车。']
  const {g,items}=scene(lines)
  assert.equal(items[1].label,lines[1])
  assert.equal(selected(items[1]),undefined)
  assert.equal(g.branches[1].groups[0].items[0].paperProof,true)
  g.branches.shift()
  stagePerformances(g,['p1'])
  assert.equal(g.branches[0].groups[0].items[0].paperProof,undefined)
  assert.ok(selected(layoutField(g,{simpleMotion:true}).byId.get('p1')))
})
test('可选图不能越过原文、占位或隐藏条件，口语修辞与真物有不同的画',()=>{
  const cue=(text,flags)=>illustrationCue({...point(text,1),kind:'note',w:632,label:text,panel:true,...flags})?.id
  assert.equal(cue('这次我弹的是吉他。'),'guitar')
  assert.equal(cue('嘿嘿，我要弹空气吉他啦。'),'airGuitar')
  assert.equal(cue('我在核查员工上班摸鱼的投诉。'),undefined)
  for(const key of ['revoked','private','hidden','withdrawn','draft','partial','masked','speakerReview']) {
    assert.equal(cue('一把吉他。',{[key]:true}),undefined)
  }
  assert.equal(cue('鲸鱼的化石。'),undefined)
  assert.equal(cue('这部手机拍摄于现场。',{detail:'用来定责的原始照片，展示这部手机拍摄于现场。'}),undefined)
  assert.equal(cue('一把吉他。',{artSlot:{state:'pending'}}),undefined)
})
test('纸章记号在转为整理后的组和镜头回看中保持编号，绝不替换作者标题',()=>{
  const {shown}=scene(['今天乘火车。'])
  const node=shown.byId.get('b0')
  assert.equal(chapterTabs(shown).get('b0').number,'01')
  const page={...shown,previewFocus:'p0',nodes:shown.nodes.map(n=>({...n,compact:false}))}
  page.byId=new Map(page.nodes.map(n=>[n.id,n]))
  assert.equal(chapterTabs(page).get('b0').number,'01')
  page.byId.set(node.id,{...node,label:'古镇的火车站'})
  assert.equal(chapterTabs(page).get('b0'),undefined)
  assert.equal(chapterTabs({...shown,bridge:true}).size,0)
})

test('同一金额与单位每帧一起出现，不会产生逐位显出的另一笔金额',()=>{
  let seen=false
  for(let k=1;k<=20;k++){
    const alpha=[],state=[]
    const g=new Proxy({globalAlpha:1,save(){state.push(this.globalAlpha)},restore(){this.globalAlpha=state.pop()},
      measureText:()=>({width:31,actualBoundingBoxAscent:62}),fillText(t){if (/^[\d.元]$/.test(t))alpha.push([t,this.globalAlpha])},
      createLinearGradient:()=>({addColorStop(){}})},{get:(o,n)=>o[n]??(()=>{})})
    drawReceipt(g,{main:'302.80',unit:'元',open:k/20,mainIn:k/20,face:{note:'材料费'},lightweight:true})
    if(alpha.length){
      assert.equal(alpha.map(x=>x[0]).join(''),'302.80元')
      assert.equal(new Set(alpha.map(x=>x[1])).size,1)
      seen=true
    }
    assert.equal(state.length,0)
  }
  assert.ok(seen)
})
