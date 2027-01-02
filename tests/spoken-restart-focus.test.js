import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spokenExcerpt } from '../src/spokenExcerpt.js'
import { streamProjector } from '../scripts/motion/live/projector.js'
const choose = (text, limit=40) => spokenExcerpt({text,recorded:true,final:true},limit)?.point
const examples=[
  ['整整齐齐。接着呢我们把仓库里分散存放的各种器材和保管员刚刚送回来的维修工具都放进新柜子里。','我们把仓库里分散存放的各种器材和保管员刚刚送回来的维修工具都放进新柜子里'],
  ['干干净净。忙完这些我开始把前几天从各家门店收集来的包装袋和回收站退回来的硬纸箱都重新分类。','我开始把前几天从各家门店收集来的包装袋和回收站退回来的硬纸箱都重新分类'],
  ['热热闹闹。说到这里我们决定把过去十年在村口拍摄的照片和祖父留下的手绘地图一起做成纪念册。','我们决定把过去十年在村口拍摄的照片和祖父留下的手绘地图一起做成纪念册'],
]

test('口头过渡把后面的动作挤过字数边界时，先找能独立阅读的完整主谓句',()=>{
  for (const [text,point] of examples) {
    const budget=Array.from(point).length
    assert.ok(budget<=40)
    assert.equal(choose(text,budget),point)
    assert.ok(text.includes(point))
  }
})
test('长句没有安全落点时，不把短叠词单独做成整场重点',()=>{
  for(const [text] of examples)
    assert.notEqual(choose(text,24),text.slice(0,4))
  assert.equal(choose('整整齐齐。'),'整整齐齐')
  assert.equal(choose('我们收拾完仓库才终于看到东西摆得整整齐齐。'),'我们收拾完仓库才终于看到东西摆得整整齐齐')
})
test('不要为了省字删掉假设、举例、时间、改口、提问、转述或否定',()=>{
  const sentence='我们决定把树下的木板和车间里的石头一起运到回收站'
  for (const pre of ['不过我没说','假设','如果','去年','比如','反对','按计划','他的意思是','他说','还得核对','不是说','当时','我以为','听说','接着我才知道','更正一下','接着呢他打算告诉','我并不认为','因为','他说过“']) {
    const raw='热热闹闹。'+pre+sentence+'。'
    assert.notEqual(choose(raw,sentence.length),sentence,pre)
  }
  assert.notEqual(choose('接着呢'+sentence+'？',sentence.length),sentence)
})
test('实况投影的摘录与原句保持逐字对应，重复投影不产生两份',()=>{
  const s='我们把修缮前在北边庭院里找到的装饰砖和工匠们留下的全套工具都搬进新展厅里'
  const raw='整整齐齐。忙完这些以后'+s+'。'
  assert.ok(s.length<=40 && ('忙完这些以后'+s).length>40)
  const p=streamProjector('whisper-speakers')
  const g=p.advance({time:5400,at:0,to:5.4,final:raw,speaker:1}).graph
  const items=g.branches.flatMap(b=>b.groups.flatMap(u=>u.items))
  assert.deepEqual(items.map(i=>i.text),[s])
  assert.ok(raw.includes(items[0].text))
})
