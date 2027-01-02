import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { channel } from 'node:diagnostics_channel'
import { setImmediate as flush } from 'node:timers/promises'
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
const pcm = voicePacket
const ready = { ready: true, engine: 'sense-voice' }
const diagnostic = channel('zhiyu.speech.preview.status')

// Only the child streams and monotonic time are simulated. All request,
// process generation, cancellation and renderer-facing checks run as shipped.
function fixture(t, {autoClose = true, failStart = false} = {}) {
  let time = 100, seq = 0, live = 0, cap = 0, permit = true, pressure = false
  const children = [], corrections = [], tasks = new Map(), events = []
  const timer = globalThis.setTimeout, cancel = globalThis.clearTimeout
  const before = Object.getOwnPropertyDescriptor(globalThis, 'performance')
  const packet = value => events.push(value)
  diagnostic.subscribe(packet)
  Object.defineProperty(globalThis, 'performance', { configurable:true, value:{now:() => time} })
  globalThis.setTimeout = (fn,ms) => {
    const token = {id:++seq,unref(){return this}}
    tasks.set(token, {when: time+ms, fn})
    return token
  }
  globalThis.clearTimeout = token => tasks.delete(token)
  const advance = (ms,blocked = false) => {
    assert.ok(ms >= 0)
    const end = time + ms
    if (!blocked) {
      for (let i=0; i<1000; i++) {
        const [token, job] = [...tasks].sort((a,b)=>a[1].when-b[1].when)[0] || []
        if (!job || job.when>end) break
        time = Math.max(time, job.when)
        tasks.delete(token)
        job.fn()
      }
    }
    time = end
  }
  const launch = (python,argv,options) => {
    assert.equal(python,'fake')
    assert.deepEqual(argv.slice(0,2),['-I','-B'])
    assert.ok(!Object.keys(options.env).some(k=>/TOKEN_KEY|PROMPT|AUTH|^SECRET|API_KEY/.test(k)))
    assert.equal(options.env.HF_HUB_OFFLINE,'1')
    if (children.length && failStart) throw Error('synthetic private condition')
    cap = Math.max(++live,cap)
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(), stdout:new PassThrough(), sent:[], killed:0,
      done:false,
      kill(sig='SIGTERM'){
        this.killed++
        if (autoClose) this.close(sig)
        return true
      },
      close(sig='SIGTERM'){
        if(!this.done){this.done=true;live--}
        this.emit('exit',null,sig)
        this.emit('close',null,sig)
      },
      answer(msg) { this.stdout.write(JSON.stringify(msg)+'\n') },
    })
    child.stdin.on('data', data=>{
      const e=JSON.parse(data)
      assert.deepEqual(Object.keys(e).sort(),['audio','id'])
      child.sent.push({id:e.id, size:Buffer.from(e.audio,'base64').length,mark:Buffer.from(e.audio,'base64')[0]})
    })
    children.push(child)
    return child
  }
  const lane=createPreviewLane('fake',process.cwd(),launch,{ present: () => true })
  const guard=()=>permit, busy=()=>pressure
  lane.watch?.(guard,busy)
  const observe=(idle=true)=>lane.observe?.(idle)
  function idle(n=40,ms=100){ for(let i=0;i<n;i++){advance(ms);observe()} }
  const worker=()=>children.at(-1)
  const run=n=>lane.run(pcm(n), s=>{corrections.push(s);return s})
  let client
  t.after(()=>{
    client?.close()
    lane.stop()
    for(const c of children)if(!c.done)c.close()
    diagnostic.unsubscribe(packet)
    Object.defineProperty(globalThis,'performance',before)
    globalThis.setTimeout=timer
    globalThis.clearTimeout=cancel
    assert.ok(cap<=1)
    assert.ok(children.length<=2)
    assert.ok(children.every(c=>c.killed<=1))
    assert.equal(tasks.size,0)
    assert.ok(events.every(e=>Object.keys(e).sort().join(',')==='elapsedMs,reason' &&
      /^[a-z-]{1,24}$/.test(e.reason)&&Number.isSafeInteger(e.elapsedMs)&&e.elapsedMs>=0))
    assert.ok(!JSON.stringify(events).includes('private'))
  })
  worker().answer(ready)
  async function success(mark=1){
    const task=run(mark)
    const id=worker().sent.at(-1).id
    advance(70); worker().answer({id,text:'合成句'+mark})
    assert.deepEqual(await task,{text:'合成句'+mark})
  }
  async function expire(mark=2){
    const task=run(mark)
    advance(1600)
    assert.deepEqual(await task,{})
  }
  function wire({primary,role='whisper-speakers'}={}){
    let open=true
    const output=[],methods=[]
    client=Object.assign(new EventEmitter(),{
      readyState:1,close(){if(open){open=false;client.emit('close')}},
      send(m){output.push(JSON.parse(m))}
    })
    connectSpeech(client,{},role,'',undefined,{
      accountActive:guard,preview:true,previewWorker:lane,
      worker(h,s,ok){
        ok()
        return {stop(){},setContext(){},run(data,mode){
          methods.push(mode)
          return primary?.(mode) || Promise.resolve({text:mode==='final'?'本机定稿':'常规临时稿'})
        }}
      },
    })
    const feed=async(n,m=6)=>{for(let i=0;i<n;i++){advance(100);client.emit('message',pcm(m),true);await flush()}}
    return {output,methods,feed,client,command:x=>client.emit('message',Buffer.from(x),false)}
  }
  return {children,events,worker,corrections,success,run,expire,observe,idle,lane,advance,wire,
    busy:x=>pressure=x,allow:x=>permit=x}
}

test('soft deadline drops once; a matching late reply frees the same process without corrections',async t=>{
  const s=fixture(t); await s.success()
  await s.expire()
  assert.equal(s.lane.available(),false)
  const old=s.worker()
  assert.equal(old.killed,0)
  s.advance(140)
  old.answer({id:2,text:'private迟到'})
  assert.equal(s.lane.available(),true)
  await s.success(3)
  assert.equal(s.children.length,1)
  assert.deepEqual(old.sent.map(x=>x.mark),[1,2,3])
  assert.deepEqual(s.corrections,['合成句1','合成句3'])
  assert.deepEqual(s.events.map(e=>e.reason),['timeout','reused'])
  assert.equal(s.events[0].elapsedMs,1600)
})

test('a late answer at a blocked timer never outruns the monotonic deadline',async t=>{
  const s=fixture(t);await s.success()
  const late=s.run(2)
  s.advance(1601,true);s.worker().answer({id:2,text:'private迟到'})
  assert.deepEqual(await late,{})
  assert.equal(s.lane.available(),true)
  assert.deepEqual(s.corrections,['合成句1'])
})

test('hard expiration waits for real idle, reboots in order and cannot exceed its budget',async t=>{
  const s=fixture(t);await s.success()
  const old=s.worker()
  await s.expire();s.advance(300)
  assert.equal(old.killed,1)
  s.advance(5000);s.idle(25,0)
  assert.equal(s.children.length,1)
  s.idle(8);s.observe(false)
  s.idle(8);assert.equal(s.children.length,1)
  s.idle(3);assert.equal(s.children.length,2)
  assert.equal(s.lane.available(),false)
  old.answer({id:2,text:'过期消息'})
  old.emit('error',Error('private'))
  s.worker().answer(ready)
  assert.equal(s.lane.available(),true)
  await s.success(7)
  assert.deepEqual(s.worker().sent,[{id:1,size:4800,mark:7}])
  assert.deepEqual(s.corrections,['合成句1','合成句7'])
  await s.expire(8);s.idle(100)
  assert.equal(s.lane.available(),false)
  assert.equal(s.children.length,2)
})

for(const error of ['exit','bad','id','pipe','launch','stop','revoked','revoke-before-reply','first','empty','discard'])test('terminal worker state '+error,async t=>{
  const s=fixture(t,{failStart:error==='launch'})
  if(error==='empty'){
    const once=s.run(5);s.worker().answer({id:1,text:''});await once
  }else if(error!=='first')await s.success()
  const task=s.run(2)
  const c=s.worker()
  if(error==='exit')c.close('SIGABRT')
  if(error==='bad')c.stdout.write('not-json\n')
  if(error==='id')c.answer({id:99,text:'private'})
  if(error==='pipe')c.stdin.emit('error',Error('private'))
  if(error==='stop')s.lane.stop()
  if(error==='revoked')s.allow(false)
  if(error==='discard')s.lane.invalidate?.()
  if(error==='revoke-before-reply'){s.allow(false);c.answer({id:2,text:'private'})}
  s.advance(2000);assert.deepEqual(await task,{})
  s.idle(40);s.advance(9000)
  assert.equal(s.lane.available(),false)
  assert.equal(s.children.length,1)
  assert.ok(!s.corrections.includes('private'))
})

test('busy primary cannot wait for grace or lend work to the secondary',async t=>{
  const s=fixture(t);await s.success()
  s.busy(true);await s.expire()
  assert.equal(s.worker().killed,1)
  s.idle(80);assert.equal(s.children.length,1)
  s.busy(false);s.idle(11)
  assert.equal(s.children.length,2)
  s.busy(true);s.observe()
  assert.equal(s.worker().killed,1)
  assert.equal(s.lane.available(),false)
  s.busy(false);s.idle(80)
  assert.equal(s.children.length,2)
})

for(const incident of ['voice','revoked','timeout','stop','wrong-response','no-heartbeat','disconnected','context'])
test('warming must yield immediately on '+incident,async t=>{
  const s=fixture(t);await s.success();await s.expire();s.advance(300)
  s.advance(3000);s.idle(10)
  assert.equal(s.children.length,2)
  const c=s.worker()
  if(incident==='voice')s.observe(false)
  if(incident==='revoked'){s.allow(false);s.observe()}
  if(incident==='timeout')s.idle(30)
  if(incident==='no-heartbeat')s.advance(400)
  if(incident==='stop')s.lane.stop()
  if(incident==='disconnected')c.close('SIGABRT')
  if(incident==='context')s.lane.invalidate?.()
  if(incident==='wrong-response')c.answer({id:1,text:'private'})
  c.answer(ready)
  assert.equal(s.lane.available(),false)
  s.idle(40)
  assert.equal(s.children.length,2)
})

test('no replacement before an observed exit from the original child',async t=>{
  const s=fixture(t,{autoClose:false});await s.success()
  const old=s.worker()
  await s.expire();s.advance(500);s.idle(40)
  assert.equal(s.children.length,1)
  old.close('SIGTERM')
  s.idle(11)
  assert.equal(s.children.length,2)
  s.worker().answer(ready);await s.success(4)
})

test('a crash during shutdown is not an authorized restart',async t=>{
  const s=fixture(t,{autoClose:false});await s.success()
  const old=s.worker()
  await s.expire();s.advance(300)
  old.close('SIGABRT')
  s.idle(80)
  assert.equal(s.children.length,1)
})

test('a reply discarded after vocabulary change cannot run its correction callback',async t=>{
  const s=fixture(t);await s.success()
  const work=s.run(2)
  s.lane.invalidate?.()
  s.worker().answer({id:2,text:'private'})
  assert.deepEqual(await work,{})
  assert.equal(s.lane.available(),true)
  await s.success(4)
  assert.deepEqual(s.corrections,['合成句1','合成句4'])
})

test('coalesced silence, spaced bursts and permission changes do not schedule restarts',async t=>{
  const s=fixture(t);await s.success();await s.expire()
  s.advance(5000)
  s.idle(40,0);s.idle(30,300)
  assert.equal(s.children.length,1)
  s.allow(false);s.observe();s.allow(true);s.idle(60)
  assert.equal(s.children.length,1)
})

for (const delay of [1599,1600,1601,1899,1900,2100])
test('boundary at '+delay+' ms when a new utterance arrives on the same tick',async t=>{
  const s=fixture(t);await s.success()
  const old=s.worker()
  let count=0
  const request=s.run(3).then(x=>{count++;return x})
  s.advance(delay,true)
  if(delay>=1600)assert.deepEqual(await s.run(9),{})
  old.answer({id:2,text:'合成句3'})
  s.advance(0)
  const reply=await request
  assert.deepEqual(reply,delay<1600?{text:'合成句3'}:{})
  assert.equal(s.lane.available(),delay<1900)
  if(delay<1900)await s.success(5)
  s.lane.stop();old.answer({id:2,text:'迟到'})
  assert.equal(count,1)
  assert.ok(!s.corrections.includes('迟到'))
  assert.deepEqual(old.sent.map(x=>x.mark),delay<1900?[1,3,5]:[1,3])
})

test('explicit close resolves an outstanding task once without replay',async t=>{
  const s=fixture(t);await s.success()
  let settled=0
  const q=s.run(2).then(v=>{settled++;return v})
  const child=s.worker()
  s.lane.stop();s.lane.stop()
  child.answer({id:2,text:'private'})
  child.emit('error',Error('private'))
  child.close()
  s.idle(90)
  assert.deepEqual(await q,{})
  assert.equal(settled,1)
  assert.equal(s.children.length,1)
  assert.deepEqual(s.corrections,['合成句1'])
})

test('service keeps the old final authoritative and the first new draft on the new process',async t=>{
  const s=fixture(t)
  const a=s.wire()
  await a.feed(5)
  s.worker().answer({id:1,text:'第一句提示'})
  await flush()
  await a.feed(4)
  assert.equal(s.worker().sent.length,2)
  s.advance(1900);await flush()
  await a.feed(10,0)
  assert.equal(a.methods.filter(k=>k==='final').length,1)
  await a.feed(30,0)
  assert.equal(s.children.length,2)
  const fresh=s.worker()
  fresh.answer(ready)
  await a.feed(6)
  assert.equal(fresh.sent.length,1)
  s.children[0].answer({id:2,text:'private'})
  fresh.answer({id:1,text:'第二句提示'})
  await flush()
  const shown=a.output.filter(r=>r.partial && r.partial!=='常规临时稿')
  assert.deepEqual(shown.map(e=>[e.id,e.partial]),[['local-0','第一句提示'],['local-1','第二句提示']])
  assert.ok(!a.output.some(r=>JSON.stringify(r).includes('private')))
  assert.deepEqual(a.output.filter(r=>r.final).map(r=>r.id),['local-0'])
  a.command('stop');await flush()
  assert.equal(s.lane.available(),false)
})

test('idle-looking packets do not restart before a held primary final resolves',async t=>{
  const s=fixture(t)
  let release
  const pending=new Promise(r=>{release=r})
  const a=s.wire({primary:mode=>mode==='final'?pending:null})
  await a.feed(5)
  s.worker().answer({id:1,text:'第一句提示'})
  await flush();await a.feed(4);await a.feed(6,0)
  assert.ok(a.methods.includes('final'))
  await a.feed(60,0)
  assert.equal(s.children.length,1)
  assert.ok(!a.output.some(e=>e.final))
  release({text:'常规定稿'});await flush()
  await a.feed(11,0)
  assert.equal(s.children.length,2)
  await a.feed(1)
  assert.equal(s.worker().killed,1)
  s.worker().answer(ready)
  assert.equal(s.lane.available(),false)
  assert.equal(a.output.filter(e=>e.final).length,1)
})

for(const operation of ['stop','socket','account','alias'])test('service invalidates late results on '+operation,async t=>{
  const s=fixture(t),a=s.wire()
  await a.feed(5)
  if(operation==='stop')a.command('stop')
  if(operation==='socket')a.client.close()
  if(operation==='account')s.allow(false)
  if(operation==='alias')a.command('context:'+JSON.stringify({hints:'合成新词'}))
  s.worker().answer({id:1,text:'private'})
  await flush()
  assert.ok(!a.output.some(e=>e.partial))
  assert.ok(!a.output.some(e=>JSON.stringify(e).includes('private')))
  if(operation!=='alias')assert.equal(s.lane.available(),false)
})

test('the first primary fallback starts only after the speculative reader yields',async t=>{
  const s=fixture(t)
  const first=s.worker()
  const observed=[]
  const a=s.wire({primary:mode=>{observed.push([mode,first.killed])}})
  await a.feed(5)
  first.answer({id:1,text:'备选开场'})
  await flush()
  await a.feed(4)
  assert.equal(first.sent.length,2)
  await a.feed(15)
  s.advance(100);await flush()
  assert.equal(first.killed,0)
  await a.feed(1)
  assert.deepEqual(observed,[['draft',1]])
  first.answer({id:2,text:'private'})
  await flush()
  assert.equal(a.output.filter(x=>x.partial==='常规临时稿').length,1)
  assert.ok(!a.output.some(x=>JSON.stringify(x).includes('private')))
})

test('a pending vocabulary read cannot wait alongside a fresh primary request',async t=>{
  const s=fixture(t)
  const first=s.worker()
  const observed=[]
  const a=s.wire({primary:mode=>{observed.push([mode,first.killed])}})
  await a.feed(5)
  first.answer({id:1,text:'备选开场'})
  await flush();await a.feed(4)
  a.command('context:'+JSON.stringify({hints:'合成新材料'}))
  await flush();await a.feed(8)
  assert.deepEqual(observed,[['draft',1]])
  first.answer({id:2,text:'private'})
  await flush()
  assert.ok(!a.output.some(x=>JSON.stringify(x).includes('private')))
})
