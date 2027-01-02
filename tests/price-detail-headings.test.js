import { test } from 'node:test'
import assert from 'node:assert/strict'
import { motionFocus, motionPoint } from '../src/motionScore.js'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField } from '../src/fieldLayout.js'

const parent = { id:'root', label:'经费', kind:'core' }
function note(id, text, data) {
  return { id, label:text, text, kind:'note', panel:true, compact:true, role:'claim', owner:'root', ...data }
}

function inspect(before, last, props) {
  const nodes=[parent, ...before, last]
  return motionFocus({narration:true, nodes, activeId:last.id, byId:new Map(nodes.map(n=>[n.id,n])), ...props})
}

const payment = note('a', '我支付了86元')
const explanation = note('b', '这笔86元是设备运费')

test('an immediate description can keep the price in the sentence without a second price title', () => {
  for (const line of ['这笔86元是设备运费', '一把86元的钢尺', '这86元用于运送水果']) {
    const styled = inspect([payment],note('b',line))
    assert.equal(styled.featured,null)
    assert.deepEqual(styled.amounts,['86元'])
    assert.equal(styled.text,line)
    assert.equal(styled.parts.join(''),line)
    assert.equal(motionPoint(payment,parent).featured,'86元')
  }
})

test('other transactions, amounts and questions do not inherit emphasis', () => {
  for (const line of ['第二笔也支付了86元', '这86元是另一笔定金', '那86元是第二笔预付', '一笔86元的货款',
    '我还买了一个86元的锤子', '隔壁的运费也是86元', '第一张86元的票']) {
    const n=note('b',line)
    assert.equal(inspect([payment],n).featured,'86元',line)
  }
  for (const line of ['一张186元的明信片', '那86元是租金吗？','可能是86元','一张86元左右的票', '那86元不是运费']) {
    const n=note('b',line)
    assert.deepEqual(inspect([payment],n),inspect([],n),line)
  }
})

test('only the adjacent, public and actually typeset title supplies the context', () => {
  for (const flags of [{speaker:2}, {owner:'different'}, {inside:'elsewhere'}, {preview:true,unverified:true},
    {annotation:true}, {private:true}, {masked:true}, {public:false}, {review:true}, {removed:true}, {label:'上次186元'},
    {speakerReview:true}, {performance:{kind:'spread',layout:'plate'}}, {detail:'大约86元'}, {actorId:'scene'},
    {detail:'店家说的是我支付了86元吗？'}, {artSlot:'photo'}, {role:'question'}]) {
    const prev = {...payment,...flags}
    assert.equal(inspect([prev],explanation).featured,'86元',JSON.stringify(flags))
  }
  assert.equal(inspect([payment,note('d','我们接着说天气')],explanation).featured,'86元')
  assert.equal(inspect([payment],explanation,{stories:new Map([['a',{}]])}).featured,'86元')
  assert.equal(inspect([],explanation).featured,'86元')
})

test('an annotation is usable only with its own current single receipt title', () => {
  const spoken = streamProjector('whisper-speakers')
  let graph
  for (const [i,final] of ['最后要核对一张账单。','我花了86元。','这笔86元是设备运费。'].entries()) {
    graph=spoken.advance({id:String(i),speaker:1,at:i*4,to:i*4+3,time:i*4000+3500,final}).graph
  }
  const world=layoutField(graph,{simpleMotion:true})
  const prior=world.nodes.at(-2)
  const actor=world.byId.get(prior.actorId)
  assert.ok(prior.annotation)
  assert.equal(actor.performance.kind,'receipt')
  assert.equal(motionFocus(world).featured,null)
  assert.equal(motionFocus(world).text,explanation.text)
  for (const changes of [{main:'186'}, {items:[{}]}, {owner:'other'}, {id:'old'}, {source:'不相干'},
    {phrase:'另一句'}, {statedTotal: '86元'}, {manual:true}]) {
    const byId=new Map(world.byId)
    byId.set(actor.id,{...actor,performance:{...actor.performance,...changes}})
    assert.equal(motionFocus({...world,byId}).featured,'86元')
  }
})
