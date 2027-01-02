import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldIndex, indexFitHeight } from '../src/fieldIndex.js'

function collection(count) {
  const nodes = []
  for (let i=0;i<count;i++) {
    const owner = 'b'+i
    const point = { owner, label:'分组'+i, x:0, y:i*170, w:440, h:140, font:30 }
    nodes.push({...point,id:owner,kind:'core'}, {...point,id:'p'+i,kind:'note',x:770,label:'已经收齐同意书。'})
  }
  return {simpleMotion:true,engineVersion:2,nodes,byId:new Map(nodes.map(n=>[n.id,n])),
    extent:{ x:0,y:0,w:5500,h:6600 }}
}

function projectedHeight(world,width) {
  const value = indexFitHeight(world)
  const [,part,ratio] = value.match(/^calc\(\(([\d.]+)cqw - 1px\) \* ([\d.]+)\)$/u)
  return (width*(Number(part)/100)-1)*Number(ratio)
}

test('预留高度只依赖当前公开画布和本次分栏的列宽，避免缩放在临界高度来回切换', () => {
  for (const count of [2,7,8,28,29,46]) {
    const world = collection(count)
    const before = structuredClone(world)
    for (const width of [720,853,1080,1317,1512,1840,1920,2048,3360]) {
      const projection = projectedHeight(world,width)
      for (const height of [240,478,631,1177]) {
        const layout = fieldIndex(world,{width,height,top:0},{current:world.nodes.at(-1)})
        assert.equal(layout.rows.length,count)
        const room = layout.map * world.extent.h/world.extent.w
        assert.ok(projection<=room && room-projection<=1.501*world.extent.h/world.extent.w)
        assert.equal(projection,projectedHeight(world,width))
      }
    }
    assert.deepEqual(world,before)
  }
})

test('单组、遮蔽和资料桥接不凭空保留分栏空间', () => {
  const world = collection(2)
  assert.ok(indexFitHeight(world))
  for (const extra of [{bridge:true},{simpleMotion:false},{engineVersion:1},{extent:{w:0,h:10}},{nodes:[]}])
    assert.equal(indexFitHeight({...world,...extra}),undefined)
  world.nodes[0].withdrawn = true
  assert.equal(indexFitHeight(world),undefined)
})
