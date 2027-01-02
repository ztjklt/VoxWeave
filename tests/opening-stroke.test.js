import test from 'node:test'
import assert from 'node:assert/strict'
import { openingStroke } from '../src/motion/openingStroke.js'

function setup({ matches=false, captions=true, pass }={}) {
  const values=[]
  let listener, callback
  const ch={subscribe(fn){listener=fn;return ()=>{listener=null}}}
  const reduced={ matches,
    addEventListener:(_,fn)=>{callback=fn},
    removeEventListener:(_,fn)=>{if(callback===fn)callback=null},
  }
  const stop=openingStroke(captions ? ch : null, reduced, v=>values.push(v),pass)
  return { values,send:e=>listener?.(e), change:n=>{reduced.matches=n;callback?.()}, stop }
}

test('开场只按首个公开文字起一次笔，音量、代替稿与定稿中途不重播',()=>{
  const a=setup()
  for(const e of [{},{level:1},{text:' '},{text:'未展示',expires:1},{text:'正在核对',speakerReview:true},
    {text:'保密',private:true},{text:'撤回',withdrawn:true},{text:'暂停',paused:true},
    {text:'临时清空',hold:true},{text:'截断',clipped:true}])a.send(e)
  assert.deepEqual(a.values,['rest'])
  for(const e of [{text:'正在'}, {text:'正在发言'}, {text:'正在发言。', final:true}])a.send(e)
  assert.deepEqual(a.values,['rest','drawing'])
  a.send({clear:true})
  a.send({level:.65})
  a.send({text:'下一句'})
  assert.deepEqual(a.values,['rest','drawing','still'])
  a.stop()
  a.send({clear:true})
  a.change(true)
  assert.equal(a.values.length,3)
})

test('减少动态、字幕关闭、模式切换和取消听写时不保留上一条起笔',()=>{
  const a=setup({matches:true})
  a.send({text:'字幕'})
  assert(a.values.every(v=>v==='still'))
  a.send({clear:true})
  a.change(false)
  assert.equal(a.values.at(-1),'still')
  a.send({text:'重新开始'})
  a.change(true)
  assert.equal(a.values.at(-1),'still')
  a.stop()
  const b=setup({captions:false})
  b.send({text:'不可见'})
  assert.deepEqual(b.values,['still'])
  b.stop()
})

test('同一开场内重连续讲、回到跟随、改口、撤回与切换减弱动态均不再从右退回左',()=>{
  for(const event of [{clear:true},{hold:true},{paused:true},{withdrawn:true},{speakerReview:true},{private:true},{clipped:true}]){
    const pass={used:false}
    const first=setup({pass})
    first.send({text:'开场'})
    first.send(event)
    first.send({text:'后一句'})
    first.change(true)
    first.change(false)
    first.stop()
    const next=setup({pass})
    next.send({text:'重连'})
    assert.deepEqual(first.values,['rest','drawing','still','still','still'])
    assert.deepEqual(next.values,['still'])
    assert.deepEqual(pass,{used:true})
    next.stop()
  }
  const fresh=setup()
  fresh.send({text:'新的开场'})
  assert.deepEqual(fresh.values,['rest','drawing'])
  fresh.stop()
})
