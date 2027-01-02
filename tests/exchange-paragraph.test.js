import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { collect } from '../src/live.js'
import { stabilizeField, layoutField } from '../src/fieldLayout.js'
import { landing } from '../src/pen/gestureArrival.js'

const opening = ['大伙儿今天一块儿去了公园。','我们刚刚走到草坪旁边。']
function run(lines) {
  const p = streamProjector('whisper-speakers')
  return lines.map((final,i) => {
    const {graph}=p.advance({time:(i*4+3)*1000,at:i*4,to:i*4+3,final,speaker:1})
    return {world:layoutField(stabilizeField(graph),{simpleMotion:true}),outline:p.session().outline}
  })
}
const trials = [
  ['哥哥把钥匙递给了我。','我已经接住了那串钥匙。'],
  ['爷爷给客人倒茶。','客人的茶杯满了。'],
  ['邻居把小猫交给朋友。','小猫乖乖地趴在朋友怀里。'],
  ['队长把篮球击地传给我。','我稳稳接住了篮球。'],
]

test('一段已有两句时，清楚说出新的交接就另起一段，后来的结果无需重排旧记录',()=>{
  for(const pair of trials) {
    const [,old,first,last] = run([...opening,...pair])
    assert.equal(old.outline.at(-1).points.length,2,pair[0])
    assert.deepEqual(first.outline.slice(0,-1),old.outline,pair[0])
    assert.deepEqual(last.outline.slice(0,-1),old.outline)
    assert.deepEqual(first.outline.at(-1).pointSources,[2])
    assert.deepEqual(last.outline.at(-1).pointSources,[2,3])
    const {world:w}=last
    const settled=w.byId.get(w.activeId)
    const from=first.world.byId.get(first.world.activeId)
    assert.ok(from.penKey && settled[landing],pair.join(''))
    assert.equal(from.owner,settled.owner)
    assert.equal(from.penKey,settled.penKey)
    assert.equal(w.byId.get(from.id).label,from.label)
  }
})

test('先交接，后续人或东西变了不能绘制原动作的结果',()=>{
  const [,,start,end] = run([...opening,'外婆把钥匙递给了我。','妈妈接住了钥匙。'])
  assert.equal(start.outline.at(-1).points.length,1)
  assert.equal(end.world.byId.get(end.world.activeId)[landing],undefined)
})

test('没有确切的交接或明确主体，不为脑补的下一句提前断段',()=>{
  for (const text of ['爷爷没有给客人倒茶。','请给客人倒茶。','我正在学习怎么给客人倒茶。','我看到了一串钥匙。','客人的茶杯满了。','钥匙已经到了我的手里。','他可能把钥匙递给了我。','有人说爷爷给客人倒茶。','我被要求把篮球击地传给队长。']) {
    const first={label:'片段 1',points:['甲','乙'],from:'记录',pointSources:[0,1]}
    const record={recorded:true,text}
    const prior=[{recorded:true,text:'甲。'},{recorded:true,text:'乙。'},record]
    assert.equal(collect([first],record,prior,2).length,1,text)
  }
})
