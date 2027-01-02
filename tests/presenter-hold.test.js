import assert from 'node:assert/strict'
import test from 'node:test'
import { presenterHold } from '../src/presenterHold.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { projectionPolicy } from '../src/stageRelations.js'

const record = (text, i=0) => ({ text, recorded:true, at:'00:0'+i*4, to:'00:0'+(i*4+3), speaker:'发言人1' })
const session = { title:'现场', speech:'whisper-speakers', writer:'excerpt', records:[], outline:[], sources:{} }

test('讲者能看出哪句因来源不明而暂停，解释不含转述内容，也不会写回原文', () => {
  const prior = record('值班代表回答说核验工作已经结束。')
  const next = record('可以直接发放车票。',1)
  const snapshot=structuredClone([prior,next])
  const held=recordedExcerpt({...session,records:[prior]},next,1)
  assert.equal(held.active,-1)
  assert.ok(held.reason)
  assert.equal(presenterHold(next,held.reason,'excerpt'),'可能是转述 · 核对来源前暂不上屏')
  assert.equal(presenterHold(next,{reason:held.reason},'excerpt'),presenterHold(next,held.reason,'excerpt'))
  assert.equal(presenterHold(next,null,'excerpt'),undefined)
  assert.deepEqual(snapshot,[prior,next])
  assert.deepEqual(held.outline,[])
})

test('语音摘录和转写边注共用同一条投影保护规则，边注不复述原句', () => {
  for(const text of ['账号先记在这里。','这里需要验　证　码。','先提到编号０１２３４。','我的联系方式换过了。']){
    const row=record(text)
    assert.equal(projectionPolicy({...session,records:[row]}).safe(text),false)
    assert.deepEqual(recordedExcerpt(session,row,0).outline,[])
    assert.equal(presenterHold(row,null,'excerpt'),'隐私保护 · 原句不上屏')
    for(const extra of [{imported:true},{replayed:true},{draft:true},{speakerReview:true},{gapReview:true},{repair:true}])
      assert.equal(presenterHold({...row,...extra},null,'excerpt'),undefined)
    assert.equal(presenterHold(row,null,'deepseek'),undefined)
    assert.equal(presenterHold(row,{verifiedConversion:true},'excerpt'),undefined)
  }
})

test('撤回、否定和待复核各有边界，不向逐句原文回显任意消息', () => {
  const row=record('我们去参观展览。')
  assert.equal(presenterHold(row,null,'excerpt'),undefined)
  assert.equal(presenterHold(row,'本机诊断文本','excerpt'),undefined)
  assert.equal(presenterHold({...row,withdrawn:true},null,'excerpt'),'已撤回 · 不上屏')
  assert.match(presenterHold(row,{denial:true},'deepseek'),/前后有否定/)
  assert.equal(presenterHold(row,{choices:[1],reason:'须核对'},'excerpt'),undefined)
})
