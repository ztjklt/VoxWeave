import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EventEmitter, once } from 'node:events'
import { setImmediate as step } from 'node:timers/promises'
import { projectionReview } from '../src/projectionReview.js'
import { coverMapRoom } from '../src/mapCover.js'
import { connectSpeech, phraseWindow } from '../server/speech.js'

const paint = {requestAnimationFrame:cb=>setImmediate(cb),cancelAnimationFrame:clearImmediate}
const peer = (challenge,version) => ({type:'show',challenge,version,data:{blackout:true}})
const reply = ({challenge,version,cover}) => ({type:'covered',challenge,version,cover})

test('投影和手机都确认清空前不能解除，重连和旧票据不能代替当前核对', async()=>{
  const gate=projectionReview()
  const audience=[],map=[],states=[]
  const room={ready:true,expiresAt:Date.now()+30000,version:2,ws:{readyState:1,send:raw=>map.push(JSON.parse(raw))}}
  const mask=ticket=>{
    states.push(ticket)
    const packet=peer('projector',21)
    gate.stamp(packet)
    audience.push(packet)
  }
  const run=()=>gate.pause({mask,win:paint,changed:t=>states.push(t),present:true,
    resend:()=>assert.fail('已有带戳消息'),
    guard:(signal,begin,finish)=>coverMapRoom(room,signal,begin,()=>assert.fail(),globalThis,finish)})
  const first=run()
  assert.ok(gate.blocked())
  assert.equal(states[0].state,'checking')
  assert.equal(gate.allow(states[0]),false)
  assert.equal(gate.accept({...reply(audience[0]),challenge:'old'}),false)
  assert.equal(gate.accept(reply(audience[0])),true)
  assert.equal(map[0].type,'blackout')
  await step()
  assert.equal(gate.allow(states.at(-1)),false)
  const mobile = m=>room.cover.accept({cover:m.cover,version:m.version,total:1,confirmed:1,complete:true})
  mobile(map[0])
  await first
  const offered=states.at(-1)
  assert.equal(offered.state,'ready')
  assert.equal(gate.allow({...offered}),false)
  const later=run()
  assert.equal(gate.allow(offered),false)
  assert.equal(gate.accept(reply(audience[0])),false)
  gate.accept(reply(audience[1]))
  mobile(map[1])
  await later
  assert.ok(gate.blocked())
  assert.ok(gate.allow(states.at(-1)))
  assert.equal(gate.blocked(),false)
  assert.equal(gate.allow(states.at(-1)),false)
})

test('清空失败继续暂停，未连接的端口不等待虚构回执，退出后不接受迟到结果',async()=>{
  const gate=projectionReview(25)
  const states=[]
  const task={mask:ticket=>states.push(ticket),present:false,win:paint,changed:t=>states.push(t)}
  const resend=()=>gate.stamp(peer('sub',9))
  await gate.pause({...task,resend})
  assert.equal(states.at(-1).state,'unconfirmed')
  assert.equal(gate.allow(states.at(-1)),false)
  assert.ok(gate.blocked())
  const pending=gate.pause({...task,resend})
  gate.reset()
  const length=states.length
  await pending
  assert.equal(states.length,length)
  assert.equal(gate.blocked(),false)
  await gate.pause({...task,resend:()=>{}})
  assert.ok(gate.allow(states.at(-1)))
  await gate.pause({...task,resend,guard:()=>Promise.reject(new Error('同时校对'))})
  assert.equal(states.at(-1).state,'unconfirmed')
  assert.equal(gate.allow(states.at(-1)),false)
})

async function listen(t,readings) {
  const out=[]
  const client=new EventEmitter()
  client.readyState=1
  client.send=data=>out.push(JSON.parse(data))
  client.close=()=>{ if (client.readyState===1){client.readyState=3;client.emit('close')} }
  t.after(client.close)
  const closed=once(client,'close')
  connectSpeech(client,{},'whisper','',undefined,{
    preview:true,rehearsal:true,review:false,
    worker(_hints,_speaker,ready){
      ready()
      return {stop(){},run(_pcm,mode){return mode==='final'?readings.shift():{text:''}}}
    },
  })
  for(let n=readings.length;n;n--){
    for(let i=0;i<7;i++)client.emit('message',Buffer.alloc(4800,9),true)
    await step()
    for(let i=0;i<phraseWindow('whisper',true)[0];i++)client.emit('message',Buffer.alloc(4800),true)
    await step()
  }
  client.emit('message',Buffer.from('stop'),false)
  await closed
  return out
}

test('只有涉及相邻句的争议触发临时遮挡，不把两种听写执行为指令，不把禁记内容发给客户端',async t=>{
  const rows=['上句别投。\n这句别投。','下一句不要上屏。\n下一句别投票。','上一句别投。\n请不要记录这句话。']
  const out=await listen(t,[...rows.map(gapReview=>({text:'',gapReview})),{text:'傍晚在礼堂集合。'}])
  assert.deepEqual(out.filter(x=>x.checkProjection),rows.map(()=>({checkProjection:true})))
  assert.equal(out.some(x=>x.reviewReason),false)
  assert.equal(JSON.stringify(out).includes('请不要记录这句话'),false)
  assert.equal(out.some(x=>x.screenNext || x.withdrawn || x.removal),false)
  const finals=out.filter(x=>'final' in x)
  assert.equal(finals.at(-1).final,'傍晚在礼堂集合。')
  assert.ok(finals.slice(0,-1).every(x=>!x.final))
  const clean=await listen(t,['菜园里的季节。\n花园里的季节。','下句别投票。\n下一句别投篮。','这句不投。\n这句别投。'].map(gapReview=>({text:'',gapReview})))
  assert.ok(!clean.some(x=>x.checkProjection))
})
