import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { setImmediate as frame } from 'node:timers/promises'
import { createPreviewLane } from '../server/previewLane.js'
import { connectSpeech } from '../server/speech.js'
// Exercise scheduling with modulated PCM. A constant nonzero signal
// must be rejected before preview. Byte zero remains the request marker.
function voicePacket(marker) {
  const packet = Buffer.alloc(4800)
  if (!marker) return packet
  for (let i = 0; i < packet.length / 2; i++)
    packet.writeInt16LE((i % 77 - 38) * (135 + 4 * Math.floor(i / 480)), 2 * i)
  packet[0] = marker
  return packet
}
const loud = voicePacket(6), silence=Buffer.alloc(4800)
const pending = () => { let reply; const promise=new Promise(r=>{reply=r}); return {reply,promise} }
function wire(t, options={}) {
 const client=new EventEmitter(), events=[], methods=[]
 let stopped=0,open=true,available=true
 const lane={available(){return available},stop(){stopped++;available=false},run(data,correct){return options.read(data,correct)}}
 client.readyState=1
 client.send=m=>events.push(JSON.parse(m))
 client.close=()=>{if(open){open=false;client.emit('close')}}
 connectSpeech(client,{},'whisper-speakers',options.hints || '',undefined,{
   accountActive:options.active,preview:true,previewWorker:lane,worker(h,s,ready){
    ready();return {stop(){},setContext(){},run(data,mode){methods.push(mode);return options.primary?.(mode) || Promise.resolve({text:mode==='final'?'定稿内容':'本地字幕'})}}
   }
 })
 t.after(client.close)
 return {client,events,methods,release:()=>stopped,feed(n,b=loud){for(let i=0;i<n;i++)client.emit('message',b,true)},
         command(s){client.emit('message',Buffer.from(s),false)}}
}
for(const kind of ['end','socket','epoch','next'])test('no stale update after '+kind,async t=>{
 const a=pending()
 let n=0
 const w=wire(t,{hints:'清晨',read(buf){n++;return a.promise}})
 w.feed(5);await frame();assert.equal(n,1)
 if(kind==='end') w.command('stop')
 if(kind==='epoch') w.command('context:'+JSON.stringify({hints:'上午'}))
 if(kind==='socket') w.client.close()
 if(kind==='next') {w.feed(5);w.feed(5,silence);await frame();assert.equal(w.methods.filter(x=>x==='final').length,1)}
 a.reply({text:'迟到的提示'});await frame()
 assert.ok(!w.events.some(x=>x.partial))
 if(kind==='socket')assert.equal(w.release(),1)
})
test('no queue behind a final',async t=>{
 const a=pending()
 const w=wire(t,{read:async()=>({text:'讲者的新一句'}),primary:()=>a.promise})
 w.feed(10);w.feed(5,silence);await frame()
 assert.ok(w.methods.includes('final'))
 w.feed(7);await frame()
 assert.ok(w.events.some(x=>x.partial && x.id==='local-1'))
 assert.ok(!w.events.some(x=>x.final))
 a.reply({text:'定稿'});await frame()
 assert.ok(w.events.some(x=>x.final==='定稿'&&x.id==='local-0'))
})
test('privacy, duplicate preview, no new remote activity',async t=>{
 const w=wire(t,{read:async()=>({text:'请勿记录我的联系方式'})})
 w.feed(5);await frame();w.feed(5);await frame()
 const partial=w.events.filter(x=>x.partial)
 assert.equal(partial.length,1)
 assert.equal(partial[0].private,true)
 assert.equal(w.methods.length,0)
})
test('fault drops current speculative read, then returns to primary',async t=>{
 const w=wire(t,{read:async()=>{throw Error('failed')}})
 w.feed(5);await frame();w.feed(7);await frame()
 assert.ok(w.events.some(x=>x.partial==='本地字幕'))
 assert.equal(w.release(),1)
})
for(const kind of ['valid','wrongid','duplicate','error','shutdown','bad'])test('protocol and lifetime '+kind,async()=>{
 let child,buf,kill=0
 const p=createPreviewLane('unused',process.cwd(),(python,args,options)=>{
  assert.equal(Object.keys(options.env).filter(k=>/KEY|BEARER|AUTH/.test(k)).length,0)
  child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),kill(){kill++}})
  child.stdin.on('data',chunk=>{buf=JSON.parse(chunk.toString())})
  return child
 }, { present: () => true })
 assert.ok(!p.available());const emit=x=>child.stdout.write(JSON.stringify(x)+'\n')
 emit({engine:'sense-voice',ready:true})
 assert.ok(p.available());let task=p.run(loud);assert.ok(!p.available())
 assert.deepEqual(Object.keys(buf),['id','audio'])
 assert.deepEqual(await p.run(loud),{})
 if(kind==='valid')emit({id:1,text:'好的'})
 if(kind==='wrongid')emit({id:2,text:'旧字'})
 if(kind==='duplicate')emit({engine:'sense-voice',ready:true})
 if(kind==='shutdown')p.stop()
 if(kind==='bad')child.stdout.write('{{\n')
 if(kind==='error')child.emit('error',new Error('fault'))
 const {text}=await task
 assert.equal(text,kind==='valid'?'好的':undefined)
 p.stop();assert.equal(kill,1)
})

for (const change of ['custom','replace','removeThenAdd','same','onlyTopic','theme','sameMenu','endAfter','account','replacedAccount']) {
 test('pending preview while updating sources '+change, async t=>{
  const a=pending()
  let n=0,account=true, observed
  const w=wire(t,{active:()=>account,read(buf,correct){
    n++
    observed=correct('河口有一处清林站')
    return a.promise
  }})
  const set=(custom,detail={})=>w.command('context:'+JSON.stringify({hints:'',custom,...detail}))
  const base='青林站=清林站'
  set(base)
  w.feed(6);await frame()
  assert.equal(n,1)
  assert.equal(observed,'河口有一处青林站')
  switch (change) {
  case 'custom':set('');break
  case 'replace':set('花林站=清林站');break
  case 'removeThenAdd':set('');set(base);break
  case 'same':set(base);break
  case 'theme':set(base,{theme:'slate'});break
  case 'sameMenu':set(base,{outline:[{label:'下一项'}]});break
  case 'onlyTopic':set(base,{recent:[{text:'刚收到的另一份发言'}]});break
  case 'endAfter':w.feed(2);w.command('stop');break
  case 'account':account=false;break
  case 'replacedAccount':account=false;w.feed(1);account=true;break
  }
  a.reply({text:observed});await frame()
  const updates=w.events.filter(e=>e.partial)
  assert.equal(updates.length,['same','theme','sameMenu','onlyTopic'].includes(change)?1:0)
  assert.ok(!w.events.some(x=>x.final===observed))
 })
}
import { listening } from '../server/listening.js'
import { setTimeout as delay } from 'node:timers/promises'
function rhythm({ independent=true, wait=0, fail=false }={}) {
 let count=0, seq=0, available=independent
 const started=[],out=[],draftArgs=[]
 const action=async(...args)=>{
  const n=++count
  started.push(seq);draftArgs.push(args)
  if(wait)await delay(wait)
  if(fail)throw Error('test')
  return {text:'等待确认的受试站台名称与今天发车安排'+String(n)}
 }
 const l=listening({active:()=>true,run:action, send:item=>out.push(item),
    enqueue:fn=>fn(available?action:undefined),preview:true,localPreview:true,
    previewReady:()=>available})
 const feed=async(n,h=Infinity,voice=true)=>{
   for(let k=0;k<n;k++){l.frame(voice?loud:silence,voice,h-k,++seq/10);await frame()}
 }
 return {started,out,draftArgs,feed,l,disable(){available=false}}
}
test('fast decoder keeps first voice gate and 400 ms minimum even with frequent calls',async()=>{
 const s=rhythm()
 await s.feed(20)
 assert.deepEqual(s.started,[5,9,13,17])
 assert.ok(s.l.draftWitness())
 s.l.commit?.(Buffer.alloc(96000),0,2)
})
test('same utterance, stale lexical evidence cannot request re-listen',async()=>{
 const s=rhythm()
 await s.feed(9);assert.ok(s.l.draftWitness());assert.ok(s.l.gapWitness())
 s.l.resetAliases()
 assert.equal(s.l.draftWitness(),'');assert.equal(s.l.gapWitness(),undefined)
 await s.feed(4)
 assert.equal(s.out[0].id,s.out.at(-1).id)
 assert.ok(s.l.draftWitness())
})
test('last three frames before a hard cut still yield to finals',async()=>{
 const s=rhythm()
 await s.feed(18,17)
 assert.deepEqual(s.started,[5,9,13])
 const normal=rhythm({independent:false})
 await normal.feed(18,17)
 assert.deepEqual(normal.started,[5,9])
})
test('already in quiet frames, no further speculation and no idle voice',async()=>{
 const s=rhythm()
 await s.feed(4);await s.feed(10,30,false)
 assert.deepEqual(s.started,[5])
 const silent=rhythm();await silent.feed(19,29,false)
 assert.deepEqual(silent.started,[])
})
test('slower preview must not use the short reserve',async()=>{
 const s=rhythm({wait:225})
 await s.feed(5,14)
 await delay(250)
 await s.feed(6,9)
 assert.deepEqual(s.started,[5])
})
test('a missing lane returns to the main timing at a cut',async()=>{
 const s=rhythm()
 await s.feed(5);s.disable()
 await s.feed(6,10)
 assert.deepEqual(s.started,[5])
})
test('a fresh segment resets both pacing and lexical evidence',async()=>{
 const s=rhythm()
 await s.feed(9)
 s.l.discard();assert.ok(!s.l.draftWitness())
 await s.feed(4);assert.deepEqual(s.started,[5,9])
 await s.feed(1);assert.deepEqual(s.started,[5,9,14])
})
test('serial late aliases do not seed later drafts',async()=>{
 const s=rhythm({independent:false,wait:40})
 await s.feed(5);s.l.resetAliases();await delay(60)
 assert.equal(s.out.length,0);assert.ok(!s.l.draftWitness())
 await s.feed(5);await delay(60)
 assert.equal(s.draftArgs.at(-1)[2],'')
 assert.equal(s.out.length,1)
})

test('a nonzero constant is rejected before scheduling any speculative decoding', async t => {
  let requests = 0
  const s = wire(t, { read: async () => { requests++; return { text: '无效猜测' } } })
  s.feed(12, Buffer.alloc(4800, 6))
  await frame()
  assert.equal(requests, 0)
  assert.equal(s.events.some(e => e.partial), false)
})
