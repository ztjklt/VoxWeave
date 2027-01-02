import test from 'node:test'
import assert from 'node:assert/strict'
import { channel } from 'node:diagnostics_channel'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { createPreviewLane } from '../server/previewLane.js'

function setup(t) {
  const events=[],children=[],sessions=[],timers=new Map()
  let now=1000,denyStart=false,ok=true,blocked=false
  const before=Object.getOwnPropertyDescriptor(globalThis,'performance')
  const schedule=globalThis.setTimeout,cancel=globalThis.clearTimeout
  const monitor=channel('zhiyu.speech.preview.status'),sink=v=>events.push(v)
  monitor.subscribe(sink)
  Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now}})
  globalThis.setTimeout=(fn,ms)=>{
    const token={fn,at:now+ms}
    timers.set(token,true)
    return token
  }
  globalThis.clearTimeout=t=>timers.delete(t)
  function advance(ms,pause=false){
    const end=now+ms
    if(!pause)for(let i=0;i<500;i++){
      const due=[...timers.keys()].sort((a,b)=>a.at-b.at)[0]
      if(!due||due.at>end)break
      timers.delete(due);now=Math.max(now,due.at);due.fn()
    }
    now=end
  }
  function launch(){
    if(denyStart)throw Error('sensitive-mock')
    const child=Object.assign(new EventEmitter(),{
      stdin:new PassThrough(),stdout:new PassThrough(),exited:false,
      reply(id,text){this.stdout.write(JSON.stringify({id,text})+'\n')},
      warm(){this.stdout.write('{"ready":true,"engine":"sense-voice"}\n')},
      kill(){this.exited=true;this.emit('exit',null,'SIGTERM');this.emit('close',null,'SIGTERM');return true},
    })
    child.stdin.resume()
    children.push(child)
    return child
  }
  function begin(){
    const s=createPreviewLane('mock',process.cwd(),launch,{ present: () => true })
    s.watch?.(()=>ok,()=>blocked)
    sessions.push(s)
    children.at(-1).warm()
    return s
  }
  async function prior(lane){
    const req=lane.run(Buffer.alloc(4800,1))
    children.at(-1).reply(1,'合成成功')
    assert.deepEqual(await req,{text:'合成成功'})
  }
  function quiet(lane,count=10){for(let i=0;i<count;i++){advance(100);lane.observe?.(true)}}
  async function reload(lane){
    await prior(lane)
    const req=lane.run(Buffer.alloc(4800,2))
    advance(4500)
    assert.deepEqual(await req,{})
    quiet(lane)
  }
  t.after(()=>{
    for(const s of sessions)s.stop()
    monitor.unsubscribe(sink)
    Object.defineProperty(globalThis,'performance',before)
    globalThis.setTimeout=schedule
    globalThis.clearTimeout=cancel
    assert.ok(children.every(c=>c.exited))
    assert.equal(timers.size,0)
    assert.ok(!JSON.stringify(events).includes('sensitive'))
  })
  return {advance,children,events,begin,prior,quiet,reload,
    fail:()=>{denyStart=true},deny:()=>{ok=false},busy:()=>{blocked=true}}
}

test('normalization that crosses the deadline cannot release late text',async t=>{
  const w=setup(t),s=w.begin()
  await w.prior(s)
  const q=s.run(Buffer.alloc(4800,9),v=>{w.advance(4,true);return v})
  w.advance(1599)
  w.children[0].reply(2,'sensitive-mock')
  assert.deepEqual(await q,{})
  assert.ok(s.available())
  assert.equal(w.events.filter(e=>e.reason==='timeout').length,1)
})

test('a missing recovery heartbeat cannot be masked by a delayed packet',async t=>{
  const w=setup(t),s=w.begin()
  await w.reload(s)
  assert.equal(w.children.length,2)
  w.advance(310,true);s.observe(true)
  w.children[1].warm()
  assert.equal(s.available(),false)
  assert.ok(w.children[1].exited)
})

test('failed spawn gets a reason code but no exception message or retry loop',async t=>{
  const w=setup(t),s=w.begin();w.fail()
  await w.reload(s)
  w.quiet(s,60)
  assert.equal(w.children.length,1)
  assert.equal(w.events.filter(e=>e.reason==='launch').length,1)
})

test('soft recovery is a single credit, not a perpetual stall loop',async t=>{
  const w=setup(t),s=w.begin();await w.prior(s)
  let q=s.run(Buffer.alloc(4800,5))
  w.advance(1600)
  w.children[0].reply(2,'已超时')
  assert.deepEqual(await q,{})
  assert.ok(s.available())
  q=s.run(Buffer.alloc(4800,5))
  w.advance(1600)
  assert.deepEqual(await q,{})
  w.quiet(s,80)
  assert.equal(w.children.length,1)
  assert.equal(s.available(),false)
})

test('a fresh session owns a fresh credit and all old callbacks remain inert',async t=>{
  const w=setup(t),a=w.begin()
  await w.reload(a)
  const old=w.children[1]
  old.warm()
  const dropped=a.run(Buffer.alloc(4800,7))
  a.stop()
  const b=w.begin()
  assert.deepEqual(await dropped,{})
  old.reply(1,'sensitive-mock')
  old.emit('error',Error('sensitive-mock'))
  assert.ok(b.available())
  await w.reload(b)
  assert.equal(w.children.length,4)
  const next=w.children[3]
  next.warm()
  old.reply(1,'sensitive-mock')
  assert.ok(b.available())
  await w.prior(b)
  assert.equal(a.available(),false)
})

test('a grant lost during lexical cleanup suppresses publication and returns empty',async t=>{
  const w=setup(t),s=w.begin()
  const q=s.run(Buffer.alloc(4800,5),v=>{w.deny();return v})
  w.children[0].reply(1,'sensitive-mock')
  assert.deepEqual(await q,{})
  assert.equal(s.available(),false)
})

test('a resumed primary cancels even a short drain before it can accept another request',async t=>{
  const w=setup(t),s=w.begin()
  await w.prior(s)
  const q=s.run(Buffer.alloc(4800,5))
  w.advance(1600)
  assert.deepEqual(await q,{})
  w.busy()
  s.observe(false)
  w.children[0].reply(2,'sensitive-mock')
  assert.equal(s.available(),false)
  w.quiet(s,100)
  assert.equal(w.children.length,1)
})

test('late raw output at expiry does not acquire correction references after revocation',async t=>{
  const w=setup(t),s=w.begin()
  await w.prior(s)
  let calls=0
  const q=s.run(Buffer.alloc(4800,3),v=>{calls++;return v})
  w.advance(1600,true)
  w.deny()
  w.children[0].reply(2,'sensitive-mock')
  assert.deepEqual(await q,{})
  assert.equal(calls,0)
  w.quiet(s,50)
  assert.equal(w.children.length,1)
})
