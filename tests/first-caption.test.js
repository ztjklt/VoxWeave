import test from 'node:test'
import assert from 'node:assert/strict'
import { voiceOverlap, voicePosition } from '../src/fieldVoice.js'

function camera(width,height) {
  const scale = Math.min(width / 1120,(height - 100) / 470)
  const title = { opening:true, id:'root', label:'自由演讲', x:0, y:0, w:940, h:234 }
  return {width,height:height-100,captionHeight:100,view:{x:0,y:0},scale,
    world:{nodes:[title],wires:[],activeId:'root',narration:true,simpleMotion:true},settled:true}
}
test('开场让内容比标题更易读，字量、位置与画面保证不变，下一节点回到普通字号',()=>{
  for(const [w,h] of [[1280,720],[1440,900],[1920,1080],[2560,1440]]) {
    const cam=camera(w,h)
    const other=world=>voicePosition({...cam,world:{...cam.world,...world}})
    const active=voicePosition(cam)
    const previous=other({simpleMotion:false})
    assert.equal(active.columns,previous.columns)
    assert.equal(active.lines,2)
    assert.equal(active.x,w/2)
    assert.equal(active.side,'below')
    assert(active.font>previous.font)
    assert(!voiceOverlap(cam,active))
    assert.equal(other({nodes:[{...cam.world.nodes[0],opening:false}]}).font,previous.font)
    assert.equal(other({bridge:true}).font,previous.font)
    assert.equal(other({previewFocus:'root'}).font,previous.font)
    assert.equal(other({narration:false}).font,previous.font)
  }
})
test('小窗、工具栏、转场与长标题不得把开场讲话挤出屏幕或带到下一页',()=>{
  for(const [w,h] of [[390,520],[588,420],[720,450],[878,604],[1280,538],[1520,880]]){
    const cam=camera(w,h)
    const extra = {x:w*0.78,y:h*.78,w:w*.34,h:74}
    for (const state of [{},{covered:true},{settled:false},{mode:{fit:true}}]){
      const b=voicePosition({...cam,...state},[extra])
      if (!b) continue
      assert(b.x-b.w/2>=-1 && b.y-b.h/2>=-1 && b.x+b.w/2<=w+1 && b.y+b.h/2<=h+1)
      assert(Math.abs(extra.x-b.x)*2>=extra.w+b.w || Math.abs(extra.y-b.y)*2>=extra.h+b.h)
      if(Object.keys(state).length)assert(!b.opening)
      else assert(!voiceOverlap(cam,b))
    }
  }
})
