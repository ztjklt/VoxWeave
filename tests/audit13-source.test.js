import { strict as assert } from 'node:assert'
import { channel } from 'node:diagnostics_channel'
import { EventEmitter, once } from 'node:events'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { setImmediate as settle } from 'node:timers/promises'
import { localReading, localQuality } from '../server/local.js'
import { connectSpeech } from '../server/speech.js'

const quality = channel('zhiyu.speech.audit')
const decode = channel('zhiyu.speech.decode')
const late = channel('zhiyu.speech.late-gap')
const grace = readFileSync(new URL('../server/speech.js', import.meta.url),'utf8').includes('zhiyu.speech.late-gap')
const original = '清点出发前准备的饮用水和备用雨具。'
const candidate = '核对之后再使用这条备用读法。'
const whole = '整段发言仍然交给讲者核对。'
const leak = '/private/unknown-error.raw'
const reading = msg => localReading(msg,s=>s)

// All input originates here. No local assistant, child process or audio file.
function capture(t, { active=true, final, second, missing=3 }={}) {
  const packets=[], jobs=[], states=[], lateRows=[], client=new EventEmitter()
  const save=j=>jobs.push(j), mark=j=>states.push(j), spare=j=>lateRows.push(j)
  if (active) quality.subscribe(mark)
  decode.subscribe(save)
  late.subscribe(spare)
  client.readyState=1
  client.send=raw=>packets.push(JSON.parse(raw))
  client.close=()=>{
    if(client.readyState!==1)return
    client.readyState=3
    client.emit('close')
  }
  const end=once(client,'close')
  let index=0
  connectSpeech(client,{},'whisper-speakers','',undefined,{
    rehearsal:true,review:true,preview:true,
    worker(_terms,_speaker,ready) {
      ready()
      return {stop(){},async run(_,mode) {
        if(mode==='draft') return {text:original}
        if(mode==='review') return {text:whole}
        const n=index++
        return reading(final?.(n) ?? (n===missing ? {text:'',audit13:['empty',false]} :
          {text:'这句话已经定稿。',audit13:['kept',false]}))
      }}
    },
    reviewWorker:()=>({
      stop(){},closed:Promise.resolve(),
      async run(pcm,mode,prev,hint,evidence) {
        return second?.(!!evidence?.shortReview) ?? {text:evidence?.shortReview?candidate:whole}
      },
    }),
  })
  const clean=()=>{
    quality.unsubscribe(mark)
    decode.unsubscribe(save)
    late.unsubscribe(spare)
    client.close()
  }
  t.after(clean)
  const send=text=>client.emit('message',Buffer.from(text),false)
  const frames=async(n,value=7)=>{
    for(let i=0;i<n;i++)client.emit('message',Buffer.alloc(4800,value),true)
    await settle()
  }
  const warm=async()=>{
    await frames(250)
    await frames(125)
    await frames(35)
    await frames(4,0)
  }
  const stop=async()=>{send('stop');await end;clean()}
  return {jobs,states,packets,lateRows,frames,send,warm,stop}
}

test('worker flags are private and closed, including when no subscriber exists',t=>{
  const raw={text:'样本',audit13:['low',true]}
  const off=reading({...raw})
  assert.deepEqual(off,{text:'样本'})
  assert.equal(localQuality(off),undefined)
  const save=()=>{}
  quality.subscribe(save)
  t.after(()=>quality.unsubscribe(save))
  const on=reading({...raw})
  assert.deepEqual(on,off)
  assert.deepEqual(localQuality(on),{first:'low',retry:'yes'})
  assert.equal(localQuality(reading({text:'',audit13:[leak,true]})),undefined)
  assert.equal(localQuality(reading({text:'',audit13:['low',leak]})),undefined)
  assert.equal(JSON.stringify(on).includes('audit13'),false)
})

test('a protected low-confidence disagreement is held, never a blank short read or an automatic final',async t=>{
  const s=capture(t,{final:()=>({text:'',gapReview:'四处\n五处',audit13:['low',true]})})
  await s.frames(30)
  await s.frames(4,0)
  await s.stop()
  const a=s.jobs.find(j=>j.mode==='final').audit13
  assert.deepEqual(a,{read:'final',fromFrame:0,toFrame:34,first:'low',retry:'yes',result:'held'})
  assert.equal(s.states.length,0)
  assert.equal(s.packets.find(p=>'final' in p).final,'')
  assert.equal(s.packets.find(p=>p.gapReview).reviewReason,'conflict')
  assert.equal(s.packets.some(p=>p.emptyFinal),false)
  assert.doesNotMatch(JSON.stringify(s.jobs),/四处|五处/)
})

test('warm staging, group release and packets agree byte for byte with observation off',async t=>{
  const runs=[]
  for(const active of [false,true]) {
    const s=capture(t,{active})
    await s.warm()
    assert.equal(s.packets.some(p=>p.gapReview),false)
    await s.frames(125)
    await s.stop()
    runs.push(s)
  }
  const [off,on]=runs
  assert.ok(off.jobs.every(j=>!('audit13' in j)))
  const trace=s=>s.packets.filter(p=>!p.meta)
  assert.deepEqual(trace(on),trace(off))
  assert.deepEqual(on.states.map(s=>s.outcome),['eligible','cached','released'])
  const issued=on.packets.find(p=>p.gapReview)
  assert.equal(issued.review,candidate)
  assert.deepEqual(on.jobs.filter(j=>j.mode==='background').map(j=>j.audit13.read),['group','warm','group','group'])
  const measured=on.jobs.find(j=>j.audit13?.read==='warm').audit13
  assert.deepEqual([measured.fromFrame,measured.toFrame],[issued.at*10,issued.to*10])
  assert.ok(on.states.every(s=>s.fromFrame===measured.fromFrame && s.toFrame===measured.toFrame))
  assert.ok(!JSON.stringify(on.packets).includes('audit13'))
  assert.doesNotMatch(JSON.stringify([on.states,on.jobs]),/备用读法|发言|雨具|定稿/)
})

test('a cached suggestion is not released after a context reset',async t=>{
  const s=capture(t)
  await s.warm()
  s.send('context:{"hints":"新词"}')
  await s.frames(125)
  await s.stop()
  assert.deepEqual(s.states.map(s=>s.outcome),['eligible','cached'])
  assert.ok(s.packets.every(p=>!p.gapReview))
})

test('a post-group read has its own source range and never uses the whole group range',async t=>{
  const s=capture(t,{missing:1})
  for(const count of [77,36,81]) { await s.frames(count); await s.frames(11,0) }
  await s.stop()
  const b=s.jobs.filter(j=>j.mode==='background')
  assert.deepEqual(b.map(j=>j.audit13.read),['group','post'])
  const p=s.packets.find(p=>p.emptyFinal)
  assert.deepEqual([b[1].audit13.fromFrame,b[1].audit13.toFrame],[p.at*10,p.to*10])
  assert.deepEqual(s.states.map(s=>s.outcome),['eligible','released'])
})

test('a single witnessed gap uses the group decoder once and retains the short marker',async t=>{
  const s=capture(t,{missing:0})
  await s.frames(36)
  await s.frames(9,0)
  await s.stop()
  const jobs=s.jobs.filter(j=>['review','background','drain'].includes(j.mode))
  assert.deepEqual(jobs.map(j=>[j.mode,j.audit13.read]),[['review','single']])
  assert.equal(s.packets.filter(p=>p.gapReview).length,1)
  assert.equal(s.packets.find(p=>'final' in p).final,'')
})

test('the exact eight-second boundary stays a timeout, even if optional grace succeeds',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  let resolve
  const blocked=new Promise(r=>{resolve=r})
  const s=capture(t,{second:short=>short?blocked:{text:whole}})
  await s.warm()
  const checks=()=>s.jobs.filter(j=>j.audit13?.read==='warm')
  t.mock.timers.tick(7999)
  await settle()
  assert.equal(checks().length,0)
  t.mock.timers.tick(1)
  await settle()
  assert.deepEqual(checks().map(j=>j.outcome),['timeout'])
  resolve({text:candidate})
  await settle()
  assert.equal(s.packets.some(p=>p.gapReview),false)
  await s.frames(125)
  await s.stop()
  assert.deepEqual(s.lateRows.map(j=>j.outcome),grace?['completed']:[])
  assert.equal(s.packets.filter(p=>p.gapReview).length,grace?1:0)
  assert.equal(checks()[0].outcome,'timeout')
  assert.ok(s.packets.filter(p=>p.review===whole).length>=2)
})

test('a failed optional read never sends the thrown message into telemetry',async t=>{
  const s=capture(t,{second:short=>{if(short)throw Error(leak)}})
  await s.warm()
  await s.frames(125)
  await s.stop()
  assert.equal(s.jobs.find(j=>j.audit13?.read==='warm').outcome,'failed')
  assert.ok(!JSON.stringify([s.jobs,s.packets,s.states]).includes(leak))
  assert.ok(s.packets.every(p=>!p.gapReview))
})

test('only registered final hold branches travel in the local diagnostic channel',async t=>{
  const s=capture(t,{final:()=>({text:'',gapReview:'普通原句。\n另一套读法。',audit13:['kept',false,'tail-match']})})
  await s.frames(33)
  await s.frames(4,0)
  await s.stop()
  assert.equal(s.jobs.find(job=>job.mode==='final').audit13.hold,'tail-match')
  assert.ok(s.packets.some(p=>p.gapReview && p.reviewReason==='conflict'))
  assert.equal(s.packets.find(p=>'final' in p).final,'')
  assert.doesNotMatch(JSON.stringify(s.packets),/audit13|tail-match/u)
  assert.doesNotMatch(JSON.stringify(s.jobs),/普通原句|另一套读法/u)
})

test('a hold reason has no authority on unheld or malformed replies', t=>{
  const listener=()=>{}
  quality.subscribe(listener)
  t.after(()=>quality.unsubscribe(listener))
  const base={first:'kept',retry:'no'}
  for(const hold of ['tail-match','tail-veto','scope-veto','review-only','alignment','guarded']) {
    const flags=['kept',false,hold]
    const result=reading({text:'',gapReview:'不同读法',audit13:flags})
    assert.deepEqual(localQuality(result),{...base,hold})
    assert.deepEqual(result,{text:'',gapReview:'不同读法'})
    for (const text of ['','完整的原文。']) assert.deepEqual(localQuality(reading({text,audit13:flags})),base)
    assert.deepEqual(localQuality(reading({text:'保留',gapReview:'核对',audit13:flags})),base)
  }
  for (const hold of [leak,null,{},['tail-match'],1,true])
    assert.deepEqual(localQuality(reading({text:'',gapReview:'另一读法',audit13:['kept',false,hold]})),base)
})
