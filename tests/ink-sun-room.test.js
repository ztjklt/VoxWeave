import test from 'node:test'
import assert from 'node:assert/strict'
import { createLandscape, sunMargins } from '../src/ridges.js'
import { stages } from '../src/stageMotion.js'
import { freezeLandscape } from '../src/inkStageStill.js'

function paper() {
  const circles=[],stack=[]
  let x=0,y=0,glow=false
  const wash=()=>({addColorStop(){}})
  const ctx={
    save(){stack.push([x,y])},restore(){[x,y]=stack.pop()},translate(u,v){x+=u;y+=v},
    beginPath(){},fill(){},fillRect(){},clearRect(){},clip(){},lineTo(){},stroke(){},scale(){},setTransform(){},
    // The sun is the only disk painted after a radial glow. Small
    // speckles in the other ridges are also arcs and must remain.
    createRadialGradient(){glow=true;return wash()},createLinearGradient:wash,
    arc(u,v,r){if (glow) circles.push({x:x+u,y:y+v,r});glow=false},
  }
  return {circles,ctx}
}
test('合成器预留的太阳区域覆盖窄屏、宽屏和指针影响下的完整圆面',()=>{
  for (const [width,height] of [[320,540],[720,1280],[1280,720],[1840,604]]) {
    const strip=Math.round(height*.42)
    for (const stage of [stages.overview,stages.branch,stages.focus]) {
      const [t,r,b,l]=sunMargins(width,height,strip,stage.rise)
      const {circles,ctx}=paper()
      const draw=createLandscape(ctx,width,strip,1,stage)
      for (const side of [-1,1]) draw(side*5,{x:-side,y:.5*side,strength:1})
      assert.equal(circles.length,2)
      for (const ball of circles) {
        const y=height-strip+ball.y
        assert.ok(ball.x-ball.r>=-l && ball.x+ball.r<=width+r)
        assert.ok(y-ball.r>=-t && y+ball.r<=height+b)
      }
      assert.ok(width+r+l<=50 && height+b+t<=50)
    }
  }
})

test('导出的静帧保留现场避让，不修改下一场的风景参数',()=>{
  const before=structuredClone(stages)
  const {circles,ctx}=paper()
  const doc={createElement(tag){
    if (tag==='canvas') return {getContext:()=>ctx,toDataURL:()=>'data:image/png;base64,AA=='}
    return {dataset:{},addEventListener(){}}
  }}
  const source={dataset:{setting:'branch'},width:1280,height:300,ownerDocument:doc,clientWidth:1280,clientHeight:300}
  let frames=0
  const clone={replaceWith(){frames++}}
  for (const rest of [false,true,false]) {
    if (rest) source.dataset.sunRest=''
    else delete source.dataset.sunRest
    circles.length=0
    freezeLandscape(source,clone)
    assert.equal(circles.length,rest?0:1)
  }
  assert.equal(frames,3)
  assert.deepEqual(stages,before)
})
