import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldIndex, indexBounds, indexPage, indexPins, indexColumns, indexTarget } from '../src/fieldIndex.js'
import { directoryBadges } from '../src/pen/directoryWords.js'

function map() {
  const nodes = []
  for (let i = 0; i < 22; i++) {
    const owner = 'b'+i
    const box = { owner, x: (i%5-2)*1600, y: (Math.floor(i/5)-2)*1500, w: 460, h: 210 }
    nodes.push({ ...box, kind:'core', id:owner, label:'片段 '+(i+1) },
      { ...box, kind:'note', id:'n'+i, x:box.x+550, label:'开往郊区的公交车。', penWord:'公交车', penKey:'bus' })
  }
  const world = { nodes, byId:new Map(nodes.map(n => [n.id,n])), simpleMotion:true,
    engineVersion:2, extent:{x:0,y:0,w:8600,h:7100} }
  return {world, orientation:{current:nodes.at(-1),previous:nodes.at(-3)}}
}

test('末页空出的整列归还给本页标题，页数、原文和按钮目标仍一致', () => {
  const {world, orientation} = map()
  const full = fieldIndex(world,{width:1800,height:360,top:0},orientation)
  const copy = structuredClone(full)
  const rows = full.rows.slice(full.page*full.count,(full.page+1)*full.count)
  const pins = indexPins(world,full,rows,orientation)
  assert.deepEqual([full.pages,full.across,full.down,rows.length], [3,3,3,6])
  assert.equal(indexColumns(full,full.rows.slice(0,full.count)),3)
  const across = indexColumns(full,rows)
  assert.equal(across,2)
  const badges = () => directoryBadges(world,{...full,across},rows,pins,[],[])
  assert.equal(directoryBadges(world,full,rows,pins,[],[]).size,0)
  const last = rows.at(-1)
  assert.equal(badges().get(last),'bus')
  const api = {current:{world,mode:{fit:true}}}
  assert.ok(indexTarget(api,world,last))
  orientation.current.withdrawn = true
  assert.ok(!badges().has(last))
  assert.ok(!indexTarget(api,world,last))
  assert.deepEqual(full,copy)
})

test('极窄、放大和接入码占位时只分配空列，不缩窄标题或挪动画布', () => {
  const {world, orientation} = map()
  for (const [width,height] of [[320,224],[320,550],[690,290],[960,425],[1170,530],[1512,677],[1920,335],[2560,950]]) {
    const full = fieldIndex(world,{width,height,top:0},orientation)
    const bounds = indexBounds(world,width,height,orientation)
    for (const inset of [0,Math.round(height/3),height]) {
      const l = indexPage(full,inset)
      assert.ok(Math.abs(l.scale-Math.min(width/bounds.w,height/bounds.h))<1e-7)
      if (l.hidden) {
        assert.equal(indexColumns(l,[]),l.across)
        continue
      }
      const visited = []
      for (let i=0;i<l.pages;i++) {
        const rows = l.rows.slice(i*l.count,(i+1)*l.count)
        const across = indexColumns(l,rows)
        assert.ok(across>=1 && across<=l.across)
        assert.ok((across-1)*l.down < rows.length && across*l.down>=rows.length)
        assert.ok(l.line>=24 && (l.room-l.type)/across >= (l.room-l.type)/l.across)
        visited.push(...rows.map(r=>r.id))
      }
      assert.deepEqual(visited,full.rows.map(r=>r.id))
    }
  }
})
