import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { setImmediate as tick } from 'node:timers/promises'
import { runInNewContext } from 'node:vm'
import { createLocalPreview, localNonSpeech } from '../server/local.js'
import { createPreviewLane } from '../server/previewLane.js'
import { connectSpeech, phraseWindow } from '../server/speech.js'
import { restrictedReading, speechHints, vocabularyBook } from '../server/speechPrivacy.js'
import { explicitRemoval, noRecord } from '../src/withdrawal.js'
import { creditLine } from '../src/terms.js'

// Pure synthetic, amplitude-modulated PCM, never opened as media.
const voice = Buffer.alloc(4800)
for (let i = 0; i < 2400; i++)
  voice.writeInt16LE((i % 57 - 28) * (110 + (i % 151)), 2 * i)
const quiet = Buffer.alloc(4800)
const cue = '以下备注不要记录。'
const plain = '主通道收到的普通发言。'
const alias = '记录=纪鹿'
const beforeCorrection = '以下备注不要纪鹿。'

// Import the exact factory body with eligibility and launcher supplied in
// memory. Its real Python launch path is not in this context. The real
// previewLane, parser, timers, localNonSpeech and language rules are used.
function factoryLane(t) {
  let child, id, sent = 0, terminated = 0
  function launch(){
    child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(), stdout: new PassThrough(),
      kill() {
        terminated++
        this.emit('exit', null, 'SIGTERM')
        this.emit('close', null, 'SIGTERM')
        return true
      },
    })
    child.stdin.on('data', packet => {
      const request = JSON.parse(packet)
      assert.deepEqual(Object.keys(request).sort(), ['audio', 'id'])
      id = request.id
      sent++
    })
    return child
  }
  const lane = runInNewContext('(' + createLocalPreview.toString() + ')()', {
    Buffer, Promise, backgroundReviewSupported: () => true, existsSync: () => true,
    python: 'not-executable', root: process.cwd(),
    createPreviewLane: (bin, root) => createPreviewLane(bin, root, launch, { present: () => true }),
    localNonSpeech, creditLine, restrictedReading, explicitRemoval, noRecord,
  })
  assert(lane && child)
  t.after(() => lane.stop())
  const write = msg => child.stdout.write(JSON.stringify(msg) + '\n')
  write({ready:true, engine:'sense-voice'})
  return { lane, reply: text => {assert.ok(id); write({id,text})},
    count: () => sent, killed: () => terminated }
}

function session(t, lane, primary = () => ({text:plain})) {
  const client = new EventEmitter(), events = [], calls = []
  let active = true
  client.readyState = 1
  client.send = json => events.push(JSON.parse(json))
  client.close = () => {
    if (client.readyState !== 1) return
    client.readyState = 3
    client.emit('close')
  }
  t.after(client.close)
  const provider = 'whisper-speakers'
  connectSpeech(client, {}, provider, '', undefined, {
    preview:true, rehearsal:true, review:false,
    accountActive: () => active, previewWorker:lane,
    worker(_h, _separate, ready) {
      ready()
      return { stop(){}, setContext(){},
        async run(_pcm, mode, prior, _hint, gap) {
          calls.push({mode,prior,gap})
          return mode==='final' ? primary() : {text:'主识别的临时结果'}
        } }
    },
  })
  const send = s => client.emit('message',Buffer.from(s),false)
  const feed = async (data,n) => {
    for(let j=0;j<n;j++)client.emit('message',data,true)
    await tick()
  }
  return { calls, events, speak:()=>feed(voice,7), cut:()=>feed(quiet,phraseWindow(provider,true)[0]),
    context: custom=>send('context:'+JSON.stringify({hints:'',custom})),
    stop:async()=>{send('stop');await tick()},
    revoke:()=>{active=false},
    finals:()=>events.filter(e=>typeof e.final==='string'),
    partials:()=>events.filter(e=>e.partial),
  }
}
function protectedTurn(s) {
  assert.equal(s.finals().length,1,'one final')
  assert.equal(s.finals()[0].private,true,'restriction reached final')
  assert.equal(s.finals()[0].final,'','no recording')
  assert.equal(s.partials().length,0,'no draft disclosure')
  for(const word of [cue,plain,beforeCorrection])
    assert.equal(JSON.stringify(s.events).includes(word),false,'no private content in outgoing events')
}
test('factory: a timely raw restriction survives a sealed turn without disclosure',async t=>{
  assert(restrictedReading(cue) && noRecord.test(cue))
  const p=factoryLane(t), s=session(t,p.lane)
  await s.speak()
  await s.cut()
  assert.equal(p.count(),1)
  assert.equal(s.calls.filter(x=>x.mode==='final').length,1)
  assert.equal(s.finals().length,0)
  p.reply(cue)
  await tick()
  protectedTurn(s)
})
for(const reset of [false,true])test('factory: a correction can introduce a restriction, reset='+reset,async t=>{
  assert.equal(speechHints(alias),alias)
  assert.equal(restrictedReading(beforeCorrection),false)
  assert.equal(vocabularyBook({custom:alias}).correct(beforeCorrection),cue)
  const p=factoryLane(t),s=session(t,p.lane)
  s.context(alias)
  await s.speak()
  p.reply(beforeCorrection)
  if(reset){s.context('');s.context(alias)}
  await tick()
  await s.cut()
  protectedTurn(s)
})
for(const hidden of [true,false])test('factory: reply in flight over vocabulary revoke and re-add, restricted='+hidden,async t=>{
  const p=factoryLane(t),s=session(t,p.lane)
  s.context(alias)
  await s.speak()
  s.context('')
  s.context(alias)
  p.reply(hidden ? cue : beforeCorrection)
  await tick()
  await s.cut()
  if(hidden) protectedTurn(s)
  else {
    assert.equal(s.partials().length,0)
    assert.equal(s.finals()[0]?.final,plain)
  }
  await s.speak()
  assert.equal(p.count(),2)
  p.reply('另一次发言可以正常显示。')
  await tick()
  await s.cut()
  assert.equal(s.finals()[1]?.final,plain)
  assert.equal(s.partials().at(-1)?.id,'local-1')
  assert(!s.calls.some(x=>x.prior || x.gap))
})
test('factory: an already normalized stale guess cannot surface after re-adding terms',async t=>{
  const p=factoryLane(t),s=session(t,p.lane)
  s.context('柔光=揉光')
  await s.speak()
  p.reply('这次调整揉光照明设备的亮度和角度。')
  s.context('')
  s.context('柔光=揉光')
  await tick()
  await s.cut()
  assert.equal(s.partials().length,0)
  assert.equal(s.finals()[0]?.final,plain)
  assert(!s.calls.some(x=>x.prior || x.gap))
})
test('factory: a repeated watch, lost grant and old output cannot leak across sessions',async t=>{
  const p=factoryLane(t)
  assert.equal(p.lane.available(),false)
  let permitted=true
  p.lane.watch(()=>true,()=>false)
  p.lane.watch(()=>permitted,()=>false)
  let calls=0
  const answer=p.lane.run(voice,text=>{calls++;return text})
  permitted=false
  p.reply(cue)
  assert.deepEqual(Object.keys(await answer),[])
  assert.equal(calls,0)
  assert.equal(p.killed(),1)
  assert.equal(p.lane.available(),false)
})

for(const at of [1,6])test('service: readiness exception at call '+at+' yields to the normal queue',async t=>{
  let probes=0,stops=0
  const lane={
    available(){if(++probes===at)throw Error('availability fault');return true},
    run(){return {}},stop(){stops++},
  }
  const s=session(t,lane)
  await s.speak()
  await s.cut()
  await s.stop()
  assert.equal(stops,1)
  assert.ok(s.calls.some(x=>x.mode==='draft'))
  assert.equal(s.finals()[0]?.final,plain)
  assert.equal(s.events.at(-1).end,true)
})

for(const fault of ['stop','observe','invalidate','beforePrimary'])test('service: a pending read is released even if '+fault+' fails',async t=>{
  let stopped=0, pending, read=false, fired=false
  const lane={
    available(){return !read},
    run(){read=true;return new Promise(resolve=>{pending=resolve})},
    stop(){stopped++;if(fault==='stop')throw Error('stop fault')},
    [fault==='stop'?'unused':fault](){
      if(read){fired=true;throw Error('hook fault')}
    },
  }
  t.after(()=>pending?.({}))
  const s=session(t,lane)
  await s.speak()
  assert(read)
  if(fault==='invalidate')s.context('标记')
  await s.cut()
  await s.stop()
  if(fault!=='stop')assert(fired)
  assert.equal(stopped,1)
  assert.equal(s.finals()[0]?.final,plain,'primary completed')
  assert.equal(s.events.at(-1).end,true,'all jobs released')
  pending({text:'此回复已无效'})
  await tick()
  assert.equal(s.partials().length,0)
  assert.equal(s.finals().length,1)
})

for (const normalized of [false,true]) test('factory: stop in the handoff gap, corrected='+normalized,async t=>{
  const p=factoryLane(t),s=session(t,p.lane)
  s.context(alias)
  await s.speak()
  p.reply(normalized ? beforeCorrection : cue)
  await s.stop()
  protectedTurn(s)
  assert.equal(s.events.at(-1).end,true)
})

for(const hidden of [true,false])test('factory: closed turn waiting on a vocabulary reset, restricted='+hidden,async t=>{
  const p=factoryLane(t),s=session(t,p.lane)
  s.context(alias)
  await s.speak()
  await s.cut()
  assert.equal(s.finals().length,0)
  s.context('')
  s.context(alias)
  await tick()
  assert.equal(s.finals().length,0,'the in-flight answer still has its original deadline')
  p.reply(hidden?cue:beforeCorrection)
  await tick()
  if(hidden)protectedTurn(s)
  else {
    assert.equal(s.partials().length,0)
    assert.equal(s.finals()[0]?.final,plain)
  }
  await s.speak()
  p.reply('另一句仍然独立。')
  await tick()
  await s.cut()
  assert.equal(s.finals()[1]?.final,plain)
  assert.equal(s.partials().at(-1)?.id,'local-1')
})

test('factory: revoke then yield to a new primary without waiting for an obsolete correction',async t=>{
  const p=factoryLane(t),s=session(t,p.lane)
  s.context(alias)
  await s.speak()
  s.context('')
  s.context(alias)
  await tick()
  await s.speak()
  assert.equal(p.killed(),1)
  assert(s.calls.some(x=>x.mode==='draft' && !x.prior && !x.gap))
  p.reply(beforeCorrection)
  await s.cut()
  assert.equal(s.finals()[0]?.final,plain)
  assert(!JSON.stringify(s.events).includes(beforeCorrection))
})

test('factory: private without a recording ban still blocks a conflicting public final',async t=>{
  const privateText='这个环节不公开。'
  assert(restrictedReading(privateText) && !noRecord.test(privateText))
  const p=factoryLane(t),s=session(t,p.lane)
  await s.speak()
  p.reply(privateText)
  await tick()
  await s.cut()
  assert.equal(s.finals()[0]?.private,true)
  assert.equal(s.finals()[0]?.final,'')
  assert.equal(s.partials().length,0)
  assert(!JSON.stringify(s.events).includes(privateText))
})

test('service: a rejected request drops only the speculative job',async t=>{
  let stopped=0
  const lane={available:()=>true,async run(){throw Error('read fault')},stop(){stopped++}}
  const s=session(t,lane)
  await s.speak()
  await s.cut()
  await s.speak()
  await s.stop()
  assert.equal(stopped,1)
  assert.equal(s.finals().length,2)
  assert(s.calls.some(x=>x.mode==='draft'))
  assert.equal(s.events.at(-1).end,true)
})

test('lane: a missing file cannot trigger launch',()=>{
  let starts=0
  for(const at of [1,2,3]){
    let calls=0
    const result=createPreviewLane('not-executable',process.cwd(),()=>{starts++},{present:()=>++calls!==at})
    assert.equal(result,undefined)
    assert.equal(calls,at)
  }
  assert.equal(starts,0)
})

test('factory: no raw restrictive string or corrected spelling is returned as lane metadata',async t=>{
  const p=factoryLane(t)
  p.lane.watch(()=>true,()=>false)
  for(const raw of [cue,beforeCorrection]){
    let calls=0
    const answer=p.lane.run(voice,()=>{calls++;return cue})
    p.reply(raw)
    const result=await answer
    assert.equal(calls,raw===cue?0:1)
    assert.equal(JSON.stringify(result).includes(raw),false)
    assert.equal(JSON.stringify(result).includes(cue),false)
    assert.equal(result.withheld,true)
  }
})

function clock(t) {
  let now=0
  t.mock.timers.enable({apis:['setTimeout']})
  t.mock.method(performance,'now',()=>now)
  return delta=>{now+=delta;t.mock.timers.tick(delta)}
}

test('factory: repeated resets do not extend a sealed turn beyond 1600 ms',async t=>{
  const advance=clock(t)
  const p=factoryLane(t),s=session(t,p.lane)
  s.context(alias)
  await s.speak()
  await s.cut()
  advance(760)
  s.context('')
  advance(839)
  s.context(alias)
  await tick()
  assert.equal(s.finals().length,0)
  advance(1)
  await tick()
  assert.equal(s.finals().length,1)
  assert.equal(s.finals()[0].final,plain)
  assert.equal(p.killed(),1)
  p.reply(cue)
  await s.speak()
  await s.stop()
  assert.equal(s.finals().length,2)
  assert.equal(s.finals()[1]?.final,plain)
  assert.equal(s.events.at(-1).end,true)
})

test('factory: a late answer yields to primary, never seeds its witness or triggers replay',async t=>{
  const advance=clock(t)
  const p=factoryLane(t),s=session(t,p.lane)
  await s.speak()
  p.reply('一段较长的临时描述不能被用于校订别的语句。')
  await tick()
  await s.speak()
  assert.equal(p.count(),2)
  advance(1600)
  await tick()
  assert.equal(p.killed(),0,'soft grace')
  await s.cut()
  assert.equal(p.killed(),1,'primary preempted drain')
  p.reply(cue)
  assert.equal(s.finals()[0]?.final,plain)
  assert(!s.calls.some(c=>c.prior||c.gap))
  advance(30000)
  await tick()
  assert.equal(p.count(),2)
  await s.stop()
  assert.equal(s.events.at(-1).end,true)
})

test('factory: discard on grant loss cannot invoke old spelling or deliver a late result',async t=>{
  const p=factoryLane(t)
  let active=true,reports=0,spelling=0
  p.lane.watch(()=>active,()=>false)
  const reply=p.lane.run(voice,x=>{spelling++;return x})
  p.lane.invalidate(()=>reports++,true)
  active=false
  p.reply(cue)
  await reply
  assert.equal(p.killed(),1)
  assert.equal(reports,0)
  assert.equal(spelling,0)
  assert.equal(p.lane.available(),false)
})

test('service: an obsolete request cannot hold later serial turns when the observer fails',async t=>{
  let release,observed=false
  const lane={
    available(){return true},
    run(){return new Promise(resolve=>{release=resolve})},
    observe(){if(release){observed=true;throw Error('observer fault')}},
    stop(){},
  }
  t.after(()=>release?.({}))
  const s=session(t,lane)
  await s.speak()
  await s.cut()
  assert(observed)
  assert.equal(s.finals()[0]?.final,plain)
  await s.speak()
  await s.cut()
  assert.deepEqual(s.finals().map(x=>x.id),['local-0','local-1'])
  release({text:cue})
  await s.stop()
  assert.equal(s.finals().length,2)
  assert.equal(s.events.at(-1).end,true)
  assert(!JSON.stringify(s.events).includes(cue))
})

// A replacement adapter may supply only an answer or provide a stronger
// original reading separately. It cannot authorize revived vocabulary.
for(const source of ['text','heard','both','neither'])test('service: stale receipt using '+source,async t=>{
  let release, invalidated=0
  const lane={
    available(){return true},stop(){},invalidate(){invalidated++},
    run(_pcm,correct){
      if(source==='both')correct('这是一句普通的输入。')
      return new Promise(resolve=>{release=resolve})
    },
  }
  const s=session(t,lane)
  s.context(alias)
  await s.speak()
  invalidated=0
  s.context('')
  s.context(alias)
  assert.equal(invalidated,2)
  release({text:source==='text'?cue:beforeCorrection,
    ...(['heard','both'].includes(source)?{heard:cue}:{})})
  await tick()
  await s.cut()
  if(source==='neither'){
    assert.equal(s.partials().length,0)
    assert.equal(s.finals()[0]?.final,plain)
  }else protectedTurn(s)
})

test('factory: once restricted, later neutral drafts cannot reopen the same turn',async t=>{
  const p=factoryLane(t),s=session(t,p.lane)
  await s.speak()
  p.reply(cue)
  await tick()
  await s.speak()
  assert.equal(p.count(),2)
  p.reply('后半句表面上没有披露限制。')
  await tick()
  await s.cut()
  protectedTurn(s)
})
