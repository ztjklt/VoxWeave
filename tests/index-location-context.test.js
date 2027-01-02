import test from 'node:test'
import assert from 'node:assert/strict'
import * as index from '../src/fieldIndex.js'
import { fieldOrientation } from '../src/fieldOrientation.js'

function make(active = 'gate', { single, only, generic, plain, alone } = {}) {
  const node = (id, kind, owner, label, inside) => ({
    id, kind, owner, label, inside, x: 100, y: 250, w: 380, h: 100, font: 30,
    ...(kind === 'group' && { linkTo: owner, composition: 'section' }),
    ...(kind === 'note' && { text: label, panel: true, linkTo: inside || owner }),
  })
  const nodes = [node('plants', 'core', 'plants', generic ? '片段 3' : '温室巡检')]
  if (!alone) {
    if (!plain) nodes.push(node('gate', 'group', 'plants', '东侧通风口', 'gate'))
    nodes.push(node('before', 'note', 'plants', '先开侧窗', plain ? null : 'gate'))
    if (!single) nodes.push(node('fan', 'note', 'plants', '停下排风扇', plain ? null : 'gate'))
  }
  if (!only) nodes.push(node('rain', 'core', 'rain', '雨量记录'), node('tube', 'note', 'rain', '量筒已经清空'))
  const world = {
    engineVersion: 2, revision: 5, narration: true, nodes, byId: new Map(nodes.map(n => [n.id, n])),
    extent: { x: 0, y: 0, w: 8500, h: 7300 }, activeId: active,
  }
  const api = { current: { mode: { fit: true, overview: 'reading' }, world } }
  return { world, api }
}
const size = { width: 1180, height: 740, top: 0 }

function open(id, options) {
  const { world, api } = make(id, options)
  const orientation = fieldOrientation(world, 'before')
  const layout = index.fieldIndex(world, size, orientation)
  const row = layout.rows.find(r => r.current)
  return { world, api, orientation, layout, row }
}

test('只有标题可直接返回，不把章标题算成一句原文', () => {
  const { world, api, row } = open('plants', { alone: true })
  assert.equal(index.indexDestination(api, world, row), 'plants')
  assert.deepEqual(index.branchPoints(world, row), [])
  assert.equal(row.examples, 0)
})

test('多章展开当前小节，保留章节目的地和全部原句', () => {
  const { world, api, row, orientation } = open('gate')
  assert.equal(index.indexDestination(api, world, row), 'plants')
  assert.equal(index.indexHeading(world, row).id, 'plants')
  const current = index.indexHeading(world, row, orientation)
  assert.equal(current.id, 'gate')
  assert.equal(current.label, '东侧通风口')
  assert.equal(index.indexDestination(api, world, current), 'gate')
  assert.deepEqual(index.branchPoints(world, row).map(p => p.id), ['before', 'fan'])
  assert.equal(row.examples, 2)
  assert.equal(orientation.previous.id, 'before')
})

test('单章逐句拆开后唯一小节仍有位置，上一句只标在自己的行', () => {
  const { world, row, orientation, layout } = open('gate', { only: true })
  assert.equal(layout.rows.filter(r => r.current).length, 1)
  assert.equal(layout.rows.filter(r => r.previous).length, 1)
  assert.equal(layout.rows.find(r => r.previous).id, 'before')
  assert.equal(index.indexHeading(world, row, orientation).id, 'gate')
  assert.deepEqual(index.branchPoints(world, row).map(p => p.id), ['before', 'fan'])
  assert.deepEqual(layout.rows.map(r => r.id), ['plants', 'before', 'fan'])
})

test('编号章节只有一条摘录时也能展开当前小节，不改变原句落点', () => {
  const { world, row, orientation, api } = open('gate', { generic: true, single: true })
  assert.equal(row.examples, 1)
  assert.equal(index.indexDestination(api, world, row), 'before')
  assert.equal(index.indexHeading(world, row, orientation)?.id, 'gate')
  assert.equal(index.canExpandIndex(world, row, orientation), true)
  world.byId.get('gate').withdrawn = true
  assert.equal(index.canExpandIndex(world, row, orientation), false)
})

test('小节不能借用旧标记、其他分支或已遮盖的标题', () => {
  const { world, row, orientation } = open('gate')
  const section = world.byId.get('gate')
  for (const patch of [{ visibility: 'private' }, { unverified: true }, { covered: true },
    { owner: 'rain' }, { label: '更换标题' }, { withdrawn: true }]) {
    const prior = { ...section }
    Object.assign(section, patch)
    assert.notEqual(index.indexHeading(world, row, orientation)?.id, 'gate')
    for (const k of Object.keys(patch)) delete section[k]
    Object.assign(section, prior)
  }
  world.activeId = 'rain'
  assert.notEqual(index.indexHeading(world, row, orientation)?.id, 'gate')
})

test('同字替换、改属和收回不能接管已展开的句子或小节', () => {
  const { world, row, orientation, api } = open('gate')
  const point = index.branchPoints(world, row)[1]
  const n = world.byId.get(point.id), parent = world.byId.get('gate')
  const resolve = index.indexDetailLink(world, row, point)
  const heading = index.indexDetailLink(world, row, index.indexHeading(world, row, orientation))
  assert.equal(index.indexDestination(api, world, resolve()), 'fan')
  assert.equal(index.indexDestination(api, world, heading()), 'gate')
  world.revision++
  assert.equal(resolve(), undefined)
  world.revision--
  n.label = '移走花盆'
  assert.equal(resolve(), undefined)
  n.label = point.label
  world.byId.set(n.id, { ...n })
  assert.equal(resolve(), undefined)
  world.byId.set(n.id, n)
  n.inside = null
  assert.equal(resolve(), undefined)
  n.inside = 'gate'
  world.byId.set(parent.id, { ...parent })
  assert.equal(resolve(), undefined)
  assert.equal(heading(), undefined)
  world.byId.set(parent.id, parent)
  parent.visibility = 'private'
  assert.equal(resolve(), undefined)
  assert.equal(heading(), undefined)
})

test('原文只跟随当前卡片。印刷行改挂后旧按钮失效，未展开时仍直达当前摘录', () => {
  const { world, api, row, orientation } = open('fan', { generic: true, plain: true })
  const point = index.branchPoints(world, row)[1]
  const note = world.byId.get(point.id)
  const line = '温度降下来后，停下排风扇。'
  note.detail = line
  const copy = { isConnected: true, textContent: line, closest: () => null, parentElement: { getAttribute: () => line } }
  const card = { dataset: { id: point.id, owner: note.owner }, querySelector: () => copy }
  api.element = { isConnected: true, querySelectorAll: () => [card] }
  const printed = index.mountedIndexQuotes(api, world, row)
  assert.equal(index.indexReading(world, row, point, printed), line)
  const direct = index.indexFocusLine(world, row, orientation)
  assert.equal(index.indexDestination(api, world, direct), 'fan')
  const resolve = index.indexDetailLink(world, row, point, printed, line)
  assert.equal(index.indexDestination(api, world, resolve()), 'fan')
  card.dataset.id = 'before'
  assert.equal(index.indexReading(world, row, point, printed), point.label)
  assert.equal(resolve(), undefined)
})

test('无命名总标题时保留独立小节和句子，其他小节不借用当前位置', () => {
  const { world, row, layout, orientation } = open('gate', { only: true, generic: true })
  assert.equal(row?.id, 'gate')
  assert.deepEqual(index.branchPoints(world, row).map(p => p.id), ['before', 'fan'])
  assert.equal(index.indexHeading(world, row, orientation).label, '东侧通风口')
  assert.deepEqual(layout.rows.filter(r => r.previous).map(r => r.id), ['before'])
  assert.deepEqual(layout.rows.filter(r => r.current).map(r => r.id), ['gate'])
})

test('同章多节的同字句按原归属定位，旧地图与框选状态不能触发', () => {
  const { world, api } = make('dye')
  const chapter = world.byId.get('plants')
  chapter.label = '织物工序'
  const section = { ...world.byId.get('gate'), id: 'dye', inside: 'dye', label: '染色' }
  const earlier = world.byId.get('before')
  earlier.text = earlier.label = '记录水温'
  const later = { ...earlier, id: 'vat', linkTo: 'dye', inside: 'dye' }
  world.byId.get('gate').label = '漂洗'
  for (const n of [section, later]) {
    world.byId.set(n.id, n)
    world.nodes.push(n)
  }
  const orientation = fieldOrientation(world, 'before')
  const row = index.fieldIndex(world, size, orientation).rows.find(r => r.current)
  const points = index.branchPoints(world, row)
  const heading = index.indexHeading(world, row, orientation)
  assert.equal(heading.id, 'dye')
  assert.deepEqual(points.map(p => p.id), ['before', 'fan', 'vat'])
  const chosen = points.find(p => p.id === 'vat')
  const link = index.indexDetailLink(world, row, chosen)
  assert.equal(index.indexDestination(api, world, link()), 'vat')
  api.current.selecting = true
  assert.equal(index.indexDestination(api, world, link()), undefined)
  api.current = { mode: { fit: true }, world: { ...world } }
  assert.equal(index.indexDestination(api, world, link()), undefined)
})
