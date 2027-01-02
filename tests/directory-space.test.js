import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutField } from '../src/fieldLayout.js'
import { fieldIndex, indexPage, indexPins, indexTarget, locationPins } from '../src/fieldIndex.js'
import { fieldOrientation } from '../src/fieldOrientation.js'
import { compactDirectory, directoryMarks } from '../src/pen/directoryMarks.js'
import { bookmarkTarget, directoryBadges, directoryTabs, directoryWords } from '../src/pen/directoryWords.js'

// Fresh public sentences only. Give an ordinary sequence extra spacing,
// as can happen when the camera retains earlier positions after edits.
function sequence() {
  const nouns = '风筝 邮筒 河流 早餐 工厂 公交车 闹钟 钢琴 照相机 电视 单车 电扇 火箭 大熊猫 草原 西瓜 鞋子 雪山 月亮 长颈鹿 钥匙 眼镜'.split(' ')
  const branches = nouns.map((noun,i) => ({
    id:'b'+i, label:'片段 '+(i+1), groups:[{label:'',items:[
      {id:'n'+i,role:'claim',text:'角落画着'+noun+'。'},
      {id:'s'+i,role:'claim',text:'远方传来欢呼。'},
      {id:'t'+i,role:'claim',text:'开关还在原处。'},
    ]}],
  }))
  const graph = { engineVersion:2, theme:'ink', narrated:true, sceneMode:'auto', activeId:'s21', links:[], branches }
  const initial = layoutField(graph, {simpleMotion:true})
  const placements = Object.fromEntries(branches.map(({id}) => {
    const hub = initial.byId.get(id)
    const cells = initial.nodes.filter(n => n.owner === id)
    const right = Math.max(...cells.map(n => n.x+n.w/2))
    const left = Math.min(...cells.map(n => n.x-n.w/2))
    return [id,{x:(left+right)/2*1.3, y:hub.y*1.63, side:hub.side, w:1000, h:970}]
  }))
  return layoutField({...graph, placements}, {simpleMotion:true})
}

function read(world, width=872, height=357, inset=0, page) {
  const location = fieldOrientation(world, 's20')
  const layout = indexPage(fieldIndex(world, {width,height,top:0}, location), inset)
  const from = (page ?? layout.page) * layout.count
  const rows = layout.hidden ? [] : layout.rows.slice(from, from+layout.count)
  const pins = indexPins(world,layout,rows,location)
  const locators = locationPins(world,layout,location)
  const compact = compactDirectory(world,layout)
  const marks = directoryMarks(world,layout,compact)
  const captions = directoryWords(world,layout,rows,pins,locators)
  const bookmarks = () => directoryTabs(world,layout,rows,pins,locators,captions,compact)
  const tabs = bookmarks()
  const badges = directoryBadges(world,layout,rows,pins,tabs,captions)
  return {layout, rows, pins, locators, compact, marks, captions, tabs, badges, bookmarks}
}

function checkSpace(world, {layout, rows, pins, locators, captions, tabs}) {
  const {scale, map, height} = layout
  const x = value => map/2 + (value-world.extent.x)*scale
  const y = value => height/2 + (value-world.extent.y)*scale
  const blocked = []
  for (const n of world.nodes)
    blocked.push([x(n.x-n.w/2), y(n.y-n.h/2), x(n.x+n.w/2), y(n.y+n.h/2)])
  for (const wire of world.wires) for (let i = 1; i < wire.points.length; i++) {
    const a = wire.points[i-1], b = wire.points[i]
    blocked.push([x(Math.min(a.x,b.x)), y(Math.min(a.y,b.y)), x(Math.max(a.x,b.x)), y(Math.max(a.y,b.y))])
  }
  for (const p of [...pins, ...locators, ...captions]) {
    const origin = p.origin || p, w = p.w/2 || p.radius, h = p.h/2 || p.radius
    blocked.push([Math.min(p.x,origin.x)-w, Math.min(p.y,origin.y)-h, Math.max(p.x,origin.x)+w, Math.max(p.y,origin.y)+h])
  }
  assert.equal(new Set(tabs.map(t => t.row.number)).size, tabs.length)
  for (const tab of tabs) {
    const {x,y,w,h,row,id,ink,word,size,shape} = tab
    assert.ok(x-w/2>=0 && y-h/2>=0 && x+w/2<=map && y+h/2<=height)
    assert.ok(size>=14 && h>=24 && w>=24)
    if (ink) assert.ok(w>=32 && h>=28)
    if (shape!=='stamp') assert.ok(w >= [...word].length * size + 20)
    assert.ok(pins.some(p=>p.row===row) && row.members.includes(id))
    const point = world.byId.get(id)
    assert.ok(point.label === tab.label && point.label.includes(word))
    if (ink) assert.deepEqual([ink,word],[point.penKey,point.penWord])
    for (const [l,t,r,b] of blocked) {
      assert.ok(x+w/2+2<=l || x-w/2-2>=r || y+h/2+2<=t || y-h/2-2>=b, 'An occupied map cell is not a button')
    }
    blocked.push([x-w/2,y-h/2,x+w/2,y+h/2])
    const target = bookmarkTarget(world,layout,rows,tab)
    assert.deepEqual(target, {id,mark:row.mark})
    assert.equal(indexTarget({current:{mode:{fit:true},world}},world,target),true)
    assert.equal(indexTarget({current:{mode:{fit:true},world,selecting:true}},world,target),false)
    assert.equal(indexTarget({current:{mode:{fit:true},world:{...world}}},world,target),false)
  }
}

test('矮窗按本页原句编号补位，刷痕保留真实分支，普通比例的全图不改布局', () => {
  const world = sequence()
  const before = structuredClone(world)
  Object.setPrototypeOf(before.order, Object.getPrototypeOf(world.order))
  const slim = read(world)
  assert.ok(slim.compact)
  assert.ok(slim.tabs.some(t=>t.ink))
  assert.ok(slim.tabs.some(t=>t.shape==='word'))
  assert.ok(slim.marks.some(m=>m.dabs))
  assert.ok(slim.marks.every(m=>!m.edge))
  assert.deepEqual(directoryTabs(world,slim.layout,slim.rows,slim.pins,slim.locators,slim.captions),[])
  checkSpace(world,slim)
  const short = read(world,1840,357)
  assert.ok(short.compact && short.tabs.some(t=>t.shape==='both'))
  checkSpace(world,short)
  const wide = read(world,1440,587)
  assert.equal(wide.compact,false)
  assert.ok(wide.captions.length && wide.marks.some(m=>m.edge))
  assert.deepEqual(wide.marks,directoryMarks(world,wide.layout))
  assert.deepEqual(wide.tabs,directoryTabs(world,wide.layout,wide.rows,wide.pins,wide.locators,wide.captions))
  assert.deepEqual(world,before)
})

test('换页、角落被占用和尺寸变化时重新避让，不挪动原图或代替其他页', () => {
  const world = sequence()
  for (const [width,height,inset] of [[510,241,0],[782,310,38],[872,357,0],[1054,328,124],[1660,365,0]]) {
    const { layout } = read(world,width,height,inset)
    for (let i=0; i<layout.pages; i++) {
      const page = read(world,width,height,inset,i)
      if (page.compact) checkSpace(world,page)
    }
  }
  const none = read(world,872,357,350)
  assert.ok(none.layout.hidden)
  assert.deepEqual(none.tabs,[])
})

test('新入口不截取子词、不读取私有字段，按下后页面、词图或上级失效均拒绝跳转', () => {
  const world = sequence()
  const { layout, rows, tabs, bookmarks } = read(world)
  const tab = tabs.find(t=>t.ink)
  const target = () => bookmarkTarget(world,layout,rows,tab)
  const n = world.byId.get(tab.id), owner = world.byId.get(n.owner)
  const duplicate = {...n}
  for (const object of [world, owner, n])
    for (const k of ['transcript','detail','privateNote','records'])
      Object.defineProperty(object,k,{get(){throw Error('不能读取私有数据')}})
  assert.ok(bookmarks().some(t=>t.id===n.id) && target())
  assert.equal(bookmarkTarget(world,layout,rows.filter(r=>r!==tab.row),tab),undefined)
  for (const object of [owner,n]) for (const flag of ['private','hidden','redacted','withdrawn','revoked','draft','partial','review']) {
    object[flag] = true
    assert.equal(target(),undefined,flag)
    assert.ok(!bookmarks().some(t=>t.id===n.id))
    delete object[flag]
  }
  const key = n.penKey
  n.penKey = 'notTheSameDrawing'
  assert.equal(target(),undefined)
  n.penKey = key
  const label = n.label
  for (const text of ['不是这个意思','“这句是转述”','能看清吗？','接口费用每次19元','以新的措辞为准']) {
    n.label = text
    assert.equal(target(),undefined)
  }
  n.label = label
  world.nodes.push(duplicate)
  assert.equal(target(),undefined)
  world.nodes.pop()
  assert.equal(target().id,n.id)
})

test('空位被图占满或路线坐标缺失时不猜测可点位置', () => {
  const world = sequence()
  const {bookmarks} = read(world)
  assert.ok(bookmarks().length)
  world.wires.push({kind:'timeline', points:[{x:NaN,y:1},{x:1,y:2}]})
  assert.deepEqual(bookmarks(),[])
  world.wires.pop()
  world.nodes.push({...world.extent, id:'cover', kind:'core', image:true, cover:true})
  assert.deepEqual(bookmarks(),[])
})

test('同一编号内有多条原文时，点小图只回到小图所属的那一句', () => {
  const world = sequence()
  const lead = world.byId.get('n21')
  const child = world.byId.get('t21')
  lead.label = '候车大厅很安静。'
  delete lead.penKey
  delete lead.penWord
  Object.assign(child,{label:'公交车进站。',penKey:'bus',penWord:'公交车'})
  const view = read(world)
  const tab = view.tabs.find(t=>t.row.current)
  assert.equal(tab.row.id,lead.id)
  assert.equal(tab.ink,'bus')
  assert.equal(tab.id,child.id)
  assert.deepEqual(bookmarkTarget(world,view.layout,view.rows,tab), {id:child.id,mark:child.owner})
  checkSpace(world,view)
  child.allowArt = false
  assert.equal(bookmarkTarget(world,view.layout,view.rows,tab),undefined)
  assert.ok(!view.bookmarks().some(t=>t.id===child.id))
})
