import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { stabilizeField, layoutField } from '../src/fieldLayout.js'
import { motionFocus } from '../src/motionScore.js'

function read(final) {
  const g=streamProjector('whisper-speakers').advance({time:3100,at:0,to:3,final,speaker:1}).graph
  const w=layoutField(stabilizeField(g),{simpleMotion:true})
  const m=motionFocus(w)
  return {text:m?.parts?.join(''),accent:m?.parts?.[m.anchor]}
}
test('词法分段把人称和副词合并时，仍由真正的宾语或结果获得落笔',()=>{
  for(const [final,object] of [
    ['我还是给对方提了几个疑问。','疑问'],
    ['我还是想找出一个办法。','办法'],
    ['我一直等到通知下来。','通知'],
    ['我还是找到了解决办法。','解决办法'],
  ]){
    const {text,accent}=read(final)
    assert.equal(text,final.slice(0,-1),final)
    assert.equal(accent,object,final)
  }
})
test('不移除否定、条件和问句的限制',()=>{
  for(const text of ['我还是没能解决。','如果我还是没能完成。','我还是没有得到答复。','我还是应该去现场吗？'])
    assert.ok(!['解决','完成','答复','现场'].includes(read(text).accent),text)
})
