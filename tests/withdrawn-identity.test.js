import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { stageView } from '../src/editorial.js'
import { literalTurn, identifyTopics } from '../src/topicFlow.js'
import { appendExcerpt } from '../src/corrections.js'
import { projectStage } from '../src/engine/project.js'
import { snapshotFor } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { packFieldBookmark, restoreFieldBookmark } from '../src/fieldBookmark.js'

test('撤回名称再介绍另一项技术。冷开后临时编号即使重用，焦点仍按原话地址回到正确内容', () => {
  const live = {
    id: 'focus', title: '现场', theme: 'ink', speech: 'whisper', writer: 'excerpt', records: [], outline: [], sources: {},
  }
  const shadow = createShadow(live.id, () => 10)
  const keys = () => live.outline.map(b => ({ id: b.topicId, label: b.label }))
  let p, gone
  for (const text of [
    '我们把这套工具命名为探伤笔测量法。', '撤回上一句。', '货架上的探伤笔可以定位涂层裂纹。',
    '我们把另一项技术命名为透光片比色法。', '透光片可以比较纸面的色差。',
  ]) {
    const row = { text, speaker: '甲', recorded: true }
    const i = live.records.length
    const next = literalTurn(live, row, i) || appendExcerpt(live.outline, live.sources, row, i)
    live.records = [...live.records, row]
    shadow.sync(live.records, keys())
    Object.assign(live, { ...next, outline: identifyTopics(next.outline, live.outline) })
    p = projectStage(stageView(live), shadow, {}, p)
    if (!i) gone = p.knowledge.nodes.find(n => n.owner).id
  }
  const data = canvasData(JSON.parse(JSON.stringify({ ...live, engineV2: snapshotFor(live, shadow, [], [], p) })))
  assert.ok(data.engineV2)
  const journal = createShadow(data.id, () => 100)
  journal.sync(data.records, keys(), { restoring: true, snapshot: data.engineV2 })
  const cold = projectStage(stageView(data), journal)
  const identity = frame => frame.knowledge.nodes.map(({ id, owner, label, role, refs }) =>
    ({ id, owner, label, role, refs }))
  assert.deepEqual(identity(p), identity(cold))
  assert.doesNotMatch(JSON.stringify(cold.graph), /探伤笔测量法/)
  assert.equal(cold.knowledge.nodes.some(n => n.id === gone), false)
  assert.equal(restoreFieldBookmark({ id: live.id, section: gone, points: [] }, cold, cold.graph), undefined)
  const points = p.knowledge.nodes.filter(n => n.owner)
  assert.equal(points.length, 3)
  assert.notEqual(points[0].owner, points[1].owner)
  assert.equal(points[1].owner, points[2].owner)
  for (const { id, label } of points) {
    const bookmark = packFieldBookmark(data, {
      projection: p, graph: { ...p.graph, placements: {} }, section: id, view: { focusId: p.publicIds.get(id) },
    })
    assert.equal(bookmark.view.focusId, id)
    const selected = restoreFieldBookmark(bookmark, cold, cold.graph)?.view?.focusId
    assert.equal(selected, cold.publicIds.get(id))
    assert.equal(cold.knowledge.nodes.find(n => cold.publicIds.get(n.id) === selected).label, label)
  }
})
