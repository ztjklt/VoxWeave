import test from 'node:test'
import assert from 'node:assert/strict'
import { fencedWrite, shareArchive } from '../src/archiveFence.js'

const turn = () => new Promise(done => setImmediate(done))
function latch() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { resolve, promise }
}

// In the native shell, aborting a queued writer did not wake other queued
// readers while an original share remained held. Do not pump on abort.
function channel() {
  const held = new Set(), pending = [], grants = [], attempts = []
  const shape = ({name,mode})=>({name,mode})
  function pump() {
    for (const item of [...pending]) {
      const conflict = other => other.name === item.name &&
        (item.mode === 'exclusive' || other.mode === 'exclusive')
      if ([...held].some(conflict) || pending.slice(0, pending.indexOf(item)).some(conflict)) continue
      pending.splice(pending.indexOf(item), 1)
      held.add(item)
      grants.push(shape(item))
      Promise.resolve().then(() => item.run(shape(item))).finally(() => {
        held.delete(item)
        pump()
      }).then(item.resolve, item.reject)
    }
  }
  const api = {
    query: async () => ({ held:[...held].map(shape), pending:pending.map(shape) }),
    request(name, {mode,signal,ifAvailable}, run) {
      attempts.push({ mode, ifAvailable })
      if (ifAvailable && signal) throw Error('incompatible')
      if (ifAvailable && [...held,...pending].some(other=>other.name===name&&other.mode==='exclusive'))
        return Promise.resolve().then(()=>run(null))
      return new Promise((resolve,reject)=>{
        const item={name,mode,run,resolve,reject}
        pending.push(item)
        signal?.addEventListener('abort',()=>{
          const n = pending.indexOf(item)
          if (n<0) return
          pending.splice(n,1)
          reject(signal.reason)
        },{once:true})
        pump()
      })
    },
  }
  return {api,attempts,grants}
}

function diagnostic(t) {
  t.mock.timers.enable({apis:['setTimeout']})
  const {api,attempts,grants}=channel()
  const updates=[],readers=[]
  let commits=0
  const open=(id,prepare)=> {
    const monitor=shareArchive(api,'x',{
      prepare, resume:()=>updates.push('read-'+id), unavailable:()=>updates.push('error-'+id),
    })
    readers.push(monitor)
    return monitor
  }
  const write=()=>fencedWrite(api,'x',()=>readers.forEach(reader=>reader.wake()),()=>++commits)
  const advance=async (n=200)=>{ t.mock.timers.tick(n);await turn() }
  return {api,attempts,grants,updates,open,advance,write,commits:()=>commits}
}

test('撤销独占申请不会主动唤醒排队读者，两位讲者均可安全重读，迟到的确认不能恢复下一次',async t=>{
  const {api,attempts,open,advance,write,updates,commits}=diagnostic(t)
  const first=latch(),next=latch(),signals=[]
  const a=open('a',async()=>true)
  const b=open('b',async signal=>{signals.push(signal);return signals.length===1?first.promise:next.promise})
  assert.deepEqual(await Promise.all([a.ready,b.ready]),[true,true])
  const failed=assert.rejects(write(),{name:'ArchiveError'})
  await turn()
  assert.equal(commits(),0)
  const c=open('c',async()=>true)
  let admitted=false
  c.ready.then(v=>{admitted=v})
  for (let k=0;k<8;k++) await advance()
  assert(!admitted)
  assert(!signals[0].aborted)
  assert.deepEqual(updates,[])
  assert.deepEqual((await api.query()).pending.map(p=>p.mode),['exclusive'])
  assert(attempts.filter(a=>a.mode==='shared').every(a=>a.ifAvailable))
  await advance()
  await failed
  await advance()
  assert.equal(commits(),0)
  assert(signals[0].aborted)
  assert(admitted)
  assert.deepEqual(updates.sort(),['read-a','read-b'])
  assert.equal((await api.query()).held.length,3)
  const retry=write()
  await turn()
  first.resolve()
  await advance()
  assert.equal(commits(),0)
  assert.equal(signals.length,2)
  next.resolve()
  await retry
  await advance()
  assert.equal(commits(),1)
  assert.equal((await api.query()).held.length,3)
  a.close();b.close();c.close();await turn()
  assert.deepEqual(await api.query(),{held:[],pending:[]})
})

test('两个写者先后失去回执，第一位超时不能令第二位取得写权',async t=>{
  const {api,open,advance,write,commits,updates}=diagnostic(t)
  const a=open('a',async()=>{throw Error('missed')})
  await a.ready
  const first=assert.rejects(write(),{name:'ArchiveError'})
  await turn();await advance(800)
  const other=assert.rejects(write(),{name:'ArchiveError'})
  await turn();await advance(1010);await first
  assert.equal(commits(),0)
  assert.deepEqual(updates,[])
  assert.equal((await api.query()).held.length,1)
  assert.equal((await api.query()).pending.length,1)
  await advance(800);await other;await advance()
  assert.equal(commits(),0)
  assert.deepEqual(updates,['read-a'])
  a.close();await turn()
  assert.deepEqual(await api.query(),{held:[],pending:[]})
})

test('停在清屏期间关窗，既不能解锁等候中的写入，也不能在解除后重开发布',async t=>{
  const {api,open,advance,write,commits,updates}=diagnostic(t)
  const a=open('a',async()=>{throw Error('disconnected')})
  await a.ready
  const first=assert.rejects(write(),{name:'ArchiveError'})
  await turn()
  a.close()
  await advance(500)
  const b=open('b',async()=>true)
  b.close()
  assert.equal(await b.ready,false)
  assert.equal((await api.query()).held.length,1)
  await advance(1400);await first;await advance()
  assert.equal(commits(),0)
  assert.deepEqual(updates,[])
  assert.deepEqual(await api.query(),{held:[],pending:[]})
})

test('锁入口返回错误模式、错误名字或缺失凭据均保持关闭',async()=>{
  for(const wrong of [undefined,{mode:'exclusive',name:'zhiyu-archive-write/x'},{name:'other',mode:'shared'}]){
    let unavailable=0
    const m=shareArchive({request:async (_name,_opts,fn)=>fn(wrong)},'x',{
      unavailable:()=>unavailable++,resume:()=>assert.fail(),prepare:()=>assert.fail()})
    assert.equal(await m.ready,false)
    assert.equal(unavailable,1)
    m.close()
  }
})
