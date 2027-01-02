import test from 'node:test'
import assert from 'node:assert/strict'
import { photoTerm,findAutomaticPhoto } from '../src/autoPhoto.js'
import { photoAvailability,commonsAccess } from '../src/photoAvailability.js'
test('full names stay intact and alternate versions or synthetic references never become live searches',()=>{
  for(const v of ['好望角灯塔','好奇号火星车','伦敦塔桥','Mount Rainier','Mount Adams','Palace of Versailles','Tower of London','Warragamba Dam'])
    assert.equal(photoTerm('现在请看'+v+'。'),v)
  for(const v of ['渲染版跨海大桥','仿真铁塔','效果图彩虹大桥','自家院子内的铁塔','概念版天文台','纪念版灯塔','Replica Union Bridge','Model Lincoln Tower','渲染版金门大桥'])
    assert.equal(photoTerm(v),'')
})
test('a second rate limit never shortens server-requested wait and a normal response does not erase it',()=>{
  let t=1000000
  const gate=photoAvailability(()=>t)
  gate.observe(new Response('',{status:429,headers:{'Retry-After':300}}))
  gate.observe(new Response('',{status:503,headers:{'Retry-After':'30'}}))
  gate.observe(Response.json({ok:true}))
  assert.equal(gate.remaining(),300000)
  t+=301000
  assert.equal(gate.remaining(),0)
  gate.observe(new Response('',{status:429,headers:{'Retry-After':new Date(t+45000).toUTCString()}}))
  assert.equal(gate.remaining(),45000)
})
test('during Commons back-off no further paid intent is initiated',async t=>{
  // Exercise both calls on a fresh real gate without leaving a two-minute
  // cooldown on unrelated tests that run in the same process.
  const gate=photoAvailability()
  t.mock.method(commonsAccess,'observe',gate.observe)
  t.mock.method(commonsAccess,'remaining',gate.remaining)
  let billed=0
  const work = () => findAutomaticPhoto({sessionId:'talk',term:'Tower Bridge'},{
    request:async()=>{billed++; return {subject:'Tower Bridge',kind:'place',query:'Tower Bridge',exclude:[]}},
    fetcher:async()=>new Response('',{status:429}),decode:()=>null
  })
  assert.equal(await work(),null)
  assert.ok(commonsAccess.remaining()>0)
  assert.equal(await work(),null)
  assert.equal(billed,1)
})
