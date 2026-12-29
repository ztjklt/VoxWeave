import test from 'node:test'
import assert from 'node:assert/strict'
import { publicMap, excerptHeading, excerptOffset } from '../src/publicMap.js'
import { sceneObject } from '../src/artPlan.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'

const rows = ['手艺人雕刻木板', '候鸟飞过湿地', '水流穿过拱桥']
for (const start of [0, 1]) {
  test('distinct published excerpt labels with source ids starting at ' + start, () => {
    const session = {
      id: 'cold', title: '介绍', writer: 'excerpt',
      records: rows.map((text) => ({ text })),
      sources: Object.fromEntries(rows.map((_, i) => ['片段' + (i + 1), [i]])),
      outline: rows.map((text, i) => ({ label: '片段' + (i + 1), topicId: 't' + (start + i), points: [text] })),
    }
    const adapter = createShadow(session.id)
    adapter.sync(session.records)
    const project = projectStage(stageView(session), adapter, { theme: 'ink' })
    const expected = ['片段 1', '片段 2', '片段 3']
    assert.deepEqual(project.graph.branches.map((b) => b.label), expected)
    const offset = excerptOffset(session.outline)
    const from = session.outline.map((row) => ({ ...row, from: '讲者' }))
    assert.deepEqual(publicMap({ ...session, outline: from }, true).outline.map((b) => b.label), expected)
    assert.equal(excerptHeading(from[2], 0, offset), '片段 3')
  })
}
test('a physical placement can offer an illustration without guessing from an isolated noun', () => {
  assert.equal(sceneObject('几只水壶摆在树下'), '水壶')
  assert.equal(sceneObject('投放的零件陈列在展台上'), '零件')
  for (const t of ['水壶','别画这些水壶','水壶摆在树下吗？','不要把水壶摆在树下','这份保密的清单摆在桌椅旁']) assert.equal(sceneObject(t),'')
})
