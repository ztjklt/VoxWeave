import { EventEmitter, once } from 'node:events'
import { setImmediate as step } from 'node:timers/promises'
import assert from 'node:assert/strict'
import test from 'node:test'
import { connectSpeech, phraseWindow } from '../server/speech.js'
import { drafts } from '../src/listen.js'

const order = '下一句不要在投影上显示。'
const target = '门票先放进松枝柜。'
const after = '明天继续讨论。'
const voice = Buffer.alloc(4800), quiet = Buffer.alloc(4800)
for (let i=0; i<2400; i++) voice.writeInt16LE(((i%79)-39)*(118+(i%5)*6),i*2)

async function runLane(t, first, opaque) {
  const wire = new EventEmitter(), packets = []
  wire.readyState = 1
  wire.send = s => packets.push(JSON.parse(s))
  wire.close = () => {
    if (wire.readyState !== 1) return
    wire.readyState = 3
    wire.emit('close')
  }
  t.after(wire.close)
  const stopped = once(wire, 'close')
  const early = [first, target, after]
  const waiting = Promise.withResolvers()
  const results = [waiting.promise, {text:target}, {text:after}]
  connectSpeech(wire, {}, 'whisper', '', undefined, {
    preview:true, rehearsal:true, review:false,
    previewWorker:{ available:()=>true, stop(){}, async run(_bytes,correct) {
      const raw = early.shift()
      return opaque && raw === first ? {withheld:false} : {text:correct(raw)}
    } },
    worker(_terms,_group,ready){
      ready()
      return { stop(){}, run(_pcm, mode){ return mode==='final' ? results.shift() : {text:''} } }
    },
  })
  async function phrase(){
    for(let i=0;i<7;i++)wire.emit('message',voice,true)
    await step()
    for(let i=0;i<phraseWindow('whisper',true)[0];i++)wire.emit('message',quiet,true)
    await step()
  }
  await phrase()
  assert.equal(early.length,2)
  assert.equal(results.length,2)
  await phrase()
  const preview=packets.find(x=>x.partial===target)
  assert.equal(early.length,1)
  assert.ok(!packets.some(x=>'final' in x))
  waiting.resolve({text:first})
  await step()
  await phrase()
  wire.emit('message',Buffer.from('stop'),false)
  await stopped
  const next = first === order
  assert.deepEqual(packets.filter(x=>'final' in x).map(x=>[x.final,!!x.private]),
    [[first,true],[target,next],[after,false]])
  assert.ok(preview,'草稿应供讲者核对')
  assert.ok(preview.private,'临时字幕必须先挡住')
  assert.equal(preview.screenPending,true)
  const shown = []
  const live = {id:'lesson',records:[],sources:{},outline:[]}
  const merge = drafts({clear(){},text(value){shown.push(value)}},()=>live)
  for (const packet of packets) {
    if ('partial' in packet || 'final' in packet) merge(packet)
    if (packet===preview) assert.deepEqual(shown,[])
  }
  assert.equal(shown.includes(target),!next,'待确认的草稿不能永久屏蔽后续已判公开的原句')
  assert.ok(shown.includes(after))
}
test('独立识别已见明确禁令、前一定稿未返回时，下一句草稿也不能提前上字幕', t=>runLane(t,order,false))
test('只传回禁投位的本机适配器也保护确认前的草稿', t=>runLane(t,order,true))
test('只限本句的禁投不影响下一句的正式发布', t=>runLane(t,'本句请不要在画布上展示。',true))

test('普通私密位不能被暂缓标记覆盖，待核的替换草稿必须等到定稿', () => {
  const shown = []
  const live = {id:'lesson',records:[],sources:{},outline:[]}
  const merge = drafts({clear(){},text(value){shown.push(value)}},()=>live)
  merge({id:'a',partial:'不能被替代',private:true})
  merge({id:'a',partial:'仍需挡住',private:true,screenPending:true})
  merge({id:'a',final:'不能被替代'})
  merge({id:'b',partial:'已经开始写',private:true,screenPending:true})
  merge({id:'b',partial:target,replace:true})
  assert.deepEqual(shown,[])
  merge({id:'b',final:target})
  assert.deepEqual(shown,[target])
})
