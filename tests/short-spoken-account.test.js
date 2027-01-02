import test from 'node:test'
import assert from 'node:assert/strict'
import { spokenExcerpt } from '../src/spokenExcerpt.js'
import { fieldTextLimits } from '../src/live.js'

function choose(text, patch={}, room=fieldTextLimits.point) {
  const row={text,recorded:true,...patch}
  return spokenExcerpt(row,room,[row],0)?.point
}
test('原话短且自成一段时，保留目的和动作、经历和感受、外表和内心',()=>{
  for(const text of [
    '为了防止受潮，大家收好了工具。','为了让幼苗越冬，他们盖上了草帘。',
    '为了更清楚地听见，我打开了音响。','排了半天队，终于进场了。',
    '忙了整个上午，喝口茶吧。','跑了两天，终于办妥了！','写到深夜，犒劳自己。',
    '我表面很平静，心里却急得很。','外面很热，里面却在下雪。',
    '看上去很简单，做起来可费劲了。','表面很难,其实也没那么复杂。'
  ]) assert.equal(choose(text),text.slice(0,-1),text)
})
test('不跨句拼接，也不恢复被否决的原话',()=>{
  const source='为了照亮后院，我装了一盏灯。'
  for(const flag of [{private:true},{withdrawn:true},{partial:true},{final:false},{speakerReview:true},{draft:true},
    {repair:{falseStart:true}}]) assert.equal(choose(source,flag),undefined)
  for(const text of ['为了照亮走道，我装了一盏灯。又说了别的话。','试了三天。总算做好了。',
    '大家好，为了收音，我打开了设备。','为了关灯，麻烦你试一下。','为了收音，嗯。'])
    assert.notEqual(choose(text),text.slice(0,-1),text)
  const clipped = choose(source,{},8)
  assert.ok(!clipped || (clipped.length<=8 && source.includes(clipped)))
})
