import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter,once} from 'node:events'
import {setImmediate as tick} from 'node:timers/promises'
import {connectSpeech} from '../server/speech.js'

class Wire extends EventEmitter {
  readyState=1
  sent=[]
  send(value){this.sent.push(JSON.parse(value))}
  close(){if(this.readyState===1){this.readyState=3;this.emit('close')}}
}

// Production relay, in-memory recognition packets. No provider, audio or account.
async function stream(changes) {
  const local=new Wire(),closed=once(local,'close'),calls=[]
  let remote
  class Remote extends Wire {constructor(){super();remote=this}}
  connectSpeech(local,{DASHSCOPE_WORKSPACE:'memory'},'aliyun','',Remote,{
    preview:true,animation:true,waitAfterMs:0,
    disambiguate:async(_,text)=>{calls.push(text)},
    planAnimation:async(_,text)=>{calls.push(text)},
  })
  const packet=(event,sentence)=>remote.emit('message',JSON.stringify({
    header:{event,task_id:remote.sent[0].header.task_id},payload:{output:{sentence}},
  }))
  remote.emit('open')
  packet('task-started')
  for(const [i,turn] of changes.entries()){
    for(const [j,text] of turn.entries())packet('result-generated',{
      sentence_id:i,begin_time:i*2000,end_time:i*2000+1500,text,sentence_end:j===turn.length-1,
    })
    await tick()
  }
  local.emit('message',Buffer.from('stop'),false)
  packet('task-finished')
  await closed
  assert.ok(local.sent.at(-1).end)
  return {calls,finals:local.sent.filter(p=>'final' in p),controls:local.sent.filter(p=>p.posterVeto)}
}
const show=['请看航路规划图。']
const stop='这张图别投了。'

test('only unchanged prefixes of a final screen prohibition can keep its one-shot local veto',async()=>{
  for(const sequence of [
    ['不许','不许把这张图','不许把这张图放出','不许把这张图放出来。'],
    ['这张','这张图片','这张图片不允许继续显','这张图片不允许继续显示。'],
    ['这幅图','这幅图禁止公','这幅图禁止公开。'],
    ['这张图','这张图别投',stop],
  ]){
    const {calls,finals,controls}=await stream([show,sequence,['海面很平静。']])
    assert.equal(finals.length,3)
    assert.equal(finals[1].private,true)
    assert.equal(finals[1].posterVeto,true,sequence.join(' / '))
    assert.equal(controls.length,1)
    assert.ok(!finals[2].private)
    assert.ok(!calls.includes(sequence.at(-1)))
  }
})

test('a quoted, independently restricted, different or shrinking draft never gains cross-turn authority',async()=>{
  for(const sequence of [
    ['请不要展示','请不要展示这张照片。'],
    ['刚才有人说',stop],
    ['这张图先',stop],
    ['那张图',stop],
    ['这张图','这张',stop],
    ['这张图，不要投屏。',stop],
    ['我只是引用','这张图',stop],
    ['那张图不要展示。',stop],
    ['我的资料不要公开。',stop],
  ]){
    const {calls,finals,controls}=await stream([show,sequence,show,[stop]])
    assert.equal(finals.length,4)
    assert.equal(finals[1].private,true)
    assert.equal(finals[1].posterVeto,undefined,sequence.join(' / '))
    assert.equal(finals[3].posterVeto,true)
    assert.equal(controls.length,1)
    assert.ok(!calls.includes(sequence.at(-1)))
  }
})
