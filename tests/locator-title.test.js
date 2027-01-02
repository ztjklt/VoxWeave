import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldIndex, indexDestination } from '../src/fieldIndex.js'

function data(groups) {
  const nodes = groups.flatMap(([label, ...entries], i) => {
    const owner = 'b'+i
    const hub = { kind:'core', id:owner, owner, label, x:0, y:620*i, w:440, h:148, font:30 }
    return [hub, ...entries.map((text,n) => ({
      ...hub, kind:'note', id:owner+'n'+n, label:text, x:750, y:hub.y+n*166,
    }))]
  })
  return { simpleMotion:true, engineVersion:2, nodes, byId:new Map(nodes.map(n=>[n.id,n])),
    extent:{x:0,y:0,w:5400,h:7200} }
}
const list = world => fieldIndex(world, {width:1440,height:900,top:65}, {current:{id:'b0'}}).rows
const live = world => ({ current: { world, mode:{fit:true} } })

test('同名标题仅用各自当页独有的公开原句区分，保留编号和标题', () => {
  const world = data([['山路','明日开放。','小型车辆可通行。'],['山路','明日开放。','西侧仍在清理。'],['下山','提前集合。']])
  const copy = structuredClone(world)
  const [a,b,c] = list(world)
  assert.deepEqual([a.label,b.label,c.label],['山路','山路','下山'])
  assert.deepEqual([a.locatorLabel,b.locatorLabel,c.locatorLabel],
    ['山路 · 小型车辆可通行。','山路 · 西侧仍在清理。',undefined])
  assert.deepEqual([a.number,b.number,c.number],[1,2,3])
  assert.deepEqual([a,b,c].map(r=>indexDestination(live(world),world,r)),['b0n1','b1n1','b2'])
  assert.deepEqual(world,copy)
})

test('同一句开头反复出现时可回到不同句，若正文仍完全一样只用原编号', () => {
  const world = data([['片段 1','到码头。','先买好票。'],['片段 2','到码头。','等同伴。'],['片段 3','到码头。','等同伴。']])
  const [a,b,c] = list(world)
  assert.deepEqual([a.locatorLabel,b.locatorLabel,c.locatorLabel],['到码头。 · 先买好票。',undefined,undefined])
  assert.deepEqual([a,b,c].map(r=>indexDestination(live(world),world,r)),['b0n1','b1n0','b2n0'])
})

test('禁止用私密、撤回、待核、陈旧、遮罩或无文字的图名作为索引提示', () => {
  for (const flags of [{withdrawn:true},{private:true},{review:true},{gapReview:true},{masked:true},
    {speakerReview:true},{noRecord:true},{captionCheck:true},{final:false},{revoked:true},{allowed:false},
    {poster:true,label:'',file:'本机文件名'},{partial:true},{inside:'other'}]) {
    const world = data([['会议','仅线下讨论。'],['会议','投票通过。']])
    const note=world.byId.get('b0n0')
    Object.assign(note,flags)
    assert.equal(list(world)[0].locatorLabel,undefined)
  }
})

test('展开后同一编号换字、换档或撤销时，旧按压不得跳到替代内容', () => {
  const world = data([['灯光','颜色偏暖。'],['灯光','需要补光。']])
  const old = list(world)[1]
  assert.equal(indexDestination(live(world),world,old),'b1n0')
  assert.equal(indexDestination(live(structuredClone(world)),world,old),undefined)
  world.byId.get('b1n0').label='新用途。'
  assert.equal(indexDestination(live(world),world,old),undefined)
  const updated=list(world)[1]
  assert.equal(indexDestination(live(world),world,updated),'b1n0')
  world.byId.get('b1n0').withdrawn=true
  assert.equal(indexDestination(live(world),world,updated),undefined)
  assert.equal(list(world)[1].locatorLabel,undefined)
})
