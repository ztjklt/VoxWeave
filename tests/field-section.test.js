import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldController, layoutLocks } from '../src/fieldCamera.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { fieldVisit, restoreFieldBookmark } from '../src/fieldBookmark.js'
import { sectionGraph, sectionIndex, sectionSelection } from '../src/engine/longSession.js'

function mount(t) {
  const original = {}
  for (const [key, value] of Object.entries({
    ResizeObserver: class { observe() {} disconnect() {} },
    cancelAnimationFrame() {},
    requestAnimationFrame() { throw Error('No animation after a section change') },
    matchMedia() { return { matches: false } },
  })) {
    original[key] = globalThis[key]
    globalThis[key] = value
  }
  const events = [], paints = []
  const camera = fieldController({
    clientWidth: 1280, clientHeight: 620, style: {}, dataset: {},
    addEventListener() {}, removeEventListener() {},
    classList: { add() {}, remove() {} },
  }, {
    style: { setProperty() {} }, dataset: {}, querySelectorAll() { return [] },
  }, {}, {
    interactive: true, onChange(mode) { events.push(mode) }, onSelect() {},
    onCamera(info) { paints.push(info.settled) },
  })
  t.after(() => {
    camera.destroy()
    for (const [k, v] of Object.entries(original))
      if (v === undefined) delete globalThis[k]
      else globalThis[k] = v
  })
  return { camera, events, paints }
}

function world(sessionSection, revision = 1) {
  const offset = (sessionSection || 0) * 4000
  const nodes = ['first', 'second'].map((id, i) => ({
    id, owner: id, kind: 'note', label: id, font: 30,
    x: i * 450 + offset, y: 0, w: 330, h: 100,
  }))
  return {
    sessionSection, revision, engineVersion: 2,
    nodes, byId: new Map(nodes.map(n => [n.id, n])), wires: [],
    extent: { x: 225 + offset, y: 0, w: 960, h: 460 }, activeId: 'second',
  }
}

test('旧段退栈只属于原段，同名 id 也不能跨段复用坐标和焦点', t => {
  const { camera, paints } = mount(t)
  camera.update(world(0), { focusId: 'first' }, false)
  camera.fit()
  assert.equal(camera.current.backFocus, 'first')
  camera.update(world(1, 2), null, true)
  assert.equal(camera.current.mode, null)
  assert.ok(camera.current.view.x > 3000)
  assert.equal(camera.current.canBack, false)
  assert.equal(camera.back(), false)
  assert.ok(paints.every(Boolean))
})

test('最初长到多段而仍留在第一段时保留旧栈，真正切段后清框选', t => {
  const { camera } = mount(t)
  camera.update(world(), null, false)
  camera.fit()
  const view = camera.current.mode
  camera.update(world(0, 2), view, false)
  assert.equal(camera.current.canBack, true)
  camera.select()
  assert.equal(camera.current.selecting, true)
  camera.update(world(1, 3), null, false)
  assert.equal(camera.current.selecting, false)
  assert.equal(camera.current.canBack, false)
})

function largeBoard() {
  const rows = Array.from({ length: 99 }, (_, i) => ({ sourceId: 'r' + (i + 1) }))
  const branches = rows.map((r, i) => ({
    id: 'v' + (2 * i + 1),
    label: '分支 ' + i,
    groups: [{ id: 'g' + i, label: '', items: [{ id: 'v' + (2 * i + 2), text: '内容 ' + i }] }],
  }))
  const graph = { engineVersion: 2, activeId: 'v2', branches, resources: { v2: [{ name: '原配图' }] } }
  const publicIds = new Map(rows.map((r, i) => ['p:' + r.sourceId + ':1', branches[i].groups[0].items[0].id]))
  const nodes = [...publicIds.keys()].map((id, i) => ({ id, refs: [rows[i]] }))
  return { rows, graph, projection: { publicIds, knowledge: { nodes } } }
}

test('取景保护可以重建私有索引，分段顺序只随实际分组和来源先后改变', () => {
  const { graph, projection, rows } = largeBoard()
  const first = sectionIndex(graph, projection, rows)
  const again = sectionIndex(graph, { ...projection, publicIds: new Map(projection.publicIds) }, rows)
  const reversed = sectionIndex(graph, projection, rows.slice().reverse())
  assert.notEqual(first, again)
  assert.equal(typeof first.partition, 'string')
  assert.equal(first.partition, again.partition)
  assert.notEqual(first.partition, reversed.partition)
  assert.deepEqual(sectionGraph(graph, again, 0), sectionGraph(graph, first, 0))
  assert.notDeepEqual(sectionGraph(graph, reversed, 0), sectionGraph(graph, first, 0))
  assert.doesNotMatch(JSON.stringify(sectionGraph(graph, again, 0)), /partition|ordinal|sourceId|byAnchor/)
})

test('重用公开分段必须绑定当前批准的分支，撤权、替图、关停均不沿用旧版材料', () => {
  const { graph, projection, rows } = largeBoard()
  const old = sectionIndex(graph, projection, rows)
  const next = {
    ...graph, branches: graph.branches.slice(1), activeId: 'v4',
    resources: { v4: [{ name: '新图' }] },
  }
  assert.equal(sectionIndex(next, { ...projection, failed: true }, rows), undefined)
  for (const candidate of [old, sectionIndex(next, projection, rows), undefined]) {
    const visible = sectionGraph(next, candidate, 0)
    assert.equal(visible.activeId, 'v4')
    assert.equal(visible.branches.some(b => b.id === 'v1'), false)
    assert.equal(visible.resources.v4[0].name, '新图')
    assert.doesNotMatch(JSON.stringify(visible), /原配图|"内容 0"/)
  }
  // A new grant can replace a picture while the approved headings stay put.
  const replacement = { ...graph, resources: { v2: [{ name: '同处换图' }] } }
  assert.equal(sectionGraph(replacement, old, 0).resources.v2[0].name, '同处换图')
})

test('没有结构地址的段只在当前公开图同一顺序下保留，撤回后不能仅按段号恢复', () => {
  const same = {}, changed = {}, id = 'first-session'
  const anonymous = { id, number: 1, scope: same }
  const branches = Array.from({ length: 150 }, (_, i) =>
    ({ id: 'v' + i, label: '话题' + i, groups: [{ items: [] }] }))
  const index = rows => sectionIndex({ engineVersion: 2, branches: rows }, { publicIds: new Map() }, [])
  const original = index(branches), reduced = index(branches.slice(48))
  assert.equal(original.overview[1].anchor, undefined)
  assert.notEqual(reduced.overview[1].title, original.overview[1].title)
  assert.notEqual(reduced.latest, 1)
  assert.equal(sectionSelection(anonymous, id, same), anonymous)
  assert.equal(sectionSelection(anonymous, id, changed), null)
  assert.equal(sectionSelection(anonymous, 'other-session', same), null)
  assert.equal(sectionSelection({ id, number: 1 }, id, undefined), null)
  const anchored = { id, anchor: 'p:r17:1', number: 1 }
  const follow = { id }
  assert.equal(sectionSelection(anchored, id, changed), anchored)
  assert.equal(sectionSelection(follow, id, changed), follow)
})

const excerpt = (index, count = 4) => ({
  id: 'b' + index, label: '片段 ' + (index + 1),
  groups: [{ id: 'g' + index, items: Array.from({ length: count }, (_, j) => ({
    id: 'p' + index + '-' + j, role: 'claim', text: '球场已经完成铺装，工作人员正在布置靠近入口的休息区' + j,
  })) }],
})

const modes = [{ simpleMotion: true }, { scenes: false }, {}, { simpleMotion: true, scenes: false }]
const positions = world => world.nodes.map(n => [n.id, n.x, n.y, n.w, n.h])
const excerpts = () => ({
  engineVersion: 2, theme: 'ink', narrated: true, sceneMode: 'auto',
  activeId: 'p3-3', revision: 1, branches: [0, 1, 2, 3].map(i => excerpt(i)),
})

test('连续摘录的两列彼此镜像，简洁、详细和关闭场景来回切换不改世界位置', () => {
  const source = excerpts(), first = stabilizeField(source)
  const baseline = modes.map(opts => layoutField(first, opts))
  for (const focusId of ['b0', 'p0-0', 'p1-1', 'p2-2', 'p3-3']) {
    let prior = first
    for (const i of [0, 1, 2, 3, 2, 1, 0]) {
      const world = layoutField(prior, modes[i])
      const refreshed = stabilizeField({ ...source, revision: prior.revision + 1 }, prior,
        layoutLocks({ focusId }, { world }))
      assert.deepEqual(positions(layoutField(refreshed, modes[i])), positions(baseline[i]))
      assert.deepEqual(refreshed.placements, first.placements)
      prior = refreshed
    }
  }
})

test('追加发言把摘录列撑高时，手动停留的首项、末项和标题留在原位', () => {
  const source = (column, length) => {
    const graph = excerpts()
    graph.revision = length
    graph.branches[column] = excerpt(column, length)
    return graph
  }
  for (const opts of modes) for (const column of [0, 1]) {
    const first = stabilizeField(source(column, 3))
    const original = layoutField(first, opts)
    for (const focusId of ['b' + column, 'p' + column + '-0', 'p' + column + '-2']) {
      const { x, y } = original.byId.get(focusId)
      let prior = first, world = original
      for (const length of [4, 5, 6]) {
        prior = stabilizeField(source(column, length), prior, layoutLocks({ focusId }, { world }))
        world = layoutField(prior, opts)
        const at = world.byId.get(focusId)
        assert.deepEqual([at.x, at.y], [x, y])
      }
    }
  }
})

function transcriptSection(extra, base) {
  const projection = { sessionId: 'held-lecture', publicIds: new Map() }
  const address = key => {
    const id = 'v' + (base + projection.publicIds.size + 1)
    projection.publicIds.set(key, id)
    return id
  }
  // Fill two entire pages followed by a short final section. Prepending a
  // different page changes the page index and every anonymous public ID.
  const branches = Array.from({ length: 100 + extra }, (_, i) => {
    const n = i < extra ? i + 1001 : i - extra + 1
    const row = excerpt(n - 1, n <= 100 && n > 96 ? 4 : 1)
    row.id = address('t' + n)
    row.groups[0].items.forEach((item, j) => {
      item.id = address('p:r' + n + ':' + (j + 1))
    })
    return row
  })
  const primary = projection.publicIds.get('p:r100:4')
  const full = { ...excerpts(), activeId: primary, branches }
  const index = sectionIndex(full, projection, [])
  const page = index.pages.at(-1)
  const graph = sectionGraph(full, index, page.index)
  return { projection, primary, graph, section: page.anchor, view: { focusId: primary } }
}

test('同页重开和前面插入一整段后，按来源复原摘录位置，换显示模式不漂移', () => {
  const before = transcriptSection(0, 0)
  before.graph = stabilizeField(before.graph)
  const visit = fieldVisit(before)
  assert.equal(visit.section, before.section)
  for (const extra of [0, 48]) {
    const { graph, projection, primary, section } = transcriptSection(extra, 2000)
    assert.notEqual(primary, before.primary)
    assert.equal(section, before.section)
    assert.equal(graph.sessionSection, before.graph.sessionSection + extra / 48)
    const saved = restoreFieldBookmark(visit, projection, graph)
    assert.equal(saved.view.focusId, primary)
    let positioned = stabilizeField({ ...graph, slots: saved.slots, placements: saved.placements })
    for (const opts of modes) {
      const reference = layoutField(before.graph, opts)
      const here = layoutField(positioned, opts)
      positioned = stabilizeField(graph, positioned, layoutLocks(saved.view, { world: here }))
      const after = layoutField(positioned, opts)
      for (const [key, initial] of before.projection.publicIds) {
        const a = reference.byId.get(initial)
        if (!a) continue
        const b = after.byId.get(projection.publicIds.get(key))
        assert.deepEqual([b.label, b.x, b.y, b.w, b.h], [a.label, a.x, a.y, a.w, a.h])
      }
    }
  }
})

test('自动分段仅可带走本控制器全图下方刚核对过的公开点，原坐标和更深历史均不复用', t => {
  const { camera } = mount(t)
  camera.update(world(), { focusId: 'first' }, false)
  camera.focus('second')
  camera.fit()
  const mode = camera.current.mode
  assert.equal(camera.overviewFocus(mode), 'second')
  assert.equal(camera.overviewFocus({ ...mode }), undefined)
  camera.update(world(1, 2), { fit: true }, false, 'second')
  assert.equal(camera.current.mode.fit, true)
  assert.equal(camera.current.backFocus, 'second')
  assert.ok(camera.back())
  assert.deepEqual(camera.current.mode, { focusId: 'second' })
  assert.ok(camera.current.view.x > 3000)
  assert.equal(camera.current.backFocus, undefined)
})

test('无证明、目标不一致、较旧版本、原点失效或手动切段时清除历史', t => {
  const { camera } = mount(t)
  for (const [key, version, drop, fit] of [
    [undefined, 3, false, true], ['second', 3, false, true], ['first', 1, false, true],
    ['first', 3, true, true], ['first', 3, false, false],
  ]) {
    camera.update(world(0, 2), { focusId: 'first' }, false)
    camera.fit()
    const next = world(1, version)
    if (drop) {
      next.byId.delete('first')
      next.nodes = next.nodes.filter(n => n.id !== 'first')
    }
    camera.update(next, fit ? { fit: true } : null, false, key)
    assert.equal(camera.current.backFocus, undefined)
    assert.equal(camera.current.canBack, false)
  }
})
