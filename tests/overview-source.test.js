import test from 'node:test'
import assert from 'node:assert/strict'
import { checkedOverviewFocus } from '../src/fieldBookmark.js'
import { heldSection, sectionGraph, sectionIndex } from '../src/engine/longSession.js'

function scene(count) {
  const publicIds = new Map(), nodes = [], rows = []
  const branches = Array.from({ length: count }, (_, i) => {
    const n = i + 1
    const branch = 'v' + (2*n-1), item = 'v' + (2*n)
    const sourceId = 'r' + n, point = 'p:' + sourceId + ':1'
    const refs = [{ sourceId, revision: 1, start: 0, end: 4 }]
    publicIds.set('t'+n, branch)
    publicIds.set(point, item)
    nodes.push({ id: 't'+n, status: 'confirmed', refs }, { id: point, status: 'confirmed', refs })
    rows.push({ sourceId })
    return { id: branch, label: '话题'+n, groups: [{ items: [{ id: item, text: '材料用量'+n }] }] }
  })
  const graph = { engineVersion: 2, revision: count, branches, activeId: 'v2' }
  const projection = { publicIds, sessionId: 'session', knowledge: { nodes } }
  return { graph, projection, rows }
}

test('初次自动分段时全图下方的公开点可留在原点所在段，而非回到首段', () => {
  const prior = scene(64), { graph, projection, rows } = scene(65)
  assert.equal(sectionIndex(prior.graph, prior.projection, prior.rows), undefined)
  const index = sectionIndex(graph, projection, rows)
  const id = prior.graph.branches.at(-1).groups[0].items[0].id
  const pin = checkedOverviewFocus(id, prior, projection, graph)
  assert.equal(pin, id)
  const target = heldSection(graph, index, null, pin)
  assert.notEqual(target, heldSection(graph, index, null, undefined))
  assert.equal(target, index.byId.get(id))
  const part = sectionGraph(graph, index, target)
  assert.ok(part.branches.some(b => b.groups.some(g => g.items.some(p => p.id === id))))
  assert.doesNotMatch(JSON.stringify(part), /splitFocus|overviewFocus|sourceId|sessionId/)
})

test('被撤回、同号替换、来源变化、无依据、别名和跨场都不得通过', () => {
  const prior = scene(2)
  for (const mutate of [
    ({graph}) => graph.branches.shift(),
    ({graph}) => { graph.aliases = { v2: 'v4' } },
    ({projection}) => { projection.failed = true },
    ({projection}) => { projection.sessionId = 'other' },
    ({projection}) => projection.publicIds.set('p:r4:1', 'v2'),
    ({projection}) => {
      projection.publicIds.delete('p:r1:1')
      projection.publicIds.set('p:r4:1','v2')
      projection.knowledge.nodes[1].id = 'p:r4:1'
    },
    ({projection}) => { projection.knowledge.nodes[1].status = 'pending' },
    ({projection}) => { projection.knowledge.nodes[1].refs = [] },
    ({projection}) => { projection.knowledge.nodes[1].refs[0].revision++ },
    ({projection}) => { projection.knowledge.nodes[1].refs[0].sourceId = 'r9' },
    ({projection}) => { projection.knowledge.nodes[1].refs[0].end++ },
  ]) {
    const next = scene(2)
    mutate(next)
    assert.equal(checkedOverviewFocus('v2', prior, next.projection, next.graph), undefined)
    assert.equal(checkedOverviewFocus('v2', next, prior.projection, prior.graph), undefined)
  }
})

test('同一话题新增证据仍能定位，缺少当前控制器的明确焦点则不指定任何新点', () => {
  const prior = scene(2), next = scene(3)
  next.projection.knowledge.nodes[0].refs.push({ sourceId: 'r3', revision: 1, start: 0, end: 4 })
  assert.equal(checkedOverviewFocus('v1', prior, next.projection, next.graph), 'v1')
  for (const key of [undefined, null, '', 'v8', 'r1', 't1']) {
    assert.equal(checkedOverviewFocus(key, prior, next.projection, next.graph), undefined)
  }
})
