import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutField } from '../src/fieldLayout.js'
import { fieldIndex, indexPage, indexPins, indexTarget, locationPins } from '../src/fieldIndex.js'
import { compactDirectory } from '../src/pen/directoryMarks.js'
import { bookmarkTarget, directoryTabs, directoryWords } from '../src/pen/directoryWords.js'

// Ordinary packing, without increasing the distance between islands.
const scenes = [
  '山谷里传来回声。', '队员捡起了风筝。', '日历挂在墙上。', '蜜蜂飞向花丛。', '我们穿过隧道。',
  '师傅铺好地毯。', '河流穿过树林。', '海面上升起月亮。', '南瓜滚到门口。', '雨伞挂在门后。',
  '推车停在路口。', '厂房迎来晨光。', '长颈鹿低下了头。', '面包刚刚出炉。', '闹钟响了。',
  '草原迎来春天。', '桥头装了路灯。', '大家看见火箭升空。', '邮筒刷了新漆。', '小船驶过码头。',
  '公交车进站。', '音乐厅里传来钢琴声。',
]

function board(retained = false) {
  const branches = scenes.map((text, i) => ({
    id: 'b' + i, label: '片段 ' + (i + 1), groups: [{ label: '', items: [
      { id: 'a' + i, role: 'claim', text },
      { id: 'm' + i, role: 'claim', text: '旁边的空地有了新的用途。' },
      { id: 'z' + i, role: 'claim', text: '傍晚只剩稀疏的脚步声。' },
    ] }],
  }))
  const graph = { engineVersion: 2, theme: 'ink', narrated: true, sceneMode: 'auto',
    activeId: 'a21', branches, links: [] }
  const first = layoutField(graph, { simpleMotion: true })
  if (!retained) return first
  // Earlier edits can leave extra space between branches without changing
  // the scale of any individual note or the routing of neighbouring wires.
  const placements = Object.fromEntries(branches.map(({ id }) => {
    const core = first.byId.get(id)
    const nodes = first.nodes.filter(n => n.owner === id)
    const l = Math.min(...nodes.map(n => n.x - n.w/2)), r = Math.max(...nodes.map(n => n.x + n.w/2))
    return [id, { side: core.side, x: (l+r)/2 * 1.22, y: core.y * 1.32, w: 1120, h: 1050 }]
  }))
  return layoutField({ ...graph, placements }, { simpleMotion: true })
}

function read(world, width, height, current = 'a21', previous = 'a20', inset = 0) {
  const orientation = { current: { id: current }, previous: { id: previous } }
  const layout = indexPage(fieldIndex(world, { width, height, top: 0 }, orientation), inset)
  const rows = layout.hidden ? [] : layout.rows.slice(layout.page * layout.count, (layout.page + 1) * layout.count)
  const pins = indexPins(world, layout, rows, orientation)
  const places = locationPins(world, layout, orientation)
  const compact = compactDirectory(world, layout)
  const words = directoryWords(world, layout, rows, pins, places)
  const tabs = directoryTabs(world, layout, rows, pins, places, words, compact)
  return { world, layout, rows, pins, places, compact, words, tabs }
}

function report({ world, layout, words, tabs, rows, compact }) {
  const marks = rows.filter(r => r.current || r.previous)
  const plates = world.nodes.filter(n => n.penKey && Math.min(n.w,n.h) * layout.scale >= 28)
  const shown = new Set([...words, ...tabs, ...plates].map(p => p.id))
  const anchors = tabs.filter(t => marks.includes(t.row)).map(t => [t.row.number, t.word, t.shape])
  return { compact, words: words.length, plates: plates.length, tabs: tabs.length, anchors,
    stamps: tabs.filter(t => t.ink).length, scale: layout.scale,
    hot: marks.map(r => r.number), missing: marks.filter(r => !r.members.some(id => shown.has(id))).map(r => r.number) }
}

// Test the actual click rectangles independently from the shelf search.
// Number leaders, source nodes on other pages and every routed leg count.
function checkTargets({ world, layout, rows, words, tabs, pins, places }) {
  const { map, height, scale } = layout
  const x = p => map / 2 + (p.x - world.extent.x) * scale
  const y = p => height / 2 + (p.y - world.extent.y) * scale
  const closed = world.nodes.map(n => [x(n), y(n), n.w * scale, n.h * scale])
  const line = (a,b,w = 0,h = 0) => closed.push([
    (a.x+b.x)/2, (a.y+b.y)/2, Math.abs(a.x-b.x)+w, Math.abs(a.y-b.y)+h,
  ])
  for (const { points } of world.wires) {
    const path = points.map(p => ({ x: x(p), y: y(p) }))
    for (const [i,p] of path.entries()) if (i) line(p,path[i-1])
  }
  for (const p of [...pins, ...places, ...words]) line(p,p.origin || p,p.w || 2*p.radius,p.h || 2*p.radius)
  for (const tab of tabs) {
    const { row, id, size, w, h } = tab
    const point = world.byId.get(id)
    assert.ok(pins.some(p => p.row === row) && row.members.includes(id))
    assert.ok(size >= 14 && w >= 24 && h >= 24 && point.label.includes(tab.word))
    assert.ok(tab.x-w/2 >= 0 && tab.y-h/2 >= 0 && tab.x+w/2 <= map && tab.y+h/2 <= height)
    for (const [cx,cy,cw,ch] of closed)
      assert.ok(Math.abs(cx-tab.x) >= (w+cw)/2 + 2 || Math.abs(cy-tab.y) >= (h+ch)/2 + 2)
    closed.push([tab.x,tab.y,w,h])
    const target = bookmarkTarget(world,layout,rows,tab)
    assert.deepEqual(target,{ id, mark:row.mark })
    assert.ok(indexTarget({ current:{ mode:{ fit:true }, world } },world,target))
    assert.equal(bookmarkTarget(world,layout,rows.filter(r => r !== row),tab),undefined)
  }
}

for (const [width, height] of [[872,357], [1840,357], [1380,524], [1440,587]])
  test('自然排列下的当前与上项有自己的定位线索 ' + width + ' × ' + height, t => {
    const page = read(board(), width, height)
    const status = report(page)
    t.diagnostic(JSON.stringify(status))
    assert.deepEqual(status.missing, [])
    assert.equal(page.layout.map + page.layout.room, width)
    checkTargets(page)
  })

test('保留旧位置的混合缩放仍能利用真实空地画出已发表的小画', t => {
  const world = board(true)
  const pages = [[872,357], [1840,357], [1380,524], [1440,587]].map(([width,height]) => read(world,width,height))
  for (const page of pages) t.diagnostic(JSON.stringify(report(page)))
  for (const page of pages) {
    const { missing, plates, stamps } = report(page)
    assert.deepEqual(missing, [])
    assert.ok(plates + stamps > 0, '有手绘但地图没有小画 ' + page.layout.width)
    if (!page.compact) assert.ok(page.tabs.every(t => t.row.current || t.row.previous))
    checkTargets(page)
  }
  assert.deepEqual(pages.at(-1).tabs, [])
})

test('其他枝都是问题时不依赖它们出字，只定位当前与上项', () => {
  const world = board(true)
  for (const n of world.nodes) if (n.kind === 'note' && n.id !== 'a21' && n.id !== 'a20') {
    n.label = '现在可以开始了吗？'
    delete n.penKey
    delete n.penWord
  }
  const page = read(world,1380,524)
  assert.equal(page.compact,false)
  assert.deepEqual(page.words,[])
  assert.deepEqual(page.tabs.map(t => t.id), ['a20','a21'])
  checkTargets(page)
})

test('同一枝有一个能容纳小画的空位，但没有实绘，不能拦掉唯一有图的句子', () => {
  const world = board()
  const page = read(world, 1840, 357)
  const point = world.byId.get('a20')
  assert.equal(point.penKey, 'bus')
  const tall = world.byId.get('m20')
  for (const p of [tall, world.byId.get('z20')]) {
    p.label = '大家都在这里。'
    delete p.penKey
    delete p.penWord
  }
  tall.h = 29 / page.layout.scale
  const next = read(world, 1840, 357)
  assert.ok(!next.words.some(w => w.id === tall.id))
  assert.ok(next.tabs.some(b => b.id === point.id && b.ink === point.penKey))
})

// Three columns of broad, shallow notes and two genuinely empty side bands.
// Only the centre column contains quotable words on the active page.
function shallow() {
  const nodes = [], wires = []
  for (let i = 0; i < 27; i++) {
    const x = (i % 3 - 1) * 1880, y = (Math.floor(i / 3) - 4) * 350
    const owner = 'c' + i
    nodes.push({ id: owner, owner, kind: 'core', label: '片段 ' + (i + 1), x: x - 720, y, w: 280, h: 110 })
    nodes.push({ id: 'p' + i, owner, kind: 'note', role: 'claim', x: x + 150, y, w: 1400, h: 160,
      label: i === 10 ? '公交车进站。' : i === 13 ? '纸鸢' : '今天有三个小时。',
      ...(i === 10 && { penKey: 'bus', penWord: '公交车' }) })
    wires.push({ kind: 'local', points: [{ x: x - 580, y }, { x: x - 550, y }] })
  }
  return { simpleMotion: true, engineVersion: 2, nodes, wires, byId: new Map(nodes.map(n => [n.id,n])),
    extent: { x: 0, y: 0, w: 6000, h: 3300 } }
}

test('本枝附近放不下时，当前和上项可用有实际空白的页边，点击仍回到原句', () => {
  const world = shallow()
  const page = read(world, 1840, 330, 'p13', 'p10')
  const { tabs, layout } = page
  assert.deepEqual(tabs.map(t => t.id), ['p10', 'p13'])
  checkTargets(page)
  for (const tab of tabs) {
    assert.ok(tab.row.current || tab.row.previous)
    const n = world.byId.get(tab.id)
    assert.ok(Math.abs(tab.y-(layout.height/2+n.y*layout.scale)) <= tab.size)
  }
})

test('混合缩放位置被占用则留白，换页、撤回和文字改动使原点击失效', () => {
  const world = board(true)
  const { rows, layout, pins, places, words, tabs, compact } = read(world, 1380, 524)
  const tab = tabs.find(t => t.ink)
  assert.ok(tab)
  const target = () => bookmarkTarget(world, layout, rows, tab)
  const redraw = () => directoryTabs(world, layout, rows, pins, places, words, compact)
  const n = world.byId.get(tab.id), core = world.byId.get(n.owner)
  for (const p of [n, core]) {
    Object.defineProperty(p, 'transcript', { get() { throw Error('不读转写') } })
    p.withdrawn = true
    assert.equal(target(),undefined)
    assert.ok(!redraw().some(t => t.id === n.id))
    delete p.withdrawn
  }
  n.label = '并非公交车。'
  assert.equal(target(),undefined)
  assert.ok(!redraw().some(t => t.id === n.id))
  n.label = tab.label
  assert.equal(target().id,n.id)
  world.nodes.push({ ...world.extent, kind: 'core', id:'occupied', cover: true, image: true })
  assert.deepEqual(redraw(),[])
  world.nodes.pop()
  world.wires.push({ points: [{x:0,y:0},{x:NaN,y:1}] })
  assert.deepEqual(redraw(),[])
})
