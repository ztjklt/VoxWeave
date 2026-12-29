import test from 'node:test'
import assert from 'node:assert/strict'
import { heldSection, sectionGraph, sectionIndex } from '../src/engine/longSession.js'

function fixture(n = 8, size = 29) {
  let id = 0
  const key = () => 'v' + ++id
  const branches = Array.from({ length: n }, (_, b) => ({
    id: key(),
    label: '营地' + (b + 1),
    groups: [{
      id: key(),
      label: '检查项',
      items: Array.from({ length: size }, (_, i) => ({ id: key(), text: '已核对方位' + (i + 1) })),
    }],
  }))
  const projection = { publicIds: new Map(branches.map((b, i) => ['t' + (i + 1), b.id])) }
  const graph = { engineVersion: 2, branches, activeId: branches.at(-1).groups[0].items.at(-1).id }
  return { graph, projection }
}

const claims = (graph) => graph.branches.flatMap(b => b.groups.flatMap(g => g.items))

test('段首接住上段大组的原始要点，能就近回访，归档归属不变', () => {
  const { graph, projection } = fixture()
  const old = graph.branches[2]
  const group = old.groups[0]
  const target = group.items.at(-1)
  const other = group.items.at(-2)
  graph.resources = { [target.id]: '已获准图片', [other.id]: '另一张' }
  graph.aliases = { relevant: target.id, unrelated: other.id }
  graph.links = [{ from: target.id, to: graph.branches[3].id }, { from: other.id, to: graph.branches[3].id }]
  const index = sectionIndex(graph, projection)
  const part = sectionGraph(graph, index, 1)
  assert.equal(part.branches[0].id, old.id)
  assert.equal(part.branches[0].groups[0].id, group.id)
  assert.deepEqual(part.branches[0].groups[0].items, [target])
  assert.equal(claims(part).filter(x => x === target).length, 1)
  assert.equal(index.byId.get(target.id), 0)
  assert.equal(heldSection(graph, index, index.pages[1], target.id), 1)
  assert.equal(heldSection(graph, index, index.pages[1], other.id), 0)
  assert.deepEqual(part.resources, { [target.id]: '已获准图片' })
  assert.deepEqual(part.aliases, { relevant: target.id })
  assert.deepEqual(part.links, [graph.links[0]])
  assert.equal(old.groups[0].items.length, 29)
  assert.equal(index.pages[1].entries[0].branch.id, graph.branches[3].id)
})

test('大组末尾为图、公式或变量时，优先完整正文，不以空标题顶替', () => {
  const { graph, projection } = fixture()
  const old = graph.branches[2].groups[0].items
  Object.assign(old.at(-1), { image: 'private-fixture', poster: true })
  Object.assign(old.at(-2), { formula: { code: 'x' } })
  Object.assign(old.at(-3), { variable: 'x' })
  Object.assign(old.at(-4), { image: 'illustration' })
  const index = sectionIndex(graph, projection)
  const part = sectionGraph(graph, index, 1)
  assert.equal(claims(part)[0].id, old.at(-5).id)
  assert.ok(!JSON.stringify(part).includes('private-fixture'))
  for (const item of old) item.text = ''
  const fresh = sectionGraph(graph, sectionIndex(graph, projection), 1)
  assert.equal(fresh.branches[0].id, graph.branches[3].id)
})

test('已带入真实跨段引用或桥接时不再复用整个大组，已用完预算不挤走引用', () => {
  const { graph, projection } = fixture()
  const old = graph.branches[2].groups[0].items
  graph.activeId = graph.branches[3].groups[0].items[0].id
  graph.links = [{ from: graph.activeId, to: old[0].id }]
  const visibleOlder = (g) => {
    const index = sectionIndex(g, projection)
    return claims(sectionGraph(g, index, 1)).filter(x => index.byId.get(x.id) === 0)
  }
  assert.deepEqual(visibleOlder(graph), [old[0]])
  const bridge = { from: old[1].id, to: graph.activeId, focus: graph.activeId }
  assert.deepEqual(visibleOlder({ ...graph, bridge }), old)
  const others = graph.branches[0].groups[0].items.slice(0, 5)
  graph.links = others.map(p => ({ from: p.id, to: graph.activeId }))
  assert.deepEqual(visibleOlder(graph), others)
})

test('恢复或撤权只读取新图中的该段。撤回的旧正文不能通过相邻点复活', () => {
  const { graph, projection } = fixture()
  const old = graph.branches[2].groups[0].items.at(-1)
  const stale = sectionIndex(graph, projection)
  const replacement = { ...graph, branches: structuredClone(graph.branches) }
  const current = replacement.branches[2].groups[0].items
  current.pop()
  assert.equal(sectionGraph(replacement, stale, 1), replacement)
  const index = sectionIndex(replacement, projection)
  const fresh = sectionGraph(replacement, index, 1)
  assert.equal(claims(fresh)[0], current.at(-1))
  assert.ok(!claims(fresh).some(x => x.id === old.id))
  assert.equal(index.byId.has(old.id), false)
})

test('单篇超长主题拆页不把刚讲过的同一条文字重复算入下一页', () => {
  const { graph, projection } = fixture(1, 400)
  const index = sectionIndex(graph, projection)
  const all = index.pages.flatMap(page => claims(sectionGraph(graph, index, page.index)))
  assert.equal(index.pages.length, 4)
  assert.deepEqual(all, claims(graph))
})
