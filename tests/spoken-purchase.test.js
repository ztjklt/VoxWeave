import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { receiptReadout, partPose } from '../src/motion/partScore.js'
import { purchaseDrawing } from '../src/motion/purchaseDrawing.js'

const header = '我们接着来看这张小票。'
const tool = '买一盏台灯花了五十块钱。'
const other = '我又花了三十元买了一把雨伞。'

function frames(list, options = {}, speech = 'whisper-speakers') {
  const stream = streamProjector(speech)
  let last
  return list.map((final, i) => {
    const at = i * 4
    const { graph } = stream.advance({
      id: 'example-' + i, at, to:at+3.5, time:at*1000+3550, final,
      ...(speech === 'whisper-speakers' && {speaker:1}), ...options[i],
    })
    last = stabilizeField(graph, last)
    const world = layoutField(last, {simpleMotion:true})
    const active = world.byId.get(world.activeId)
    const sheet = world.nodes.find(n => n.performance?.kind === 'receipt')
    return { active, sheet:sheet?.performance, owner:sheet?.id }
  })
}
const rows = f => f.sheet?.items?.map(p => [p.label,p.value]) || []

test('动词两边明确给出购买对象和金额，在原纸面逐行写入', () => {
  for (const route of ['whisper-speakers', 'aliyun']) {
    const [a,b,c,d] = frames([header,tool,other,'说完这些我们动手收拾房间。'], {}, route)
    assert.deepEqual(rows(a), [])
    assert.deepEqual(rows(b), [['一盏台灯','50']])
    assert.deepEqual(rows(c), [['一盏台灯','50'],['一把雨伞','30']])
    assert.equal(a.active.id, c.owner)
    assert.equal(b.owner, c.owner)
    assert.equal(b.active.id, c.active.id)
    assert.notEqual(c.active.id, d.active.id)
    assert.equal(c.sheet.main,'')
    assert.equal(receiptReadout(c.sheet).subtotal, undefined)
    if (route === 'aliyun') assert.equal(c.sheet.unverifiedLines,true)
    const {rows:entering} = partPose(c.sheet,{age:.22})
    assert.equal(entering[0].progress,1)
    assert.ok(entering[1].progress < 1)
  }
})

test('换人、话中断开、引用、撤回或只报一个价钱均不能补出另一项', () => {
  for (const attrs of [{speaker:2},{speaker:null},{private:true},{at:14,to:16,time:16600}]) {
    const f = frames([header,tool,other], {2:attrs}).at(-1)
    assert.ok(!rows(f).some(x => x[1] === '30'),JSON.stringify(attrs))
  }
  for (const text of ['花了大约二十元买桌布。','你花了十元买牛奶吗？','没买铅笔花了三块钱。',
    '他们说我花了十元买书。','买书和牛奶花了二十块钱。','我花了十元买给他。','这个数字是三十元。']) {
    const f = frames([header,tool,text]).at(-1)
    assert.ok(rows(f).length <= 1, text)
    assert.ok(!rows(f).some(([name, price]) => price !== '50' || name !== '一盏台灯'),text)
  }
})

test('手绘小图只用明确的实物全名，不用泛主题、软件包、动词和部分后缀', () => {
  assert.equal(purchaseDrawing('订书器')?.[0], 'deskStapler')
  assert.equal(purchaseDrawing('一盏台灯')?.[0], 'deskLamp')
  assert.equal(purchaseDrawing('两个手机壳')?.[0], 'phoneCase')
  for (const label of ['软件包','压缩包','电脑办公','一张证书','买礼物','纸杯蛋糕','数据包','喝牛奶','充电器坏了','书','笔记本',''])
    assert.equal(purchaseDrawing(label),undefined,label)
})
