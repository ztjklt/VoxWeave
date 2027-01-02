import test from 'node:test'
import assert from 'node:assert/strict'
import { clearReadingExit, voiceOverlap, voicePosition } from '../src/fieldVoice.js'

function transition(width,height,lane) {
  const reading = { bounds:{x:width*.27,y:height*.36,w:width*.36,h:height*.34} }
  const world = { activeId:'b', nodes:[{id:'b',x:width*.26,y:0,w:width*.14,h:height*.16}], wires:[] }
  const view = {x:0,y:0}
  const after = {world,view,width,height,scale:1,captionHeight:lane,settled:true}
  const before = {...after,scene:{reading}}
  const prior = voicePosition(before)
  const rect = {x:prior.x-width/2,y:prior.y-height/2,w:42,h:24}
  return {before,after,prior,rect}
}

test('阅读页离场，旧位置留白时同一句可停留，下一句仍可贴近新内容',()=>{
  for (const size of [[1024,660,96],[1280,626,94],[1920,944,136]]) {
    const {prior,after}=transition(...size)
    const copy=structuredClone(prior)
    assert.equal(prior.side,'below')
    const next=voicePosition(after)
    assert.notEqual(prior.x,next.x)
    assert.equal(voiceOverlap(after,prior),false)
    assert.equal(clearReadingExit(after,prior),true)
    assert.deepEqual(voicePosition(after),next)
    assert.deepEqual(prior,copy)
  }
})

test('落点被正文、线段、关系词和操作栏占用时不保留原字幕位置',()=>{
  const {prior,after,rect}=transition(1280,626,94)
  for (const changes of [
    {nodes:[rect]},
    {wires:[{caption:rect}]},
    {wires:[{points:[{x:rect.x,y:rect.y-120},{x:rect.x,y:rect.y+120}]}]},
    {wires:[{points:[{x:rect.x-400,y:rect.y},{x:rect.x+400,y:rect.y}]}]},
    {nodes:[{...rect,x:rect.x+(prior.w+rect.w)/2+2}]},
  ]) {
    const busy = {...after,world:{...after.world,...changes}}
    assert.equal(clearReadingExit(busy,prior),false)
    assert.ok(!voiceOverlap(busy,voicePosition(busy)))
  }
  assert.equal(clearReadingExit(after,prior,[prior]),false)
  assert.equal(clearReadingExit(after,prior,[{x:70,y:20,w:120,h:40}]),true)
})

test('移动、手动视图、预览、窗口裁切和特殊字幕栏继续使用原有避让',()=>{
  const {prior,after,before}=transition(1280,626,94)
  for (const change of [
    {settled:false},{covered:true},{mode:{fit:true}},{mode:{focusId:'b'}},{scene:before.scene},
    {world:{...after.world,previewFocus:'b'}},{captionHeight:0},{width:300},{height:165},
  ]) assert.equal(clearReadingExit({...after,...change},prior),false)
  for (const property of ['slot','opening','outlet','docked'])
    assert.equal(clearReadingExit(after,{...prior,[property]:true}),false)
  assert.equal(clearReadingExit(after,undefined),false)
})
