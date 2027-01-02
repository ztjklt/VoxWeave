import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldIndex, indexDestination, indexPage, indexPairedRow, indexPinDirections, indexPins } from '../src/fieldIndex.js'

// The first two headings coincide, their positions and destinations do not.
// Source order deliberately disagrees with the order on the paper.
function sheet(count = 6) {
  const nodes = []
  const places = [[950, 2250], [-950, -2250], [950, -2250], [-950, 2250], [-950, 0], [950, 0]]
  for (let i = 0; i < count; i++) {
    const owner = 'h' + i
    const [x, y] = places[i % places.length]
    const box = { owner, x, y, w: 320, h: 140, font: 24 }
    nodes.push({ ...box, id: owner, kind: 'core', label: i < 2 ? '图例' : '小节' + i },
      { ...box, id: 'n' + i, kind: 'note', x: x * .55, label: '标记' + i })
  }
  const world = { engineVersion: 2, simpleMotion: true, nodes, byId: new Map(nodes.map(n => [n.id, n])),
    extent: { x: 0, y: 0, w: 3200, h: 6000 }, activeId: nodes.at(-1).id }
  const orientation = { current: nodes.at(-1), previous: nodes.at(-3) }
  const plan = (width = 390, height = 326) => fieldIndex(world, { width, height, top: 0 }, orientation)
  const pins = (layout, page = layout.page) => indexPins(world, layout,
    layout.rows.slice(page * layout.count, (page + 1) * layout.count), orientation)
  return { world, plan, pins }
}

test('按本页图上编号和真实分支标明方向，同名标题、当前和上项各自保留原目标', () => {
  const { world, plan, pins } = sheet()
  const layout = plan(), visible = pins(layout)
  const before = structuredClone({ world, layout, visible })
  const hints = indexPinDirections(layout, visible)
  const api = { current: { mode: { fit: true }, world } }
  assert.deepEqual(layout.rows.map(row => hints.get(row)), ['右下', '左上', '右上', '左下', undefined, undefined])
  assert.deepEqual(layout.rows.slice(0, 2).map(row => indexDestination(api, world, row)), ['n0', 'n1'])
  assert.deepEqual({ world, layout, visible }, before)
})

test('编号让位时只保留一致的方向，跨两轴、同区和无效原点均留白', () => {
  const { plan, pins } = sheet()
  const layout = plan()
  const [a, b, c, d, ...others] = pins(layout)
  const hints = indexPinDirections(layout, [
    { ...a, y: b.y }, { ...b, x: a.x }, { ...c, x: d.x, y: d.y },
    { ...d, origin: { x: NaN, y: 0 } }, ...others,
  ])
  assert.deepEqual([...hints.values()], ['右侧', '上方'])
  assert.equal(indexPinDirections(layout, [a, { ...a, row: b.row }]).size, 0)
})

test('瘦高与扁宽画幅按实际留白判断，空间不足时让位给正文', () => {
  const { plan, pins } = sheet()
  const tall = plan(320, 730), short = plan(1440, 245)
  assert.equal(indexPinDirections(tall, pins(tall)).get(tall.rows[0]), '右侧')
  assert.equal(indexPinDirections(short, pins(short)).get(short.rows[0]), '下方')
  const full = plan()
  for (const layout of [indexPage(full, full.height), { ...full, line: 35 }])
    assert.equal(indexPinDirections(layout, pins(full)).size, 0)
})

test('翻页和接入码避让只关联在场编号，撤回后原行不能指向复用同号的行', () => {
  const { world, plan, pins } = sheet(108)
  const full = plan()
  for (const layout of [full, indexPage(full, 95)]) {
    const listed = []
    for (let page = 0; page < layout.pages; page++) {
      const visible = pins(layout, page)
      const hints = indexPinDirections(layout, visible)
      for (const row of hints.keys()) assert.ok(visible.some(p => p.row === row) && !row.current && !row.previous)
      listed.push(...visible.map(p => p.row.number))
    }
    assert.deepEqual(listed, full.rows.map(row => row.number))
    assert.ok(indexPinDirections(layout, pins(layout, 0)).size > 0)
  }
  const first = pins(full, 0)
  world.byId.get('h0').withdrawn = true
  const next = plan()
  assert.equal(next.rows[0].id, 'h1')
  assert.equal(indexPinDirections(next, first).size, 0)
  assert.equal(indexDestination({ current: { mode: { fit: true }, world } }, world, first[0].row), undefined)
})

test('离开悬停项恢复键盘项，详情优先，换页、退回和更换布局均不转移同号高亮', () => {
  const { world, plan, pins } = sheet(12)
  const layout = plan(), visible = pins(layout, 0)
  const [a, b, c] = layout.rows
  const scope = {}
  const focused = { scope, number: a.number }, pointing = { scope, number: b.number }
  const paired = state => indexPairedRow(world, layout, visible, { scope, focused, ...state })
  assert.equal(paired({ pointing }), b)
  assert.equal(paired({}), a)
  assert.equal(paired({ pointing, expanded: c }), c)
  assert.equal(paired({ scope: {}, pointing }), undefined)
  assert.equal(paired({ expanded: layout.rows.at(-1) }), undefined)
  assert.equal(paired({ expanded: { ...c } }), undefined)
  assert.equal(indexPairedRow(world, plan(), visible, { scope, pointing }), undefined)
  assert.equal(indexPairedRow(world, layout, pins(layout, 1), { scope, focused }), undefined)
})

test('关联只使用公开归属和图上位置，拒绝失效的上级和已撤回的成员', () => {
  const { world, plan, pins } = sheet()
  const layout = plan(), visible = pins(layout)
  const row = layout.rows[0], scope = {}
  const paired = () => indexPairedRow(world, layout, visible, { scope, pointing: { scope, number: row.number } })
  const hub = world.byId.get(row.mark), point = world.byId.get('n0')
  for (const object of [world, row, hub, point]) for (const key of ['label', 'text', 'detail', 'transcript'])
    Object.defineProperty(object, key, { get() { throw Error('关联不读取文字') } })
  assert.equal(paired(), row)
  assert.equal(indexPinDirections(layout, visible).get(row), '右下')
  for (const object of [hub, point]) for (const flag of ['hidden', 'withdrawn', 'private', 'covered', 'unverified']) {
    object[flag] = true
    assert.equal(paired(), undefined, flag)
    delete object[flag]
  }
  point.owner = 'h1'
  assert.equal(paired(), undefined)
})
