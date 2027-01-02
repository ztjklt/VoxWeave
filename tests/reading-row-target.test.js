import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldIndex, indexDestination, branchPoints, indexFocusLine } from '../src/fieldIndex.js'
import { fieldOrientation } from '../src/fieldOrientation.js'
import { layoutField } from '../src/fieldLayout.js'

function sample(previous = 'p01', named = false, repeated = false) {
  const branches = ['风向','降雨','气温','能见度','平均风速'].map((noun,i) => ({
    id:'w'+i, label:named?noun:'片段 '+(i+1),
    groups:[{label:'',items:[(repeated ? '' : noun)+'观测站位于湖边','记录'+noun+'的变化','现场的设备已经校准'].map((text,j) =>
      ({id:'p'+i+j, role:'claim', text, cue:3*i+j+1}))}],
  }))
  const world = layoutField({engineVersion:2,theme:'ink',narrated:true,sceneMode:'auto',
    activeId:'p11',branches,links:[]}, {simpleMotion:true})
  const orientation = fieldOrientation(world,previous)
  const layout = fieldIndex(world,{width:872,height:355,top:0},orientation)
  const api = {current:{mode:{fit:true},world}}
  return {world,orientation,layout,api}
}

test('chapter headline, pin and clicked point agree with the reading strip without reordering its quotes', () => {
  const {world,orientation,layout,api} = sample()
  for (const place of ['current','previous']) {
    const row = layout.rows.find(r => r[place])
    const before = branchPoints(world,row)
    const line = indexFocusLine(world,row,orientation)
    assert.equal(line.id,orientation[place].id)
    assert.equal(line.label,orientation[place].label)
    assert.equal(indexDestination(api,world,line),line.id)
    assert.equal(before[0].id,row.id)
    assert.deepEqual(branchPoints(world,row),before)
    assert.equal(before.length,3)
  }
})

test('a named chapter or an explicit locator retains its own destination', () => {
  for(const named of [true,false]) {
    const {world,orientation,layout,api} = sample('p01',named,!named)
    const row = layout.rows.find(r => r.current)
    if (!named) {
      assert.equal(row.locatorId,orientation.current.id)
      assert.ok(row.locatorLabel.includes(orientation.current.label))
      assert.equal(indexDestination(api,world,row),orientation.current.id)
    }
    assert.equal(indexFocusLine(world,row,orientation),row)
  }
})

test('same chapter twice favours the current public line and a stale press never targets a replacement', () => {
  for (const change of ['private','revoked','withdrawn','covered','provisional','unverified','label','owner','world','current']) {
    const {world,orientation,layout,api} = sample('p10')
    const row = layout.rows.find(r => r.current)
    assert.ok(row.previous)
    const line = indexFocusLine(world,row,orientation)
    assert.equal(line.id,'p11')
    if (change==='world') api.current.world = {...world}
    else if (change==='current') world.activeId='p42'
    else if (change==='owner') world.byId.get(row.mark).hidden=true
    else world.byId.get(line.id)[change]=change==='label'?'后来的文字':true
    assert.equal(indexDestination(api,world,line),undefined,change)
  }
})
