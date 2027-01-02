import assert from 'node:assert/strict'
import test from 'node:test'
import { fieldController } from '../src/fieldCamera.js'
import { fieldVisit } from '../src/fieldBookmark.js'
import { layoutField } from '../src/fieldLayout.js'

test('分栏与完整切换只换取景，不加历史、不改坐标、不让只读端主动切换',t=>{
  let id=0
  const globals={
    ResizeObserver:class {observe(){}disconnect(){}},
    requestAnimationFrame:()=>++id,cancelAnimationFrame:()=>{},
  }
  for(const [name,fn] of Object.entries(globals)){
    const before=globalThis[name]
    globalThis[name]=fn
    t.after(()=>{ if(before) globalThis[name]=before; else delete globalThis[name] })
  }
  const world=layoutField({
    engineVersion:2,revision:1,activeId:'z0',links:[],
    branches:Array.from({length:12},(_,i)=>({id:'b'+i,label:'活动'+i,
      groups:[{items:[{id:'z'+i,text:'会场位置已确认',role:'claim'}]}]}))
  })
  const positions=()=>world.nodes.map(n=>[n.id,n.x,n.y])
  const start=positions()
  for(const interactive of [true,false]){
    const root={clientWidth:1280,clientHeight:720,style:{},classList:{add(){},remove(){}},
      addEventListener(){},removeEventListener(){}}
    const layer={classList:{toggle(){}},style:{setProperty(){}},dataset:{},querySelectorAll:()=>[]}
    const api=fieldController(root,layer,{}, {interactive,onChange:()=>{},
      overviewBounds:w=>({...w.extent,w:w.extent.w*3})})
    try{
      api.update(world,{focusId:'z1'},false)
      assert.equal(api.fitDuringReview(), undefined)
      assert.equal(api.current.mode.focusId, 'z1')
      api.fit()
      assert.deepEqual(api.current.mode,{fit:true})
      api.switchOverview()
      if(interactive){
        assert.deepEqual(api.current.mode,{fit:true,overview:'complete'})
        api.switchOverview()
        assert.deepEqual(api.current.mode,{fit:true})
        assert.equal(api.back(),true)
        assert.equal(api.current.mode.focusId,'z1')
        api.switchOverview()
        assert.equal(api.current.mode.focusId,'z1')
      }else assert.deepEqual(api.current.mode,{fit:true})
      assert.deepEqual(positions(),start)
      api.update({ ...world, narration:true },null,false)
      const automatic = api.fitDuringReview()
      if (interactive) {
        assert.equal(api.current.mode,automatic)
        assert.deepEqual(automatic,{ fit:true })
        assert.equal(api.fitDuringReview(),undefined)
        api.follow()
        assert.equal(api.current.mode,null)
      } else assert.equal(automatic,undefined)
    } finally {api.destroy()}
  }
})
test('分段记忆只保留明确的完整画布选择，不复用任意模式和旧内容',()=>{
  const projection={sessionId:'sample',publicIds:new Map([['t1','v1']])}
  const graph={engineVersion:2,placements:{v1:{x:42,y:44,side:1}},branches:[{id:'v1',groups:[]}]}
  const use=overview=>fieldVisit({projection,graph,view:{fit:true,overview,privateText:'未公开'}}).view
  assert.deepEqual(use('complete'),{fit:true,overview:'complete'})
  for(const value of [true,{},'unknown','reading',null,undefined])assert.deepEqual(use(value),{fit:true})
})
