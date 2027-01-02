import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutField } from '../src/fieldLayout.js'
import { fieldIllustrations } from '../src/fieldIllustrations.js'
import { plates } from '../src/inkArt.js'

const text = '海边花园'
const detail = '请放我拍的海边花园实景照片。'
const spread = {
  id:'p',owner:'p',kind:'spread',action:'introduce',picture:'garden',
  phrase:text,source:text,label:'花园',word:'花园',items:[],
}
function layout(extra, simpleMotion, scenes=true) {
  const p = {id:'p',text,detail,role:'claim',...extra}
  const graph = {engineVersion:2,theme:'ink',sceneMode:'talk',narrated:true,activeId:'p',links:[],
    branches:[{id:'b',label:'片段 1',groups:[{id:'g',label:'',items:[p]}]}]}
  const original = structuredClone(graph)
  const world = layoutField(graph,{simpleMotion,scenes})
  const row = world.byId.get('p')
  assert.deepEqual(graph,original)
  assert.ok(row && row.label === p.text)
  return row
}
test('旧快照直接排版不沿用实拍请求前的图库场景、等待底图或失败贴图',()=>{
  for (const simple of [false,true]) for (const scenes of [false,true])
    for (const prior of [
      {performance:spread},
      {performance:{...spread,picture:'verse',variant:'pond',word:''}},
      {autoPhoto:true,image:plates.lake},
      {image:plates.lake,pendingPrint:true,artSlot:{kind:'photo',state:'pending'}},
      {image:plates.lake,artSlot:{kind:'photo',state:'fallback',credit:'本机贴图'}},
    ]) {
      const row = layout(prior,simple,scenes)
      assert.equal(row.image,undefined)
      assert.equal(row.penKey,undefined)
      assert.equal(fieldIllustrations([row]).size,0)
      if (row.performance) {
        assert.equal(row.performance.picture,'verse')
        assert.equal(row.performance.variant,'quote')
      }
      if (prior.artSlot) {
        assert.equal(row.artSlot.kind,'photo')
        assert.equal(row.artSlot.state,prior.pendingPrint?'pending':'empty')
        assert.equal(row.artSlot.credit,undefined)
      }
    }
})

test('手选同图、原页、署名、审批结果、手工场景和新授权的绘画不被替换',()=>{
  for (const simple of [false,true]) for (const extra of [
    {image:plates.lake}, {image:plates.lake,autoPhoto:false},
    {image:plates.lake,autoPhoto:true,manualPhoto:true},
    {image:plates.lake,autoPhoto:true,credit:'作者'},
    {image:plates.lake,autoPhoto:true,poster:true},
    {image:'data:image/png;base64,QUE=',poster:true},
    {image:'data:image/png;base64,cGVu'}, // ordinary manual pen PNG on the map
    {image:plates.lake,artSlot:{kind:'photo',state:'ready',credit:'授权图库'}},
    {image:plates.lake,pendingPrint:true,artSlot:{kind:'photo',state:'pending',approved:true}},
    {image:plates.lake,artSlot:{kind:'photo',state:'fallback',credit:'作者'}},
  ]) assert.equal(layout(extra,simple).image,extra.image)
  assert.equal(layout({performance:{...spread,manual:true}},false).performance.picture,'garden')
  assert.equal(layout({performance:spread,detail:'请画一幅海边花园示意图。'},false).performance.picture,'garden')
  assert.equal(layout({image:plates.lake,poster:true,private:true},false).image,undefined)
})
