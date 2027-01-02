import test from 'node:test'
import assert from 'node:assert/strict'
import * as score from '../src/motionScore.js'
import { handoffCue } from '../src/pen/actionScope.js'
import { illustrationCue } from '../src/pen/library.js'

const point = label => ({id:'n',role:'claim',label,text:label,kind:'note',w:632,h:286,panel:true})
const parent = {id:'p',label:'片段 1'}

for (const [id,label,word] of [
  ['keyLoopPass','房东把钥匙交给了朋友。','把钥匙交给了朋友'],
  ['teaRefill','教练给对手续了杯茶。','给对手续了杯茶'],
  ['kittenTransfer','她把小猫递给邻居。','把小猫递给邻居'],
  ['bouncePartner','教练给我击地传球。','给我击地传球'],
  ['teaRefill','爷爷给客人倒茶。','给客人倒茶'],
  ['wrenchHandover','她递给我一把扳手。','一把扳手'],
  ['petalOffer','同学送给我一束鲜花。','一束鲜花'],
]) test('转交讲述的逐字分组与重音 '+id+' '+word,()=>{
  const node = point(label)
  const cue = illustrationCue(node)
  assert.equal(cue?.id,id,label)
  assert.equal(handoffCue(cue.word)?.word,cue.word)
  for (const mode of [{compact:true},{narratedExcerpt:true}]) {
    const visible = {...node,...mode,penKey:id,penWord:cue.word}
    const before = structuredClone(visible)
    const shot = score.motionPoint(visible,parent)
    assert.equal(shot.parts.join(''),label)
    assert.ok(shot.anchor>=0)
    assert.equal(shot.parts[shot.anchor],word)
    assert.deepEqual(visible,before)
  }
})

test('交接重音只允许当前图片在当前原句的完整道具后缀',()=>{
  const node = {penKey:'wrenchHandover',penWord:'递给我一把扳手'}
  const delivery = handoffCue(node.penWord)
  assert.equal(score.handoffAccent(node,delivery),'一把扳手')
  for (const altered of [
    {item:undefined},{item:null},{item:7},{item:''},{item:'一把'},{item:'一把扳手。'},{item:'钥匙'},
    {id:'keyLoopPass'},{word:'另一段话'},
  ]) assert.equal(score.handoffAccent(node,{...delivery,...altered}),node.penWord)
  assert.equal(score.handoffAccent(node,null),node.penWord)
})
