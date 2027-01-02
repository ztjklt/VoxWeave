import assert from 'node:assert/strict'
import test from 'node:test'
import { backInField } from '../src/overviewBack.js'
import { fieldController, followShortcut, selectedFieldId } from '../src/fieldCamera.js'
import { layoutField } from '../src/fieldLayout.js'
import { planField } from '../src/engine/plan.js'
import { heldSection, sectionGraph, sectionIndex } from '../src/engine/longSession.js'
import { publisher, subscriber } from '../src/engine/publication.js'

const esc = { key: 'Escape', target: { closest: () => null } }
const g = { ...esc, key: 'g' }
const fit = { fit: true }
const spot = id => ({ focusId: id })

function controls(t) {
  const originals = {}
  const mounted = []
  let frame = 0
  const fake = {
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: () => ++frame,
    cancelAnimationFrame() {},
    matchMedia: () => ({ matches: false }),
  }
  for (const [key,value] of Object.entries(fake)) {
    originals[key] = globalThis[key]
    globalThis[key] = value
  }
  t.after(() => {
    try { for (const api of mounted) api.destroy() }
    finally {
      for (const [key,value] of Object.entries(originals)) {
        if (value === undefined) delete globalThis[key]
        else globalThis[key] = value
      }
    }
  })
  return (interactive = true) => {
    const changes = [], hints = []
    const root = {
      clientWidth:interactive ? 1280 : 1440, clientHeight:720, style:{}, dataset:{},
      classList:{ add(){}, remove(){} }, addEventListener(){}, removeEventListener(){},
    }
    const layer = { style:{setProperty(){}}, dataset:{}, classList:{toggle(){}}, querySelectorAll:()=>[] }
    const api = fieldController(root,layer,{}, {
      interactive, onSelect(){}, onChange:mode=>changes.push(mode),
    })
    mounted.push(api)
    const back = (e=esc,options={}) => backInField(e,api,{hint:msg=>hints.push(msg),...options})
    return { api, changes, hints, back }
  }
}

function world(revision=1, activeId='a', ids=['a','b'], sessionSection=0, aliases={}) {
  const nodes=ids.map((id,i)=>({
    id, owner:id, kind:'note', label:id, font:30, x:450*i, y:0, w:330, h:100,
  }))
  return {engineVersion:2,sessionSection,revision,activeId,aliases,nodes,wires:[],
    byId:new Map(nodes.map(n=>[n.id,n])),extent:{x:225,y:0,w:960,h:460}}
}

test('全图不选点。有明确旧点时，换控制、增补或重排均按原点返回，仍保持手动',t=>{
  const {api,back,hints}=controls(t)()
  api.update(world(),null,false)
  api.fit()
  api.switchOverview()
  api.switchOverview()
  api.fit()
  for (let i=2;i<=6;i++) api.update(world(i,null,['b','a','c']),api.current.mode,false)
  assert.equal(selectedFieldId(api.current.world,api.current.mode),null)
  assert.equal(api.current.backFocus,'a')
  assert.equal(back(),true)
  assert.deepEqual(api.current.mode,spot('a'))
  assert.equal(api.current.backFocus,undefined)
  api.update(world(7,'b'),api.current.mode,false)
  assert.equal(selectedFieldId(api.current.world,api.current.mode),'a')
  assert.ok(followShortcut(g,api.current.mode))
  assert.deepEqual(hints,[])
})

test('明确地址迁移后仍可回原点，撤回后改号复用不恢复旧内容',t=>{
  const {api,back,hints}=controls(t)()
  api.update(world(),spot('a'),false)
  api.fit()
  api.update(world(2,'b',['b','c'],0,{a:'c'}),api.current.mode,false)
  assert.ok(back())
  assert.deepEqual(api.current.mode,spot('c'))
  assert.equal(hints.length,0)
  api.fit()
  api.update(world(3,null,['b']),api.current.mode,false)
  api.update(world(4,'b',['b','c']),api.current.mode,false)
  assert.ok(back())
  assert.deepEqual(api.current.mode,fit)
  assert.equal(api.current.backFocus,undefined)
  assert.equal(hints.length,1)
  assert.match(hints[0],/G/)
})

test('多层概览每次只退一层，框选优先，深层的手动目标不受影响',t=>{
  const {api,back,hints}=controls(t)()
  api.update(world(),spot('b'),false)
  api.fit()
  api.focus('a')
  api.fit()
  api.update(world(2,null,['b']),api.current.mode,false)
  api.select()
  assert.ok(back())
  assert.equal(api.current.selecting,false)
  assert.equal(hints.length,0)
  assert.ok(back())
  assert.deepEqual(api.current.mode,fit)
  assert.equal(api.current.canBack,true)
  assert.equal(hints.length,1)
  assert.match(hints[0],/Esc/)
  assert.ok(back())
  assert.deepEqual(api.current.mode,fit)
  assert.equal(api.current.backFocus,'b')
  assert.ok(back())
  assert.deepEqual(api.current.mode,spot('b'))
  assert.equal(api.current.backFocus,undefined)
  assert.ok(back())
  assert.deepEqual(api.current.mode,fit)
  assert.equal(api.current.canBack,false)
})

test('切换控制器后旧栈不外借，空栈仍允许原舞台退场，非舞台可提示 G',t=>{
  const mount=controls(t)
  const original=mount()
  original.api.update(world(),spot('a'),false)
  original.api.fit()
  const {api,back,hints,changes}=mount()
  api.update(world(2,null,['b']),structuredClone(original.api.current.mode),false)
  api.update(world(3,'b',['b','c']),api.current.mode,false)
  assert.equal(api.current.canBack,false)
  assert.equal(back(esc,{leaveStage:true}),false)
  assert.equal(hints.length,0)
  assert.equal(back(),false)
  assert.equal(hints.length,1)
  assert.equal(changes.length,0)
  assert.deepEqual(api.current.mode,fit)
  assert.equal(original.api.current.backFocus,'a')
  api.update(world(4,'b',['b'],1),null,false)
  assert.equal(back(),false)
  assert.equal(hints.length,1)
})

test('编辑、输入法、已处理、修饰键及长按不穿透。无提示权限也能正常退栈',t=>{
  const {api,back,changes,hints}=controls(t)()
  api.update(world(),null,false)
  api.fit()
  const count=changes.length
  for (const diff of [
    ...['repeat','isComposing','defaultPrevented','altKey','metaKey','shiftKey','ctrlKey'].map(k=>({[k]:true})),
    {keyCode:229},{target:{isContentEditable:true}},{target:{closest:()=>({})}},
  ]) {
    assert.ok(back({...esc,...diff}))
    assert.equal(api.current.backFocus,'a')
    assert.equal(changes.length,count)
  }
  assert.equal(back(g),false)
  assert.equal(api.current.backFocus,'a')
  api.update(world(2,null,['b']),api.current.mode,false)
  assert.ok(back(esc,{hint:undefined}))
  assert.equal(hints.length,0)
  assert.equal(api.current.canBack,false)
  assert.deepEqual(api.current.mode,fit)
})

test('空视图不凭空取景。无活动点的手选段仍可用 G，非分段保持原行为',t=>{
  const {api,hints,back}=controls(t)()
  api.update(world(1,null,['b']),null,false)
  assert.equal(back(),false)
  assert.equal(followShortcut(g,api.current.mode || false),false)
  assert.equal(followShortcut(g,api.current.mode || true),true)
  api.update(world(2,null,['b'],null),fit,false)
  assert.equal(back(),false)
  assert.equal(backInField(esc,null),false)
  assert.equal(hints.length,0)
})

test('原来没有活动点的全图入口保留有效坐标，返回后不指定新点',t=>{
  const {api,back,hints}=controls(t)()
  api.update(world(1,null,['b']),null,false)
  const prior={...api.current.view}
  api.fit()
  api.update(world(2,'b',['b']),api.current.mode,false)
  assert.ok(back())
  assert.deepEqual(api.current.mode,prior)
  assert.equal(selectedFieldId(api.current.world,api.current.mode),null)
  assert.equal(hints.length,0)
})

test('当前点被撤下且本段已经空了，退栈不改成跟随，后来同号也不恢复',t=>{
  const {api,back,hints}=controls(t)()
  api.update(world(),spot('a'),false)
  api.fit()
  api.update(world(2,null,[]),api.current.mode,false)
  assert.equal(api.current.world.byId.size,0)
  assert.ok(back())
  assert.deepEqual(api.current.mode,fit)
  assert.equal(hints.length,1)
  api.update(world(3,'a'),api.current.mode,false)
  assert.deepEqual(api.current.mode,fit)
  assert.equal(selectedFieldId(api.current.world,api.current.mode),null)
  assert.equal(api.current.canBack,false)
})

test('切换概览后主动另选点，Escape 先回原概览样式，再回上一明确点',t=>{
  const {api,back,hints}=controls(t)()
  api.update(world(),spot('b'),false)
  api.fit()
  api.switchOverview()
  api.focus('a')
  const next=world(2,'a')
  next.byId.get('b').label='修订后的公开说明'
  api.update(next,api.current.mode,false)
  assert.ok(back())
  assert.deepEqual(api.current.mode,{fit:true,overview:'complete'})
  assert.ok(back())
  assert.deepEqual(api.current.mode,spot('b'))
  assert.equal(api.current.world.byId.get('b').label,'修订后的公开说明')
  assert.equal(hints.length,0)
})

function largeGraph(revision, activeId, remove=false) {
  const branches=Array.from({length:68},(_,i)=>({
    id:'b'+i, label:'分区'+i,
    groups:[{id:'g'+i,label:'',items:[{
      id:remove && i===3 ? 'replacement' : 'p'+i, text:'区内通道保持开放'+i,role:'claim',
    }]}],
  }))
  const graph={engineVersion:2,revision,branches,activeId,links:[]}
  const publicIds=new Map(branches.map((b,i)=>['t'+(i+1),b.id]))
  const index=sectionIndex(graph,{publicIds},[])
  return {graph,index}
}

// Use the real section and planner functions, two actual controllers and the
// in-memory show protocol. No DOM, playback, IPC, timers or external surface.
test('双端看同一段。新内容跨段不抢回，原点消失后确实退到全图，无活动点仍可按 G 回现场',t=>{
  const mount=controls(t)
  const host=mount(), screen=mount(false)
  const channel='synthetic-overview'
  const sender=publisher(), receiver=subscriber(channel,()=>0)
  assert.ok(sender.connect(channel))
  const render=(api,graph,view)=>{
    const w=layoutField(graph)
    w.sessionSection=graph.sessionSection
    w.speakerId=graph.livePointId || w.activeId
    api.update(w,view,false)
  }
  function publish(graph) {
    const view=host.api.current.mode
    const packet=structuredClone(sender.issue({type:'show',data:{infinite:{graph,view}}}))
    assert.ok(receiver.accept(packet))
    const next=packet.data.infinite
    assert.deepEqual(Object.keys(next).sort(),['graph','view'])
    render(screen.api,next.graph,next.view)
    assert.deepEqual(screen.api.current.mode,view)
    assert.equal(screen.api.current.world.sessionSection,graph.sessionSection)
    return packet
  }

  const old=largeGraph(1,'p3')
  const at=old.index.latest
  const before={number:at,anchor:old.index.pages[at].anchor}
  const first=sectionGraph(old.graph,old.index,at)
  const policy={sessionId:'one-room'}
  let plan=planField(first,null,null,policy,0)
  assert.equal(plan.targetId,'p3')
  render(host.api,plan.graph,null)
  host.api.fit()
  const initialPacket=publish(plan.graph)
  assert.deepEqual(screen.api.current.mode,fit)
  assert.equal(host.api.current.backFocus,'p3')

  // While the previous point still exists, a new live section alone is
  // insufficient to empty the planned target. Only then take away that point.
  const incoming=largeGraph(2,'p66')
  assert.notEqual(incoming.index.latest,at)
  function advance(data,now) {
    const held=heldSection(data.graph,data.index,before,undefined)
    assert.equal(held,at)
    const part=sectionGraph(data.graph,data.index,held)
    assert.ok(part.activeId)
    plan=planField(part,plan,null,{...policy,manual:true},now)
    render(host.api,plan.graph,host.api.current.mode)
    publish(plan.graph)
    assert.deepEqual(host.api.current.mode,fit)
    assert.deepEqual(screen.api.current.mode,fit)
  }
  advance(incoming,50)
  assert.equal(plan.targetId,'p3')
  const amended=largeGraph(3,'p66',true)
  advance(amended,100)
  assert.equal(plan.targetId,null)
  assert.equal(host.api.current.world.byId.has('p3'),false)
  assert.equal(host.api.current.backFocus,undefined)
  assert.ok(host.back())
  assert.equal(host.hints.length,1)
  const heldPacket=publish(plan.graph)
  assert.deepEqual(heldPacket.data.infinite.view,fit)
  assert.equal(screen.hints.length,0)
  assert.equal(screen.changes.length,0)
  assert.equal(receiver.accept(initialPacket),false)
  const latest=largeGraph(4,'p67',true)
  advance(latest,100000)
  assert.equal(plan.targetId,null)
  for (const {api} of [host,screen])
    assert.equal(selectedFieldId(api.current.world,api.current.mode),null)

  // Supply the actual user command separately. No selected ID is needed.
  assert.ok(followShortcut(g,host.api.current.mode))
  host.api.follow()
  assert.equal(host.changes.at(-1),null)
  const live=sectionGraph(latest.graph,latest.index,latest.index.latest)
  plan=planField(live,plan,null,policy,100010)
  assert.equal(plan.targetId,'p67')
  render(host.api,plan.graph,null)
  publish(plan.graph)
  for (const {api} of [host,screen]) {
    assert.equal(api.current.mode,null)
    assert.equal(api.current.world.sessionSection,latest.index.latest)
    assert.equal(selectedFieldId(api.current.world,api.current.mode),'p67')
  }
  assert.equal(receiver.accept(heldPacket),false)
  assert.equal(screen.changes.length,0)
})
